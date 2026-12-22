//! The platform client owns authentication, host verification and transport.
use crate::Result;
use serde::Deserialize;
use std::{env, ffi::OsString, net::IpAddr, path::PathBuf};

pub const FAILED: &str =
    "OpenSSH could not connect. Check the address, trusted host key and SSH agent.";
const MISSING: &str = "The system OpenSSH client is unavailable.";

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Ssh,
    Sftp,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Target {
    pub mode: Mode,
    host: String,
    username: String,
    port: u16,
}

impl Target {
    pub fn validate(&self) -> Result<()> {
        let host = &self.host;
        let valid_host = host.parse::<IpAddr>().is_ok()
            || (host.len() <= 253
                && host.split('.').all(|label| {
                    (1..=63).contains(&label.len())
                        && !label.starts_with('-')
                        && !label.ends_with('-')
                        && label
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
                }));
        let user = &self.username;
        if !valid_host
            || self.port == 0
            || !(1..=64).contains(&user.len())
            || user.starts_with('-')
            || !user
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        {
            return Err("Enter a hostname or IP address, username and port from 1 to 65535.");
        }
        Ok(())
    }

    pub fn arguments(&self) -> Vec<String> {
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
        match self.mode {
            Mode::Ssh => args.extend(["-tt".into(), self.host.clone()]),
            Mode::Sftp => args.extend(["-T".into(), "-s".into(), self.host.clone(), "sftp".into()]),
        }
        args
    }
}

pub fn executable() -> Result<PathBuf> {
    #[cfg(unix)]
    let path = PathBuf::from("/usr/bin/ssh");
    #[cfg(windows)]
    let path =
        PathBuf::from(env::var_os("SystemRoot").ok_or(MISSING)?).join(r"System32\OpenSSH\ssh.exe");
    if !path.is_absolute() || !path.is_file() {
        return Err(MISSING);
    }
    Ok(path)
}

pub fn environment() -> impl Iterator<Item = (&'static str, OsString)> {
    #[cfg(unix)]
    let keys = ["HOME", "LANG", "SSH_AUTH_SOCK"];
    #[cfg(windows)]
    let keys = ["SystemRoot", "USERPROFILE", "ProgramData", "LOCALAPPDATA"];
    keys.into_iter()
        .filter_map(|key| env::var_os(key).map(|value| (key, value)))
}
