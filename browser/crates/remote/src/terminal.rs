use crate::{Result, openssh, wire};
use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use serde::Deserialize;
use serde_json::json;
use std::{
    io::{Read, Write},
    thread,
    time::Duration,
};
use tokio::sync::mpsc;

const PTY_ERROR: &str = "The system terminal is unavailable.";
const INPUT_ERROR: &str = "Terminal input stopped. Reconnect to open another session.";

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
enum Request {
    Resize { rows: u16, cols: u16 },
    Input { data: String },
    Rendered,
}

pub async fn run(target: openssh::Target) -> Result<()> {
    let mut command = CommandBuilder::new(openssh::executable()?);
    command.env_clear();
    for (key, value) in openssh::environment() {
        command.env(key, value);
    }
    command.env("TERM", "xterm-256color");
    command.args(target.arguments(openssh::Channel::Shell)?);

    let pair = native_pty_system()
        .openpty(PtySize::default())
        .map_err(|_| PTY_ERROR)?;
    let reader = pair.master.try_clone_reader().map_err(|_| PTY_ERROR)?;
    let writer = pair.master.take_writer().map_err(|_| PTY_ERROR)?;
    let mut child = pair
        .slave
        .spawn_command(command)
        .map_err(|_| openssh::FAILED)?;
    drop(pair.slave);

    let result = stream(&mut *child, &*pair.master, reader, writer).await;
    if !matches!(child.try_wait(), Ok(Some(_))) {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

async fn stream(
    child: &mut dyn Child,
    master: &dyn MasterPty,
    mut reader: Box<dyn Read + Send>,
    mut writer: Box<dyn Write + Send>,
) -> Result<()> {
    let mut input = wire::messages::<Request>();
    let (tx, mut output) = mpsc::channel(4);
    thread::spawn(move || {
        let mut buffer = [0; wire::BLOCK];
        while let Ok(size @ 1..) = reader.read(&mut buffer) {
            if tx.blocking_send(wire::encode(&buffer[..size])).is_err() {
                break;
            }
        }
    });
    let (keys, mut pending) = mpsc::channel::<Vec<u8>>(16);
    thread::spawn(move || {
        while let Some(data) = pending.blocking_recv() {
            if writer.write_all(&data).is_err() {
                break;
            }
        }
    });

    // Back-pressure extends all the way from xterm's write callback to the PTY.
    let mut outstanding = 0;
    let mut poll = tokio::time::interval(Duration::from_millis(250));
    loop {
        tokio::select! {
            request = input.recv() => match request {
                Some(Request::Input { data }) => {
                    keys.try_send(wire::decode(data)?).map_err(|_| INPUT_ERROR)?;
                }
                Some(Request::Resize { rows: rows @ 1..=1000, cols: cols @ 1..=1000 }) => {
                    master.resize(PtySize { rows, cols, ..PtySize::default() }).map_err(|_| PTY_ERROR)?;
                }
                Some(Request::Rendered) if outstanding > 0 => outstanding -= 1,
                _ => return Ok(()),
            },
            data = output.recv(), if outstanding < 4 => {
                let Some(data) = data else { break };
                wire::send(json!({"type": "output", "data": data}))?;
                outstanding += 1;
            }
            // Windows ConPTY can keep the read side open after OpenSSH exits.
            _ = poll.tick() => {
                if output.is_empty() && child.try_wait().map_err(|_| PTY_ERROR)?.is_some() {
                    break;
                }
                if keys.is_closed() {
                    return Err(INPUT_ERROR);
                }
            }
        }
    }
    if child.wait().map_err(|_| PTY_ERROR)?.exit_code() == 255 {
        return Err(openssh::FAILED);
    }
    wire::send(json!({"type": "closed"}))
}
