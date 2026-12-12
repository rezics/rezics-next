//! A separate invocation of the packaged executable owns one launch. Overlay restart,
//! shortcut changes and WebView failure never close the lifetime observer.
use serde::Deserialize;
use std::{
    io::{self, Read, Write},
    mem::size_of,
    os::windows::io::AsRawHandle,
    path::PathBuf,
    process::{Command, ExitCode, Stdio},
    ptr::{null, null_mut},
    thread,
    time::Duration,
};
use windows_sys::Win32::{
    Foundation::{
        CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HANDLE_FLAG_INHERIT,
        SetHandleInformation,
    },
    System::{
        JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, IsProcessInJob,
            JOBOBJECT_BASIC_ACCOUNTING_INFORMATION, JobObjectBasicAccountingInformation,
            OpenJobObjectW, QueryInformationJobObject,
        },
        SystemServices::JOB_OBJECT_QUERY,
        Threading::GetCurrentProcess,
    },
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Launch {
    session_id: String,
    executable: PathBuf,
    cwd: PathBuf,
    args: Vec<String>,
}

fn name(id: &str) -> Option<Vec<u16>> {
    if id.len() != 36 || !id.bytes().enumerate().all(|(i, b)| {
        if matches!(i, 8 | 13 | 18 | 23) {
            b == b'-'
        } else {
            b.is_ascii_hexdigit()
        }
    }) {
        return None;
    }
    Some(format!("Local\\REZICS-Game-{id}\0").encode_utf16().collect())
}

pub struct GameJob(HANDLE);

impl Drop for GameJob {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

impl GameJob {
    fn create(id: &str) -> Option<Self> {
        let name = name(id)?;
        let handle = unsafe { CreateJobObjectW(null(), name.as_ptr()) };
        if handle.is_null() {
            return None;
        }
        let job = Self(handle);
        if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
            return None;
        }
        // Join before creating any game process. Even a one-instruction bootstrap
        // inherits membership. No breakaway, limits, or kill-on-close flags.
        let owner = unsafe { GetCurrentProcess() };
        (unsafe { AssignProcessToJobObject(handle, owner) } != 0).then_some(job)
    }

    pub fn open(id: &str, observer: HANDLE) -> Option<Self> {
        let name = name(id)?;
        let handle = unsafe { OpenJobObjectW(JOB_OBJECT_QUERY, 0, name.as_ptr()) };
        if handle.is_null() {
            return None;
        }
        let job = Self(handle);
        job.contains(observer).then_some(job)
    }

    pub fn contains(&self, process: HANDLE) -> bool {
        let mut member = 0;
        unsafe { IsProcessInJob(process, self.0, &mut member) != 0 && member != 0 }
    }

    fn counts(&self) -> io::Result<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION> {
        let mut counts = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
        let ok = unsafe {
            QueryInformationJobObject(
                self.0,
                JobObjectBasicAccountingInformation,
                (&mut counts as *mut JOBOBJECT_BASIC_ACCOUNTING_INFORMATION).cast(),
                size_of::<JOBOBJECT_BASIC_ACCOUNTING_INFORMATION>() as u32,
                null_mut(),
            )
        };
        if ok == 0 || counts.ActiveProcesses == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(counts)
    }
}

fn observe() -> io::Result<()> {
    let mut input = Vec::new();
    io::stdin().lock().take(262_145).read_to_end(&mut input)?;
    let mut out = io::stdout().lock();
    let launch: Launch = serde_json::from_slice(&input)?;
    if input.len() > 262_144
        || !launch.executable.is_absolute()
        || !launch.cwd.is_absolute()
        || !launch.executable.extension().is_some_and(|v| v.eq_ignore_ascii_case("exe"))
    {
        return writeln!(out, "rejected");
    }
    // Child stdio is null, but Windows can also inherit handles outside the
    // three standard slots. Keep both ends of the protocol private.
    for handle in [io::stdin().as_raw_handle(), io::stdout().as_raw_handle()] {
        if unsafe { SetHandleInformation(handle, HANDLE_FLAG_INHERIT, 0) } == 0 {
            return writeln!(out, "unavailable");
        }
    }
    let Some(job) = GameJob::create(&launch.session_id) else {
        return writeln!(out, "unavailable");
    };
    let Ok(mut child) = Command::new(launch.executable)
        .current_dir(launch.cwd)
        .args(launch.args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return writeln!(out, "rejected");
    };
    if !job.contains(child.as_raw_handle()) {
        return Err(io::Error::other("unverified membership"));
    }
    writeln!(out, "started")?;
    out.flush()?;
    let root = child.wait()?.code().ok_or_else(|| io::Error::other("no exit status"))?;
    // This observer is the sole permanent member. An exit without a live
    // descendant may be a handoff to an unrelated client. Ask the player.
    let counts = job.counts()?;
    if counts.TotalProcesses < 3 || counts.ActiveProcesses == 1 {
        return writeln!(out, "confirm {root}");
    }
    while job.counts()?.ActiveProcesses > 1 {
        thread::sleep(Duration::from_millis(250));
    }
    writeln!(out, "drained {root}")
}

pub fn run() -> ExitCode {
    match observe() {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}
