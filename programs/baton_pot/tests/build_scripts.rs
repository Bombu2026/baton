//! The scripts between the source and the deployed bytes. `build.sh` must refuse
//! any cargo-build-sbf but the pinned one, and any cluster whose derived
//! constants fail `tests/constants_derivation.rs` (POT-01). It must leave no
//! binary in `target/deploy`, where a bare tests-svm run would load it with the
//! wrong cluster's constants. `check-artifact.sh` must refuse a deployable
//! artifact that differs from the tested binary, then run tests-svm on the
//! artifact itself. A stub `cargo` and a stub `llvm-readelf` stand for the
//! toolchain and log each call: no test here builds or tests anything for real.

#![cfg(unix)]

use serde_json::Value;
use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::{Command, Output},
};

const MANIFEST_DIR: &str = env!("CARGO_MANIFEST_DIR");
const PINNED_CARGO_BUILD_SBF: &str = "4.5.0";
/// The last image of solana-verify 0.6.1: cargo-build-sbf 4.3.0, platform-tools v1.57.
const VERIFY_IMAGE_SOLANA: &str = "4.3.0";
const CLI_WARNING: &str = "warning: This `cargo-build-sbf` was installed with the Solana CLI.";
/// What the stub `cargo build-sbf` writes to `target/deploy/baton_pot.so`.
const STUB_SO: &[u8] = b"\x7fELF stub build";
const DERIVATION_TEST: &str = "--test constants_derivation";
/// What the platform-tools llvm-readelf prints for a final SBPF v3 ELF.
const FINAL_V3_READELF: &str = concat!(
    "  Machine:                           EM_BPF\n",
    "  Flags:                             0x3\n",
    "  LOAD           0x0000e8 0x0000000000000000 0x0000000000000000 0x0004e0 0x0004e0 R   0x8\n",
    "  LOAD           0x0005c8 0x0000000100000000 0x0000000100000000 0x005e50 0x005e50   E 0x8\n",
);

