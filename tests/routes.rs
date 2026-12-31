use std::process::{Command, Output};

fn resolve(role: &str, routes: &str) -> Output {
    Command::new(env!("CARGO_BIN_EXE_gentle-t3-bridge"))
        .env_clear()
        .env("GENTLE_T3_ROUTES", routes)
        .args(["resolve", role])
        .output()
        .expect("run the bridge")
}

#[test]
fn resolves_only_the_exact_role() {
    let routes = "explore\tantigravity\tgemini-helium\nverify\tother\tmodel-v2";
    let exact = resolve("explore", routes);
    assert!(exact.status.success());
    assert_eq!(exact.stdout, b"antigravity\tgemini-helium\n");
    let absent = resolve("Explore", routes);
    assert_eq!(absent.status.code(), Some(2));
    assert!(absent.stdout.is_empty());
    assert_eq!(absent.stderr, b"No route for the requested role.\n");
}

#[test]
fn rejects_the_whole_configuration_if_malformed_or_ambiguous() {
    for routes in [
        "explore\tinstance\tmodel\nexplore\tother\tmodel",
        "explore\tinstance\tmodel\nverify\tsecond",
        "explore\tinstance\tmodel\textra",
    ] {
        let rejected = resolve("explore", routes);
        assert_eq!(rejected.status.code(), Some(3));
        assert!(rejected.stdout.is_empty());
        assert_eq!(rejected.stderr, b"Invalid or duplicate bridge route.\n");
    }
}

#[test]
fn versioned_profiles_select_an_exact_route_and_keep_options_typed() {
    let routes = "gentle-t3-routes/v1\nmixed\texplore\tanti\tantigravity\thelium\tthought_level=str:low\tfeature=bool:false\nlocal\texplore\tpi\tpi\tscripted";
    let result = Command::new(env!("CARGO_BIN_EXE_gentle-t3-bridge"))
        .env_clear()
        .env("GENTLE_T3_ROUTES", routes)
        .env("GENTLE_T3_PROFILE", "mixed")
        .args(["resolve", "explore"])
        .output()
        .expect("run the bridge");
    assert!(result.status.success());
    assert_eq!(result.stdout, b"anti\thelium\tantigravity\tthought_level=str:low\tfeature=bool:false\n");
    assert_eq!(resolve("explore", routes).status.code(), Some(3));
}

#[test]
fn versioned_profiles_reject_invalid_options_even_on_another_profile() {
    for invalid in ["x=bool:off", "x=str:ok\tx=str:again", "x=raw"] {
        let result = Command::new(env!("CARGO_BIN_EXE_gentle-t3-bridge"))
            .env_clear()
            .env("GENTLE_T3_PROFILE", "mixed")
            .env("GENTLE_T3_ROUTES", format!(
                "gentle-t3-routes/v1\nmixed\texplore\tanti\tantigravity\thelium\nother\texplore\tpi\tpi\tscripted\t{invalid}"
            ))
            .args(["resolve", "explore"])
            .output()
            .expect("run the bridge");
        assert_eq!(result.status.code(), Some(3));
        assert!(result.stdout.is_empty());
    }
}

#[test]
fn legacy_crlf_config_remains_compatible() {
    let result = resolve("explore", "explore\tinstance\tmodel\r\n");
    assert!(result.status.success());
    assert_eq!(result.stdout, b"instance\tmodel\n");
    assert!(result.stderr.is_empty());
}

#[test]
fn a_missing_profile_never_falls_back_to_another_profile() {
    let result = Command::new(env!("CARGO_BIN_EXE_gentle-t3-bridge"))
        .env_clear()
        .env("GENTLE_T3_PROFILE", "missing")
        .env("GENTLE_T3_ROUTES", "gentle-t3-routes/v1\nknown\texplore\tpi\tpi\tmodel")
        .args(["resolve", "explore"])
        .output()
        .expect("run the bridge");
    assert_eq!(result.status.code(), Some(3));
    assert!(result.stdout.is_empty());
    assert_eq!(result.stderr, b"Invalid or duplicate bridge route.\n");
}

#[cfg(unix)]
#[test]
fn native_launcher_forwards_arguments_and_uses_the_installed_routes() {
    use std::{fs, process::Command};
    let root = std::env::temp_dir().join(format!("gt3-launcher-test-{}", std::process::id()));
    fs::create_dir_all(root.join("bin")).unwrap();
    let launcher = root.join("bin/launch-pi.exe");
    let resolver = env!("CARGO_BIN_EXE_gentle-t3-bridge");
    fs::copy(resolver, &launcher).unwrap();
    fs::copy(resolver, root.join("bin/gentle-t3-bridge.exe")).unwrap();
    let child = std::path::Path::new("/bin/sh");
    // A shell script is only a fixture. Production invokes the bundled Node executable.
    let script = root.join("fake-pi");
    fs::write(&script, format!("exec \"{resolver}\" resolve \"$1\"\n")).unwrap();
    fs::write(root.join("bin/runtime"), format!("{}\n{}\n{}\n", child.display(), script.display(), root.display())).unwrap();
    fs::write(root.join("profile"), "research\n").unwrap();
    fs::write(root.join("routes.tsv"), "gentle-t3-routes/v1\nresearch\texplore\tantigravity\tantigravity\tgemini-helium\n").unwrap();
    let result = Command::new(launcher).arg("explore").output().unwrap();
    fs::remove_dir_all(root).unwrap();
    assert!(result.status.success(), "{:?}", result);
    assert_eq!(result.stdout, b"antigravity\tgemini-helium\tantigravity\n");
}
