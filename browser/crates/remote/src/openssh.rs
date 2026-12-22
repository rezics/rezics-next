//! The platform client owns authentication, host verification and transport.
use crate::Result;
use serde::Deserialize;
use std::path::PathBuf;

pub const FAILED: &str =
    "OpenSSH could not connect. Check the address, trusted host key and SSH agent.";
const MISSING: &str = "The system OpenSSH client is unavailable.";

pub enum Channel {
    Shell,
    Files,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    host: String,
    username: String,
    port: u16,
}

impl Target {
    pub fn arguments(&self, channel: Channel) -> Result<Vec<String>> {
        crate::validate_address(&self.host, self.port)?;
        let user = &self.username;
        if !(1..=64).contains(&user.len())
            || user.starts_with('-')
            || !user
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        {
            return Err("Enter a valid server username.");
        }
        // Ignore local config, including hooks, proxy commands and shared sockets.
        // Public keys are used through the local agent only, never forwarded.
        let mut args = vec![
            "-F",
            "none",
            "-a",
            "-x",
            "-e",
            "none",
            "-oBatchMode=yes",
            "-oPreferredAuthentications=publickey",
            "-oIdentityFile=none",
            "-oStrictHostKeyChecking=yes",
            "-oUpdateHostKeys=no",
            "-oClearAllForwardings=yes",
            "-oConnectTimeout=15",
            "-oServerAliveInterval=30",
            "-oServerAliveCountMax=3",
            "-l",
            &self.username,
            "-p",
        ]
        .into_iter()
        .map(String::from)
        .collect::<Vec<_>>();
        args.push(self.port.to_string());
        match channel {
            Channel::Shell => args.extend(["-tt".into(), self.host.clone()]),
            Channel::Files => {
                args.extend(["-T".into(), "-s".into(), self.host.clone(), "sftp".into()])
            }
        }
        Ok(args)
    }
}

pub fn executable() -> Result<PathBuf> {
    #[cfg(unix)]
    let path = PathBuf::from("/usr/bin/ssh");
    #[cfg(windows)]
    let path = crate::windows::system_directory()?.join(r"OpenSSH\ssh.exe");
    if !path.is_absolute() || !path.is_file() {
        return Err(MISSING);
    }
    Ok(path)
}

#[cfg(windows)]
pub use crate::windows::environment;

#[cfg(unix)]
pub fn environment() -> impl Iterator<Item = (&'static str, std::ffi::OsString)> {
    ["HOME", "LANG", "SSH_AUTH_SOCK"]
        .into_iter()
        .filter_map(|key| std::env::var_os(key).map(|value| (key, value)))
}
