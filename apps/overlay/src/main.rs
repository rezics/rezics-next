#[cfg(any(test, all(windows, target_arch = "x86_64")))]
mod controller;
#[cfg(all(windows, target_arch = "x86_64"))]
mod game_job;
#[cfg(any(test, all(windows, target_arch = "x86_64")))]
mod protocol;
#[cfg(any(test, all(windows, target_arch = "x86_64")))]
mod visibility;
#[cfg(all(windows, target_arch = "x86_64"))]
mod windows;

#[cfg(all(windows, target_arch = "x86_64"))]
fn main() -> std::process::ExitCode {
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--track-game")) {
        return game_job::run();
    }
    match windows::run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("REZICS Overlay: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}

#[cfg(not(all(windows, target_arch = "x86_64")))]
fn main() -> std::process::ExitCode {
    eprintln!("REZICS Overlay requires 64-bit Windows and WebView2.");
    std::process::ExitCode::FAILURE
}