enum BuildSbf {
    Version(&'static str),
    Missing,
}

/// A scratch directory with a stub `cargo` first in PATH.
struct Sandbox {
    dir: PathBuf,
}

impl Sandbox {
    fn new(name: &str, build_sbf: BuildSbf, test_exit: u8) -> Self {
        let dir = std::env::temp_dir().join(format!("baton_pot-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("bin")).expect("sandbox");
        let stub_so = dir.join("stub.so");
        fs::write(&stub_so, STUB_SO).expect("stub binary");
        // `--version` answers; any other build-sbf call "builds" the stub binary.
        let build_sbf_branch = match build_sbf {
            BuildSbf::Version(version) => format!(
                "if [ \"$2\" = --version ]; then echo '{CLI_WARNING}' >&2; \
                 echo 'cargo-build-sbf {version}'; \
                 echo 'Default platform-tools: v1.57'; exit 0; fi; \
                 mkdir -p target/deploy && cp '{so}' target/deploy/baton_pot.so; exit 0",
                so = stub_so.display(),
            ),
            BuildSbf::Missing => "echo 'error: no such command: `build-sbf`' >&2; exit 101".into(),
        };
        let stub = format!(
            "#!/bin/sh\n\
             printf '%s|%s|%s\\n' \"$PWD\" \"${{BATON_POT_SO:-}}\" \"$*\" >> '{log}'\n\
             case \"$1\" in\n\
             build-sbf) {build_sbf_branch} ;;\n\
             test) exit {test_exit} ;;\n\
             esac\n\
             exit 0\n",
            log = dir.join("cargo.log").display(),
        );
        write_executable(&dir.join("bin/cargo"), &stub);
        Self { dir }
    }

    fn project(&self) -> PathBuf {
        self.dir.join("project")
    }

    /// A stub llvm-readelf where `build.sh` looks for it, under the sandbox HOME.
    fn install_readelf(&self) {
        let path = self
            .dir
            .join("home/.cache/solana")
            .join(tools_version())
            .join("platform-tools/llvm/bin/llvm-readelf");
        let stub = format!("#!/bin/sh\nprintf '%s' '{FINAL_V3_READELF}'\n");
        write_executable(&path, &stub);
    }

    /// Writes `bytes` at `relative` inside the project copy.
    fn project_file(&self, relative: &str, bytes: &[u8]) -> PathBuf {
        let path = self.project().join(relative);
        fs::create_dir_all(path.parent().expect("parent")).expect("project dirs");
        fs::write(&path, bytes).expect("project file");
        path
    }

    fn file(&self, name: &str, bytes: &[u8]) -> PathBuf {
        let path = self.dir.join(name);
        fs::write(&path, bytes).expect("scratch file");
        path
    }

    /// Each call of the stub: (working directory, BATON_POT_SO, arguments).
    fn calls(&self) -> Vec<(String, String, String)> {
        fs::read_to_string(self.dir.join("cargo.log"))
            .unwrap_or_default()
            .lines()
            .map(|line| {
                let parts: Vec<&str> = line.splitn(3, '|').collect();
                (parts[0].into(), parts[1].into(), parts[2].into())
            })
            .collect()
    }

    /// Runs a copy of `build.sh` next to a copy of `Cargo.toml`: whatever the
    /// script deletes under `target/` belongs to the sandbox.
    fn run_build_sh(&self, args: &[&str]) -> Output {
        let project = self.project();
        fs::create_dir_all(&project).expect("project copy");
        ["build.sh", "Cargo.toml"].iter().for_each(|name| {
            fs::copy(Path::new(MANIFEST_DIR).join(name), project.join(name)).expect("copy");
        });
        self.run(&project.join("build.sh"), args, &self.dir)
    }

    fn check_pair(&self, cluster: &str, artifact: &Path, reference: &Path) -> Output {
        let args = [
            cluster,
            artifact.to_str().expect("UTF-8"),
            reference.to_str().expect("UTF-8"),
        ];
        self.run_check_artifact(&args, &self.dir)
    }

    fn run_check_artifact(&self, args: &[&str], cwd: &Path) -> Output {
        self.run(
            &Path::new(MANIFEST_DIR).join("check-artifact.sh"),
            args,
            cwd,
        )
    }

    fn run(&self, script: &Path, args: &[&str], cwd: &Path) -> Output {
        let path = format!(
            "{}:{}",
            self.dir.join("bin").display(),
            std::env::var("PATH").unwrap_or_default()
        );
        Command::new("bash")
            .arg(script)
            .args(args)
            .current_dir(cwd)
            .env("PATH", path)
            .env("HOME", self.dir.join("home"))
            .env_remove("BATON_POT_SO")
            .output()
            .expect("bash runs")
    }
}

fn write_executable(path: &Path, script: &str) {
    fs::create_dir_all(path.parent().expect("parent")).expect("stub dirs");
    fs::write(path, script).expect("stub");
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).expect("chmod");
}

/// The platform-tools pin of `[package.metadata.solana]`, e.g. `v1.57`.
fn tools_version() -> String {
    let manifest =
        fs::read_to_string(Path::new(MANIFEST_DIR).join("Cargo.toml")).expect("manifest");
    manifest
        .lines()
        .find_map(|line| line.strip_prefix("tools-version = \""))
        .and_then(|rest| rest.strip_suffix('"'))
        .expect("tools-version in Cargo.toml")
        .to_owned()
}

fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

/// A sandbox whose toolchain is the pinned one and whose constants tests exit
/// with `test_exit`.
fn pinned_sandbox(name: &str, test_exit: u8) -> Sandbox {
    let sandbox = Sandbox::new(name, BuildSbf::Version(PINNED_CARGO_BUILD_SBF), test_exit);
    sandbox.install_readelf();
    sandbox
}

fn build_call(feature: &str) -> String {
    format!("build-sbf --arch v3 --features {feature} -- --locked")
}

fn derivation_call(feature: &str) -> String {
    format!("test --locked --features {feature} {DERIVATION_TEST}")
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

fn same_file(left: &str, right: &Path) -> bool {
    fs::canonicalize(left).ok() == fs::canonicalize(right).ok()
}

#[test]
fn build_sh_refuses_a_cargo_build_sbf_other_than_the_pinned_one() {
    let sandbox = Sandbox::new("build-old", BuildSbf::Version("4.3.0"), 0);
    let output = sandbox.run_build_sh(&["devnet"]);
    assert_eq!(output.status.code(), Some(2), "{}", stderr(&output));
    let message = stderr(&output);
    assert!(message.contains(PINNED_CARGO_BUILD_SBF), "{message}");
    assert!(message.contains("4.3.0"), "{message}");
    let calls = sandbox.calls();
    assert_eq!(calls.len(), 1, "no build may start: {calls:?}");
    assert_eq!(calls[0].2, "build-sbf --version");
}

#[test]
fn build_sh_refuses_when_cargo_build_sbf_is_missing() {
    let sandbox = Sandbox::new("build-missing", BuildSbf::Missing, 0);
    let output = sandbox.run_build_sh(&["devnet"]);
    assert_eq!(output.status.code(), Some(2), "{}", stderr(&output));
    assert!(stderr(&output).contains(PINNED_CARGO_BUILD_SBF));
    assert_eq!(sandbox.calls().len(), 1);
}

/// No target: the script stops at its usage line or at a missing llvm-readelf,
/// after the version gate, before any build.
#[test]
fn build_sh_accepts_the_pinned_version_despite_the_cli_warning() {
    let sandbox = Sandbox::new("build-pinned", BuildSbf::Version(PINNED_CARGO_BUILD_SBF), 0);
    let output = sandbox.run_build_sh(&[]);
    let message = stderr(&output);
    assert_eq!(output.status.code(), Some(2), "{message}");
    assert!(!message.contains("cargo-build-sbf"), "{message}");
    assert_eq!(sandbox.calls().len(), 1);
}

fn call_args(sandbox: &Sandbox) -> Vec<String> {
    sandbox
        .calls()
        .into_iter()
        .map(|(_, _, args)| args)
        .collect()
}

/// POT-01: the compile guard does not bind the PDAs, the bumps and the pot ATA
/// to the program id. Only `constants_derivation` does: it gates every build.
#[test]
fn build_sh_runs_the_derivation_tests_of_every_cluster_before_any_build() {
    let sandbox = pinned_sandbox("build-derivation", 0);
    let output = sandbox.run_build_sh(&["devnet", "mainnet"]);
    assert!(output.status.success(), "{}", stderr(&output));
    let expected = [
        "build-sbf --version".to_owned(),
        derivation_call("devnet"),
        derivation_call("mainnet"),
        build_call("devnet"),
        build_call("devnet"),
        build_call("mainnet"),
        build_call("mainnet"),
    ];
    assert_eq!(call_args(&sandbox), expected);
    let (cwd, _, _) = &sandbox.calls()[1];
    assert!(same_file(cwd, &sandbox.project()), "{cwd}");
}

#[test]
fn build_sh_stops_before_deleting_or_building_when_a_derivation_test_fails() {
    let sandbox = pinned_sandbox("build-derivation-red", 101);
    let kept = [
        sandbox.project_file("target/deploy/baton_pot.so", b"previous build"),
        sandbox.project_file("target/sbf/devnet/baton_pot.so", b"previous build"),
        sandbox.project_file("target/sbpfv3-solana-solana/marker", b"previous build"),
    ];
    let output = sandbox.run_build_sh(&["devnet"]);
    let message = stderr(&output);
    assert_eq!(output.status.code(), Some(1), "{message}");
    assert!(message.contains("constants_derivation"), "{message}");
    assert!(message.contains("src/constants.rs"), "{message}");
    let expected = ["build-sbf --version".to_owned(), derivation_call("devnet")];
    assert_eq!(call_args(&sandbox), expected);
    for path in &kept {
        assert_eq!(fs::read(path).ok().as_deref(), Some(&b"previous build"[..]));
    }
}

#[test]
fn build_sh_rejects_an_unknown_cluster_before_any_test() {
    let sandbox = pinned_sandbox("build-unknown", 0);
    let output = sandbox.run_build_sh(&["devnet", "testnet"]);
    assert_eq!(output.status.code(), Some(2), "{}", stderr(&output));
    assert!(stderr(&output).contains("testnet"), "{}", stderr(&output));
    assert_eq!(call_args(&sandbox), ["build-sbf --version"]);
}

/// The `BATON_POT_SO=… cargo test …` line build.sh prints for `cluster`.
fn tests_svm_command(output: &Output, cluster: &str) -> (String, String) {
    let needle = format!("target/sbf/{cluster}/baton_pot.so ");
    let line = stdout(output)
        .lines()
        .find(|line| line.contains("BATON_POT_SO=") && line.contains(&needle))
        .unwrap_or_else(|| panic!("no tests-svm command for {cluster}:\n{}", stdout(output)))
        .to_owned();
    let after = line.split("BATON_POT_SO=").nth(1).expect("path");
    let (so, command) = after.split_once(' ').expect("command");
    (so.to_owned(), command.trim_end().to_owned())
}

/// A bare `cargo test` in tests-svm loads `target/deploy/baton_pot.so` with the
/// mainnet constants: after `build.sh devnet`, it failed 19 tests on the devnet
/// binary. build.sh now moves each binary to `target/sbf/<cluster>/`, leaves
/// the program keypair alone and prints the exact tests-svm command.
#[test]
fn build_sh_leaves_target_deploy_without_binary_and_names_the_tests_svm_command() {
    let sandbox = pinned_sandbox("build-deploy-empty", 0);
    let keypair = sandbox.project_file("target/deploy/baton_pot-keypair.json", b"not a key");
    let output = sandbox.run_build_sh(&["devnet", "mainnet"]);
    assert!(output.status.success(), "{}", stderr(&output));
    let project = sandbox.project();
    assert!(!project.join("target/deploy/baton_pot.so").exists());
    assert_eq!(fs::read(&keypair).expect("keypair"), b"not a key");
    for (cluster, command) in [
        ("devnet", "cargo test --locked --features devnet"),
        ("mainnet", "cargo test --locked"),
    ] {
        let tested = project.join(format!("target/sbf/{cluster}/baton_pot.so"));
        assert_eq!(fs::read(&tested).expect("tested binary"), STUB_SO);
        let (so, printed) = tests_svm_command(&output, cluster);
        assert!(same_file(&so, &tested), "{so}");
        assert_eq!(printed, command);
    }
}

#[test]
fn manifest_names_the_solana_verify_image() {
    let output = Command::new(env!("CARGO"))
        .args([
            "metadata",
            "--no-deps",
            "--offline",
            "--format-version",
            "1",
        ])
        .arg("--manifest-path")
        .arg(Path::new(MANIFEST_DIR).join("Cargo.toml"))
        .output()
        .expect("cargo metadata runs");
    assert!(output.status.success(), "{}", stderr(&output));
    let metadata: Value = serde_json::from_slice(&output.stdout).expect("JSON");
    assert_eq!(metadata["metadata"]["cli"]["solana"], VERIFY_IMAGE_SOLANA);
}

#[test]
fn check_artifact_stops_when_the_artifact_is_not_the_tested_binary() {
    let sandbox = Sandbox::new("artifact-differs", BuildSbf::Missing, 0);
    let artifact = sandbox.file("docker.so", b"\x7fELF docker");
    let reference = sandbox.file("local.so", b"\x7fELF local");
    let output = sandbox.check_pair("devnet", &artifact, &reference);
    assert_eq!(output.status.code(), Some(1), "{}", stderr(&output));
    assert!(stderr(&output).contains("differs"), "{}", stderr(&output));
    assert!(sandbox.calls().is_empty(), "tests-svm must not run");
}

/// Same bytes except a trailing zero: `get-executable-hash` would match, the
/// deployed bytes would not be the tested ones.
#[test]
fn check_artifact_compares_whole_files_trailing_zeros_included() {
    let sandbox = Sandbox::new("artifact-zeros", BuildSbf::Missing, 0);
    let artifact = sandbox.file("docker.so", b"\x7fELF same\0");
    let reference = sandbox.file("local.so", b"\x7fELF same");
    let output = sandbox.check_pair("devnet", &artifact, &reference);
    assert_eq!(output.status.code(), Some(1), "{}", stderr(&output));
    assert!(sandbox.calls().is_empty());
}

#[test]
fn check_artifact_runs_tests_svm_on_the_devnet_artifact_itself() {
    let sandbox = Sandbox::new("artifact-devnet", BuildSbf::Missing, 0);
    let artifact = sandbox.file("docker.so", b"\x7fELF same");
    let reference = sandbox.file("local.so", b"\x7fELF same");
    let output = sandbox.check_pair("devnet", &artifact, &reference);
    assert!(output.status.success(), "{}", stderr(&output));
    let calls = sandbox.calls();
    assert_eq!(calls.len(), 1, "{calls:?}");
    let (cwd, so, args) = &calls[0];
    assert!(
        same_file(cwd, &Path::new(MANIFEST_DIR).join("tests-svm")),
        "{cwd}"
    );
    assert!(same_file(so, &artifact), "{so}");
    assert_eq!(args, "test --locked --features devnet");
}

/// tests-svm has no `mainnet` feature: its default constants are mainnet's.
#[test]
fn check_artifact_runs_tests_svm_without_feature_for_mainnet() {
    let sandbox = Sandbox::new("artifact-mainnet", BuildSbf::Missing, 0);
    let artifact = sandbox.file("docker.so", b"\x7fELF same");
    let reference = sandbox.file("local.so", b"\x7fELF same");
    let output = sandbox.check_pair("mainnet", &artifact, &reference);
    assert!(output.status.success(), "{}", stderr(&output));
    let calls = sandbox.calls();
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert_eq!(calls[0].2, "test --locked");
}

#[test]
fn check_artifact_resolves_relative_paths_from_the_caller_directory() {
    let sandbox = Sandbox::new("artifact-relative", BuildSbf::Missing, 0);
    let artifact = sandbox.file("docker.so", b"\x7fELF same");
    sandbox.file("local.so", b"\x7fELF same");
    let output = sandbox.run_check_artifact(&["devnet", "docker.so", "local.so"], &sandbox.dir);
    assert!(output.status.success(), "{}", stderr(&output));
    let calls = sandbox.calls();
    assert_eq!(calls.len(), 1, "{calls:?}");
    assert!(same_file(&calls[0].1, &artifact), "{}", calls[0].1);
}

#[test]
fn check_artifact_fails_when_tests_svm_fails() {
    let sandbox = Sandbox::new("artifact-red", BuildSbf::Missing, 101);
    let artifact = sandbox.file("docker.so", b"\x7fELF same");
    let reference = sandbox.file("local.so", b"\x7fELF same");
    let output = sandbox.check_pair("devnet", &artifact, &reference);
    assert!(!output.status.success());
    assert_eq!(sandbox.calls().len(), 1);
}

/// build.sh leaves no binary in `target/deploy`: there, only `solana-verify
/// build` can put the artifact.
#[test]
fn check_artifact_names_solana_verify_when_the_artifact_is_missing() {
    let sandbox = Sandbox::new("artifact-missing", BuildSbf::Missing, 0);
    let reference = sandbox.file("local.so", b"\x7fELF same");
    let missing = sandbox.dir.join("target/deploy/baton_pot.so");
    let output = sandbox.check_pair("devnet", &missing, &reference);
    assert_eq!(output.status.code(), Some(2), "{}", stderr(&output));
    assert!(
        stderr(&output).contains("solana-verify build"),
        "{}",
        stderr(&output)
    );
    assert!(sandbox.calls().is_empty());
}

#[test]
fn check_artifact_rejects_bad_arguments_before_any_test() {
    let sandbox = Sandbox::new("artifact-usage", BuildSbf::Missing, 0);
    let present = sandbox.file("present.so", b"\x7fELF");
    let present = present.to_str().unwrap();
    let missing = sandbox.dir.join("missing.so");
    let missing = missing.to_str().unwrap();
    let cases: [&[&str]; 5] = [
        &[],
        &["devnet"],
        &["testnet", present, present],
        &["devnet", missing, present],
        &["devnet", present, missing],
    ];
    for args in cases {
        let output = sandbox.run_check_artifact(args, &sandbox.dir);
        assert_eq!(
            output.status.code(),
            Some(2),
            "{args:?}: {}",
            stderr(&output)
        );
    }
    assert!(sandbox.calls().is_empty());
}
