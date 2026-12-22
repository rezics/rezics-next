//! Chromium native messaging. Each tab owns one process and one connection.
use crate::Result;
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::{Serialize, de::DeserializeOwned};
use std::io::{self, Read, Write};
use tokio::sync::mpsc;

pub const BLOCK: usize = 32 * 1024;
const MAX_REQUEST: usize = 64 * 1024;
const MAX_RESPONSE: usize = 768 * 1024;
const INVALID: &str = "Invalid remote request.";
const CLOSED: &str = "The tab closed the connection.";

pub fn read<T: DeserializeOwned>() -> Result<T> {
    let mut input = io::stdin().lock();
    let mut header = [0; 4];
    input.read_exact(&mut header).map_err(|_| CLOSED)?;
    let len = u32::from_ne_bytes(header) as usize;
    if !(1..=MAX_REQUEST).contains(&len) {
        return Err(INVALID);
    }
    let mut body = vec![0; len];
    input.read_exact(&mut body).map_err(|_| CLOSED)?;
    serde_json::from_slice(&body).map_err(|_| INVALID)
}

// A detached reader allows the host to exit on remote EOF even with stdin open.
pub fn messages<T: DeserializeOwned + Send + 'static>() -> mpsc::Receiver<T> {
    let (tx, rx) = mpsc::channel(8);
    std::thread::spawn(move || {
        while let Ok(message) = read() {
            if tx.blocking_send(message).is_err() {
                break;
            }
        }
    });
    rx
}

pub fn send(message: impl Serialize) -> Result<()> {
    let body = serde_json::to_vec(&message).map_err(|_| INVALID)?;
    if body.len() > MAX_RESPONSE {
        return Err("Response exceeds the remote tab limit.");
    }
    let mut output = io::stdout().lock();
    output
        .write_all(&(body.len() as u32).to_ne_bytes())
        .and_then(|_| output.write_all(&body))
        .and_then(|_| output.flush())
        .map_err(|_| CLOSED)
}

pub fn encode(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

pub fn decode(data: String) -> Result<Vec<u8>> {
    STANDARD
        .decode(data)
        .ok()
        .filter(|b| (1..=BLOCK).contains(&b.len()))
        .ok_or(INVALID)
}
