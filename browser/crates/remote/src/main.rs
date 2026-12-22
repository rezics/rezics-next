mod openssh;
mod sftp;
mod terminal;
mod wire;

use serde_json::json;

type Result<T> = std::result::Result<T, &'static str>;
const ORIGIN: &str = "chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/";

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
    let target = wire::read::<openssh::Target>()?;
    target.validate()?;
    match target.mode {
        openssh::Mode::Ssh => terminal::run(target).await,
        openssh::Mode::Sftp => sftp::run(target).await,
    }
}
