mod desktop;
mod openssh;
mod sftp;
mod terminal;
#[cfg(windows)]
mod windows;
mod wire;

use serde::Deserialize;
use serde_json::json;
use std::net::IpAddr;

type Result<T> = std::result::Result<T, &'static str>;
const ORIGIN: &str = "chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/";

// The catalog can only select these compiled adapters. Each owns its input schema.
#[derive(Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase")]
enum Open {
    Ssh(openssh::Target),
    Sftp(openssh::Target),
    Rdp(desktop::Target),
    Vnc(desktop::Target),
}

fn validate_address(host: &str, port: u16) -> Result<()> {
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
    if port == 0 || !valid_host {
        return Err("Enter a hostname or IP address and a port from 1 to 65535.");
    }
    Ok(())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    // The only output on the browser pipes is framed protocol traffic.
    std::panic::set_hook(Box::new(|_| {}));
    if std::env::args_os().nth(1).as_deref() != Some(ORIGIN.as_ref()) {
        return;
    }
    if let Err(message) = serve().await {
        let _ = wire::send(json!({"type": "fatal", "message": message}));
    }
}

async fn serve() -> Result<()> {
    match wire::read::<Open>()? {
        Open::Ssh(target) => terminal::run(target).await,
        Open::Sftp(target) => sftp::run(target).await,
        Open::Rdp(target) => desktop::launch(desktop::Protocol::Rdp, target),
        Open::Vnc(target) => desktop::launch(desktop::Protocol::Vnc, target),
    }
}
