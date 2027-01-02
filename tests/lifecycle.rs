use std::{
    io::Write,
    process::{Command, Output, Stdio},
};

const VERSION: &str = "gentle-t3-advisory-lifecycle/v1";
const ORIGIN: &str = "thread-123\tsession-123\tgeneration-123\trequest-123";

fn run(input: &str) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_gentle-t3-bridge"))
        .env_clear()
        .arg("advisory-lifecycle")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
    child.wait_with_output().unwrap()
}

fn input(state: &str, event: &str) -> String {
    format!("{VERSION}\n{ORIGIN}\t{state}\n{ORIGIN}\t{event}\n")
}

fn check(state: &str, event: &str, effect: &str, next: &str) {
    expect(run(&input(state, event)), effect, next);
}

fn expect(result: Output, effect: &str, next: &str) {
    assert_eq!(result.status.code(), Some(0), "{result:?}");
    assert_eq!(result.stderr, b"");
    assert_eq!(result.stdout, format!("{effect}\n{ORIGIN}\t{next}\n").as_bytes());
}

const INTENT: &str = "-\t-\t-\tintent\tnone\t-";
const UNKNOWN: &str = "-\t-\t-\tunknown\tnone\t-";
const PENDING: &str = "task-123\tchild-123\t-\tpending\tnone\t-";
const HUMAN: &str = "task-123\tchild-123\t-\thuman-action\tnone\t-";
const REQUESTED: &str = "task-123\tchild-123\t-\tpending\trequested\t-";
const REFUSED: &str = "task-123\tchild-123\t-\tpending\trefused\t-";
const CANCEL_UNKNOWN: &str = "task-123\tchild-123\t-\tpending\tunknown\t-";
const REFERENCE: &str = "task-123\tchild-123\trun-123\treference\tnone\tcompleted";
const DELIVERED: &str = "task-123\tchild-123\trun-123\tdelivered\tnone\tcompleted";
const INLINE: &str = "task-123\tchild-123\trun-123\ttask\tinline\tcompleted";
const REF: &str = "task-123\tchild-123\trun-123\ttask\treference\tcompleted";

#[test]
fn retains_known_work_but_never_guesses_an_unknown_launch() {
    check(INTENT, "-\t-\t-\tdispatch\tlost\t-", "launch-unknown", UNKNOWN);
    check(UNKNOWN, "task-123\tchild-123\t-\ttask\tpending\t-", "unresolved", UNKNOWN);
    check(UNKNOWN, "task-123\tchild-123\t-\tdispatch\tpending\t-", "pending", PENDING);
    check(INTENT, "task-123\tchild-123\t-\tdispatch\tpending\t-", "pending", PENDING);
    check(PENDING, "task-123\tchild-123\t-\ttask\tlost\t-", "pending", PENDING);
}

#[test]
fn preserves_human_action_until_matching_progress() {
    let event = "task-123\tchild-123\t-\ttask\thuman-action\t-";
    check(PENDING, event, "human-action", HUMAN);
    check(INTENT, &event.replace("\ttask\t", "\tdispatch\t"), "human-action", HUMAN);
    check(HUMAN, "task-123\tchild-123\t-\ttask\tlost\t-", "human-action", HUMAN);
    check(HUMAN, "task-123\tchild-123\t-\ttask\tpending\t-", "pending", PENDING);
}

#[test]
fn cancel_observations_are_not_terminal_and_completion_wins() {
    check(PENDING, "task-123\tchild-123\t-\ttask\tcancel-refused\t-", "unresolved", PENDING);
    check(PENDING, "task-123\tchild-123\t-\ttask\tcancel-requested\t-", "cancel-requested", REQUESTED);
    check(REQUESTED, "task-123\tchild-123\t-\ttask\tcancel-refused\t-", "cancel-refused", REFUSED);
    check(REQUESTED, "task-123\tchild-123\t-\ttask\tcancel-unknown\t-", "cancel-unknown", CANCEL_UNKNOWN);
    check(CANCEL_UNKNOWN, "task-123\tchild-123\t-\ttask\tcancel-refused\t-", "cancel-refused", REFUSED);
    check(REFUSED, "task-123\tchild-123\t-\ttask\tcancel-requested\t-", "unresolved", REFUSED);
    for state in [REQUESTED, REFUSED, CANCEL_UNKNOWN] {
        check(state, INLINE, "present-inline", DELIVERED);
    }
    check(DELIVERED, "task-123\tchild-123\t-\ttask\tcancel-refused\t-", "terminal-retained", DELIVERED);
    check(REQUESTED, &INLINE.replace("completed", "cancelled"), "present-inline", &DELIVERED.replace("completed", "cancelled"));
}

