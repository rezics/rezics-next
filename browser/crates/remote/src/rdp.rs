//! One-shot launch. The OS desktop client owns credentials and session lifetime.
use crate::Result;
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    host: String,
    port: u16,
}

pub fn launch(target: Target) -> Result<()> {
    crate::validate_address(&target.host, target.port)?;
    #[cfg(windows)]
    {
        use crate::{windows, wire};
        use std::process::{Command, Stdio};

        let server = if target.host.contains(':') {
            format!("[{}]", target.host)
        } else {
            target.host
        };
        let system = windows::system_directory()?;
        Command::new(system.join("mstsc.exe"))
            .current_dir(system)
            .env_clear()
            .envs(windows::environment())
            .arg(format!("/v:{server}:{}", target.port))
            .args(["/public", "/prompt"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| "Windows Remote Desktop Connection could not be started.")?;
        wire::send(serde_json::json!({ "type": "launched" }))
    }
    #[cfg(not(windows))]
    Err("Remote Desktop handoff requires Windows.")
}
