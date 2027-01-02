use std::{
    io::{self, Read},
    process::ExitCode,
};

use crate::identifier;

const VERSION: &str = "gentle-t3-advisory-lifecycle/v1";
const MAX_BYTES: usize = 4096;

macro_rules! wire_enum {
    ($name:ident { $($variant:ident => $token:literal),+ $(,)? }) => {
        #[derive(Clone, Copy, PartialEq, Eq)]
        enum $name { $($variant),+ }
        impl $name {
            fn parse(s: &str) -> Option<Self> {
                match s { $($token => Some(Self::$variant),)+ _ => None }
            }
            fn token(self) -> &'static str {
                match self { $(Self::$variant => $token,)+ }
            }
        }
    };
}

wire_enum!(Phase {
    Intent => "intent", Unknown => "unknown", Pending => "pending",
    Human => "human-action", Reference => "reference", Delivered => "delivered",
});
wire_enum!(Cancel {
    None => "none", Requested => "requested", Refused => "refused", Unknown => "unknown",
});
wire_enum!(Outcome {
    None => "-", Completed => "completed", Failed => "failed", Cancelled => "cancelled",
});
wire_enum!(Event {
    Lost => "lost", Pending => "pending", Human => "human-action",
    Inline => "inline", Reference => "reference", CancelRequested => "cancel-requested",
    CancelRefused => "cancel-refused", CancelUnknown => "cancel-unknown",
});

impl Phase {
    fn terminal(self) -> bool {
        matches!(self, Self::Reference | Self::Delivered)
    }
}

#[derive(Clone, Copy)]
struct Identity<'a> {
    // T3 owner thread, Pi session, authority generation, original request.
    origin: [&'a str; 4],
    task: Option<&'a str>,
    child: Option<&'a str>,
    run: Option<&'a str>,
}

impl<'a> Identity<'a> {
    fn parse(fields: [&'a str; 7]) -> Option<Self> {
        if !fields.iter().all(|value| *value == "-" || identifier(value)) {
            return None;
        }
        let [owner, session, generation, request, task, child, run] = fields;
        let id = |value: &'a str| (value != "-").then_some(value);
        Some(Self {
            origin: [owner, session, generation, request],
            task: id(task),
            child: id(child),
            run: id(run),
        })
    }
}

struct State<'a> {
    id: Identity<'a>,
    phase: Phase,
    cancel: Cancel,
    outcome: Outcome,
}

struct Observation<'a> {
    id: Identity<'a>,
    dispatch_response: bool,
    event: Event,
    outcome: Outcome,
}

fn reduce<'a>(state: &mut State<'a>, obs: Observation<'a>) -> &'static str {
    let id = obs.id;
    if state.id.origin != id.origin {
        return "unresolved";
    }
    if state.id.task.is_none()
        && obs.dispatch_response
        && obs.event == Event::Lost
        && id.task.is_none()
        && id.child.is_none()
    {
        state.phase = Phase::Unknown;
        return "launch-unknown";
    }
    if id.task.is_none()
        || state.id.task.is_some_and(|task| id.task != Some(task))
        || state.id.child.is_some_and(|child| id.child != Some(child))
        || (state.id.task.is_none() && !obs.dispatch_response)
    {
        return "unresolved";
    }
    if matches!(obs.event, Event::Inline | Event::Reference) {
        if id.run.is_none()
            || (state.phase.terminal()
                && (state.id.run != id.run || state.id.child != id.child || state.outcome != obs.outcome))
        {
            return "unresolved";
        }
        if state.phase == Phase::Delivered {
            return "already-delivered";
        }
        if state.phase == Phase::Reference && obs.event == Event::Reference {
            return "reference-pending";
        }
        state.id = id;
        state.outcome = obs.outcome;
        state.cancel = Cancel::None;
        return if obs.event == Event::Inline {
            state.phase = Phase::Delivered;
            "present-inline"
        } else {
            state.phase = Phase::Reference;
            "read-reference"
        };
    }
    if state.phase.terminal() {
        return "terminal-retained";
    }
    match obs.event {
        Event::Pending | Event::Human => {
            state.id = id;
            state.phase = if obs.event == Event::Pending {
                Phase::Pending
            } else {
                Phase::Human
            };
            state.phase.token()
        }
        Event::Lost if state.id.task.is_some() => {
            state.id = id;
            state.phase.token()
        }
        event => {
            state.cancel = match (state.cancel, event) {
                (Cancel::None, Event::CancelRequested) => Cancel::Requested,
                (Cancel::Requested | Cancel::Unknown, Event::CancelRefused) => Cancel::Refused,
                (Cancel::Requested, Event::CancelUnknown) => Cancel::Unknown,
                _ => return "unresolved",
            };
            state.id = id;
            event.token()
        }
    }
}

fn fields<const N: usize>(row: &str, delim: char) -> Option<[&str; N]> {
    row.split(delim).collect::<Vec<_>>().try_into().ok()
}

fn classify(input: &str) -> Option<(&'static str, State<'_>)> {
    let [version, prior, observation] = fields(input.strip_suffix('\n').unwrap_or(input), '\n')?;
    if version != VERSION {
        return None;
    }
    let [id @ .., phase, cancel, outcome] = fields::<10>(prior, '\t')?;
    let mut state = State {
        id: Identity::parse(id)?,
        phase: Phase::parse(phase)?,
        cancel: Cancel::parse(cancel)?,
        outcome: Outcome::parse(outcome)?,
    };
    let unbound = matches!(state.phase, Phase::Intent | Phase::Unknown);
    let terminal = state.phase.terminal();
    if state.id.origin.contains(&"-")
        || state.id.task.is_none() != unbound
        || (unbound && state.id.child.is_some())
        || state.id.run.is_some() != terminal
        || (state.outcome != Outcome::None) != terminal
        || ((unbound || terminal) && state.cancel != Cancel::None)
    {
        return None;
    }

    let [id @ .., source, event, outcome] = fields::<10>(observation, '\t')?;
    let obs = Observation {
        id: Identity::parse(id)?,
        dispatch_response: match source {
            "dispatch" => true,
            "task" => false,
            _ => return None,
        },
        event: Event::parse(event)?,
        outcome: Outcome::parse(outcome)?,
    };
    let terminal = matches!(obs.event, Event::Inline | Event::Reference);
    if terminal != (obs.outcome != Outcome::None)
        || (!terminal && obs.id.run.is_some())
        || (obs.dispatch_response
            && matches!(obs.event, Event::CancelRequested | Event::CancelRefused | Event::CancelUnknown))
    {
        return None;
    }
    Some((reduce(&mut state, obs), state))
}

pub(super) fn run() -> ExitCode {
    let mut input = String::new();
    let result = io::stdin()
        .lock()
        .take((MAX_BYTES + 1) as u64)
        .read_to_string(&mut input)
        .ok()
        .filter(|len| *len <= MAX_BYTES)
        .and_then(|_| classify(&input));
    let Some((effect, state)) = result else {
        eprintln!("Invalid advisory lifecycle evidence.");
        return ExitCode::from(3);
    };
    println!(
        "{effect}\n{}\t{}\t{}\t{}\t{}\t{}\t{}",
        state.id.origin.join("\t"),
        state.id.task.unwrap_or("-"),
        state.id.child.unwrap_or("-"),
        state.id.run.unwrap_or("-"),
        state.phase.token(),
        state.cancel.token(),
        state.outcome.token(),
    );
    ExitCode::SUCCESS
}
