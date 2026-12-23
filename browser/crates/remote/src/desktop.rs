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

pub enum Protocol {
    Rdp,
    Vnc,
}

pub fn launch(protocol: Protocol, target: Target) -> Result<()> {
    crate::validate_address(&target.host, target.port)?;
    if matches!(protocol, Protocol::Vnc) && target.port < 100 {
        return Err("Use the full VNC port number from 100 to 65535.");
    }
    let host = if target.host.contains(':') {
        format!("[{}]", target.host)
    } else {
        target.host
    };
    client(protocol, &format!("{host}:{}", target.port))?
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "The desktop client could not start. Check its installation.")?;
    wire::send(serde_json::json!({ "type": "launched" }))
}

#[cfg(windows)]
fn client(protocol: Protocol, server: &str) -> Result<Command> {
    use crate::windows;

    if !matches!(protocol, Protocol::Rdp) {
        return Err("The VNC client requires Linux.");
    }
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
fn client(protocol: Protocol, server: &str) -> Result<Command> {
    use std::os::unix::process::CommandExt;

    let scheme = match protocol {
        Protocol::Rdp => "rdp",
        Protocol::Vnc => "vnc",
    };
    // Pass only the desktop session and user directories. KRDC handles its own
    // settings and prompts. No shell, browser pipes or URL handler lookup.
    let mut command = Command::new("/usr/bin/krdc");
    command
        .current_dir("/usr/bin")
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .process_group(0)
        .arg(format!("{scheme}://{server}"));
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
fn client(_: Protocol, _: &str) -> Result<Command> {
    Err("Desktop handoff is unavailable on this platform.")
}
