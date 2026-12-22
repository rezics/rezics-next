//! One-shot launch. The OS desktop client owns credentials and session lifetime.
use crate::{Result, wire};
use serde::Deserialize;
use std::process::{Command, Stdio};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    host: String,
    port: u16,
}

pub fn launch(target: Target) -> Result<()> {
    crate::validate_address(&target.host, target.port)?;
    let host = if target.host.contains(':') {
        format!("[{}]", target.host)
    } else {
        target.host
    };
    client(&format!("{host}:{}", target.port))?
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "The desktop client could not start. Check its installation.")?;
    wire::send(serde_json::json!({ "type": "launched" }))
}

#[cfg(windows)]
fn client(server: &str) -> Result<Command> {
    use crate::windows;

    let system = windows::system_directory()?;
    let mut command = Command::new(system.join("mstsc.exe"));
    command
        .current_dir(system)
        .env_clear()
        .envs(windows::environment())
        .arg(format!("/v:{server}"))
        .args(["/public", "/prompt"]);
    Ok(command)
}

#[cfg(target_os = "linux")]
fn client(server: &str) -> Result<Command> {
    use std::os::unix::process::CommandExt;

    // Pass only the desktop session and user directories. KRDC handles its own
    // settings and prompts. No shell, browser pipes or URL handler lookup.
    let mut command = Command::new("/usr/bin/krdc");
    command
        .current_dir("/usr/bin")
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .process_group(0)
        .arg(format!("rdp://{server}"));
    for key in [
        "HOME",
        "USER",
        "LOGNAME",
        "LANG",
        "LC_ALL",
        "DISPLAY",
        "WAYLAND_DISPLAY",
        "XAUTHORITY",
        "DBUS_SESSION_BUS_ADDRESS",
        "XDG_RUNTIME_DIR",
        "XDG_CONFIG_HOME",
        "XDG_DATA_HOME",
        "XDG_CACHE_HOME",
        "XDG_STATE_HOME",
        "XDG_CURRENT_DESKTOP",
        "XDG_SESSION_TYPE",
    ] {
        if let Some(value) = std::env::var_os(key) {
            command.env(key, value);
        }
    }
    Ok(command)
}

#[cfg(not(any(windows, target_os = "linux")))]
fn client(_: &str) -> Result<Command> {
    Err("Remote Desktop handoff requires Windows or Linux.")
}