#[test]
fn nonterminal_observations_retain_the_first_known_child() {
    for (state, event, effect, next) in [
        (PENDING, "lost", "pending", PENDING),
        (PENDING, "cancel-requested", "cancel-requested", REQUESTED),
        (REQUESTED, "cancel-refused", "cancel-refused", REFUSED),
        (REQUESTED, "cancel-unknown", "cancel-unknown", CANCEL_UNKNOWN),
    ] {
        check(&state.replace("child-123", "-"),
            &format!("task-123\tchild-123\t-\ttask\t{event}\t-"), effect, next);
        check(next, &INLINE.replace("child-123", "other-child"), "unresolved", next);
        check(next, INLINE, "present-inline", DELIVERED);
    }
}

#[test]
fn inline_and_reference_delivery_are_monotonic() {
    check(PENDING, INLINE, "present-inline", DELIVERED);
    check(INTENT, &INLINE.replace("\ttask\t", "\tdispatch\t"), "present-inline", DELIVERED);
    check(PENDING, REF, "read-reference", REFERENCE);
    check(REFERENCE, REF, "reference-pending", REFERENCE);
    check(REFERENCE, INLINE, "present-inline", DELIVERED);
    check(DELIVERED, INLINE, "already-delivered", DELIVERED);
    check(DELIVERED, REF, "already-delivered", DELIVERED);
    check(DELIVERED, "task-123\tchild-123\t-\ttask\tpending\t-", "terminal-retained", DELIVERED);
    check(PENDING, &REF.replace("completed", "failed"), "read-reference", &REFERENCE.replace("completed", "failed"));
}

#[test]
fn missing_or_mismatched_association_never_looks_delivered() {
    for id in ORIGIN.split('\t') {
        for replacement in ["123", "-"] {
            let wire = input(DELIVERED, INLINE);
            let (before, observation) = wire.rsplit_once(&format!("\n{ORIGIN}\t")).unwrap();
            let observed = ORIGIN.replace(id, replacement);
            expect(run(&format!("{before}\n{observed}\t{observation}")), "unresolved", DELIVERED);
        }
    }
    for (state, event) in [(PENDING, INLINE), (REFERENCE, INLINE), (DELIVERED, INLINE)] {
        for id in ["task-123", "child-123", "run-123"] {
            check(state, &event.replace(id, "-"), "unresolved", state);
            if id != "run-123" || state != PENDING {
                check(state, &event.replace(id, "123"), "unresolved", state);
            }
        }
    }
    check(DELIVERED, &INLINE.replace("completed", "cancelled"), "unresolved", DELIVERED);
    let no_child = |value: &str| value.replace("child-123", "-");
    check(&no_child(PENDING), INLINE, "present-inline", DELIVERED);
    check(&no_child(PENDING), &no_child(REF), "read-reference", &no_child(REFERENCE));
    check(&no_child(REFERENCE), INLINE, "unresolved", &no_child(REFERENCE));
    check(&no_child(REFERENCE), &no_child(INLINE), "present-inline", &no_child(DELIVERED));
}

#[test]
fn rejects_invalid_wire_without_echoing_input() {
    let valid = input(PENDING, INLINE);
    for bad in [
        valid.replace("/v1", "/v2"),
        valid.replace("thread-123", ""),
        valid.replace("child-123", "bad field"),
        valid.replace("child-123", &"x".repeat(201)),
        valid.replace("\ttask\tinline", "\twake-text\tinline"),
        valid.replace("\tinline\tcompleted", "\tinline\t-"),
        valid.replace("\tpending\tnone\t-", "\tdelivered\tnone\tcompleted"),
        format!("{valid}surplus\n"),
        "x".repeat(4097),
    ] {
        let result = run(&bad);
        assert_eq!(result.status.code(), Some(3), "{result:?}");
        assert_eq!(result.stdout, b"");
        assert_eq!(result.stderr, b"Invalid advisory lifecycle evidence.\n");
    }
}
