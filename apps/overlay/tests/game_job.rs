#![cfg(all(windows, target_arch = "x86_64"))]

use std::{
    env, fs,
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::CloseHandle,
    System::{
        JobObjects::{IsProcessInJob, OpenJobObjectW},
        SystemServices::JOB_OBJECT_QUERY,
        Threading::GetCurrentProcess,
    },
};

fn wait_for(path: &str) {
    let start = Instant::now();
    while !std::path::Path::new(path).exists() {
        assert!(start.elapsed() < Duration::from_secs(15), "missing {path}");
        thread::sleep(Duration::from_millis(20));
    }
}

// These two fixtures run in separate copies of this test binary.
#[test]
fn descendant() {
    if env::var_os("REZICS_GAME_JOB_FIXTURE").is_some() {
        fs::write("child-ready", []).unwrap();
        wait_for("release");
    }
}

#[test]
fn bootstrap() {
    if env::var_os("REZICS_GAME_JOB_FIXTURE").is_some() {
        // Intentionally leave the child running after this short-lived launcher exits.
        let _child = Command::new(env::current_exe().unwrap())
            .args(["--exact", "descendant"])
            .spawn()
            .unwrap();
        wait_for("child-ready");
        fs::write("starter-finished", []).unwrap();
    }
}

#[test]
fn holds_the_job_until_the_detached_child_closes() {
    let id = format!("781acbf0-7b92-4d6b-bc83-{:012x}", std::process::id());
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".temp").join(&id);
    fs::create_dir_all(&root).unwrap();
    let mut observer = Command::new(env!("CARGO_BIN_EXE_rezics-overlay"))
        .arg("--track-game")
        .env("REZICS_GAME_JOB_FIXTURE", "1")
        .current_dir(&root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let request = serde_json::json!({
        "sessionId": id, "executable": env::current_exe().unwrap(),
        "cwd": root, "args": ["--exact", "bootstrap"],
    });
    write!(observer.stdin.take().unwrap(), "{request}").unwrap();
    let mut frames = BufReader::new(observer.stdout.take().unwrap()).lines();
    assert_eq!(frames.next().unwrap().unwrap(), "started");
    wait_for(root.join("starter-finished").to_str().unwrap());
    thread::sleep(Duration::from_millis(500));
    assert!(observer.try_wait().unwrap().is_none());
    // The parent test process never belongs to this session.
    let name: Vec<u16> = format!("Local\\REZICS-Game-{id}\0").encode_utf16().collect();
    let job = unsafe { OpenJobObjectW(JOB_OBJECT_QUERY, 0, name.as_ptr()) };
    assert!(!job.is_null());
    let mut member = 1;
    assert_ne!(unsafe { IsProcessInJob(GetCurrentProcess(), job, &mut member) }, 0);
    unsafe { CloseHandle(job) };
    assert_eq!(member, 0);
    fs::write(root.join("release"), []).unwrap();
    assert_eq!(frames.next().unwrap().unwrap(), "drained 0");
    assert!(observer.wait().unwrap().success());
    fs::remove_dir_all(root).unwrap();
}
