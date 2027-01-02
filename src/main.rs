use std::{
    collections::HashSet, env, fs, io,
    path::Path,
    process::{Command, ExitCode},
};

mod lifecycle;

const ROUTES: &str = "GENTLE_T3_ROUTES";
const MAX_CONFIG_BYTES: usize = 16 * 1024;

fn identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 200
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-_.:/".contains(&byte))
}

struct Route<'a> {
    instance: &'a str,
    model: &'a str,
    driver: Option<&'a str>,
    options: Vec<&'a str>,
}

fn resolve<'a>(config: &'a str, profile: Option<&str>, role: &str) -> Result<Option<Route<'a>>, ()> {
    if config.len() > MAX_CONFIG_BYTES {
        return Err(());
    }
    let mut rows = config.lines().peekable();
    let versioned = rows.next_if(|row| *row == "gentle-t3-routes/v1").is_some();
    if versioned != profile.is_some() || profile.is_some_and(|profile| !identifier(profile)) {
        return Err(());
    }
    let mut seen = HashSet::new();
    let mut matched_profile = !versioned;
    let mut route = None;
    for row in rows {
        let mut fields = row.split('\t');
        let row_profile = if versioned {
            Some(fields.next().filter(|name| identifier(name)).ok_or(())?)
        } else {
            None
        };
        let key = fields.next().filter(|key| identifier(key)).ok_or(())?;
        let instance = fields.next().filter(|id| identifier(id)).ok_or(())?;
        let driver = if versioned {
            Some(fields.next().filter(|id| identifier(id)).ok_or(())?)
        } else {
            None
        };
        let model = fields.next().filter(|id| identifier(id)).ok_or(())?;
        if !seen.insert((row_profile, key)) {
            return Err(());
        }

        let mut names = HashSet::new();
        let mut options = Vec::new();
        for option in fields {
            let (name, typed) = option.split_once('=').ok_or(())?;
            let (kind, value) = typed.split_once(':').ok_or(())?;
            let valid_value = match kind {
                "str" => identifier(value),
                "bool" => matches!(value, "true" | "false"),
                _ => false,
            };
            if !versioned || !identifier(name) || !valid_value || !names.insert(name) {
                return Err(());
            }
            options.push(option);
        }
        if row_profile == profile {
            matched_profile = true;
            if key == role {
                route = Some(Route { instance, model, driver, options });
            }
        }
    }
    if !matched_profile {
        return Err(());
    }
    Ok(route)
}

fn launch_pi(executable: &Path) -> io::Result<i32> {
    let bin = executable.parent().ok_or_else(|| io::Error::other("Missing launcher directory"))?;
    let root = bin.parent().ok_or_else(|| io::Error::other("Missing installation directory"))?;
    let runtime = fs::read_to_string(bin.join("runtime"))?;
    let fields: Vec<_> = runtime.lines().collect();
    let [node, pi, agent] = fields.as_slice() else {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "Invalid installed Pi runtime"));
    };
    if !Path::new(node).is_absolute() || !Path::new(pi).is_absolute() || !Path::new(agent).is_absolute() {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "Expected absolute runtime paths"));
    }
    let status = Command::new(node)
        .arg(pi)
        .args(env::args_os().skip(1))
        .env("PI_CODING_AGENT_DIR", agent)
        .env("GENTLE_T3_BRIDGE_BIN", bin.join("gentle-t3-bridge.exe"))
        .env("GENTLE_T3_MANAGED_ROOT", root)
        .env("GENTLE_T3_PROFILE", fs::read_to_string(root.join("profile"))?.trim_end())
        .env(ROUTES, fs::read_to_string(root.join("routes.tsv"))?)
        .status()?;
    Ok(status.code().unwrap_or(1))
}

fn main() -> ExitCode {
    if let Ok(path) = env::current_exe() {
        if path.file_name().is_some_and(|name| name == "launch-pi.exe") {
            match launch_pi(&path) {
                Ok(code) => std::process::exit(code),
                Err(error) => {
                    eprintln!("Could not start installed Pi: {error}");
                    return ExitCode::FAILURE;
                }
            }
        }
    }
    let mut args = env::args_os().skip(1);
    let arguments = (args.next(), args.next(), args.next());
    if matches!(&arguments, (Some(command), None, None) if command == "advisory-lifecycle") {
        return lifecycle::run();
    }
    let (Some(command), Some(role), None) = arguments else {
        eprintln!("Usage: gentle-t3-bridge resolve ROLE");
        return ExitCode::from(64);
    };
    let Some(role) = role.to_str().filter(|role| command == "resolve" && identifier(role)) else {
        eprintln!("Usage: gentle-t3-bridge resolve ROLE");
        return ExitCode::from(64);
    };
    let config = match env::var(ROUTES) {
        Ok(config) => config,
        Err(env::VarError::NotPresent) => String::new(),
        Err(env::VarError::NotUnicode(_)) => {
            eprintln!("Invalid or duplicate bridge route.");
            return ExitCode::from(3);
        }
    };
    let profile = match env::var("GENTLE_T3_PROFILE") {
        Ok(profile) => Some(profile),
        Err(env::VarError::NotPresent) => None,
        Err(env::VarError::NotUnicode(_)) => {
            eprintln!("Invalid or duplicate bridge route.");
            return ExitCode::from(3);
        }
    };
    match resolve(&config, profile.as_deref(), role) {
        Ok(Some(Route { instance, model, driver, options })) => {
            print!("{instance}\t{model}");
            if let Some(driver) = driver {
                print!("\t{driver}");
                for option in options {
                    print!("\t{option}");
                }
            }
            println!();
            ExitCode::SUCCESS
        }
        Ok(None) => {
            eprintln!("No route for the requested role.");
            ExitCode::from(2)
        }
        Err(()) => {
            eprintln!("Invalid or duplicate bridge route.");
            ExitCode::from(3)
        }
    }
}
