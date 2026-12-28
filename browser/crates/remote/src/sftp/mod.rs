//! One SFTP v3 subsystem per tab. All paths here are remote POSIX paths.
mod listing;
mod transfer;

use crate::{Result, openssh, wire};
use listing::Listing;
use russh_sftp::{
    client::{Config, RawSftpSession, error::Error},
    protocol::{FileAttributes, StatusCode},
};
use serde::Deserialize;
use serde_json::json;
use std::process::Stdio;
use tokio::{process::Command, sync::mpsc};

const INVALID: &str = "The SFTP request is invalid.";
const PATH_ERROR: &str = "Choose a valid UTF-8 path or name without control characters.";
const FAILED: &str = "The server refused the operation. Check permissions and name conflicts.";
const LOST: &str = "The SFTP connection ended. Reconnect to continue.";
const UNSAFE_SIZE: &str = "The file is too large or its size changed. Refresh and try again.";
const MAX_SIZE: u64 = (1 << 53) - 1;

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
enum Request {
    List { path: String },
    ListMore { cursor: String },
    Mkdir { name: String },
    Rename { name: String, to: String },
    Delete { name: String, directory: bool },
    Download { name: String, size: u64 },
    Upload { name: String, size: u64 },
    Chunk { data: String },
    Next,
    Cancel,
}

struct Files {
    session: RawSftpSession,
    requests: mpsc::Receiver<Request>,
    directory: Option<String>,
    listing: Option<Listing>,
    sequence: u64,
}

fn is_visible(value: &str) -> bool {
    !value
        .chars()
        .any(|c| c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
}

fn valid_name(name: &str) -> bool {
    (1..=255).contains(&name.len())
        && !matches!(name, "." | "..")
        && !name.contains('/')
        && is_visible(name)
}

fn failure(error: Error) -> &'static str {
    match error {
        Error::Status(status) => match status.status_code {
            StatusCode::NoSuchFile => "The remote file or folder no longer exists.",
            StatusCode::PermissionDenied => "The server denied access.",
            StatusCode::OpUnsupported => "The server does not support this operation.",
            _ => FAILED,
        },
        _ => LOST,
    }
}

pub async fn run(target: openssh::Target) -> Result<()> {
    let mut command = Command::new(openssh::executable()?);
    command
        .env_clear()
        .envs(openssh::environment())
        .args(target.arguments(openssh::Channel::Files)?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    let mut child = command.spawn().map_err(|_| openssh::FAILED)?;
    let stream = tokio::io::join(
        child.stdout.take().ok_or(LOST)?,
        child.stdin.take().ok_or(LOST)?,
    );
    let mut files = Files {
        session: RawSftpSession::new_with_config(
            stream,
            Config {
                request_timeout_secs: 25,
                ..Config::default()
            },
        ),
        requests: wire::messages(),
        directory: None,
        listing: None,
        sequence: 0,
    };
    let result = tokio::select! {
        status = child.wait() => match status {
            Ok(status) if status.code() == Some(255) && files.directory.is_none() => Err(openssh::FAILED),
            _ => Err(LOST),
        },
        result = files.serve() => result,
    };
    let _ = child.kill().await;
    result
}

impl Files {
    async fn serve(&mut self) -> Result<()> {
        if self
            .session
            .init()
            .await
            .map_err(|_| openssh::FAILED)?
            .version
            != 3
        {
            return Err("The server must support SFTP version 3.");
        }
        wire::send(json!({"type": "ready"}))?;
        while let Some(request) = self.requests.recv().await {
            match self.apply(request).await {
                Ok(()) => {}
                Err(LOST) => return Err(LOST),
                Err(message) => wire::send(json!({"type": "error", "message": message}))?,
            }
        }
        Ok(())
    }

    fn child(&self, name: &str) -> Result<String> {
        let parent = self
            .directory
            .as_ref()
            .ok_or(INVALID)?
            .trim_end_matches('/');
        if !valid_name(name) || parent.len() + name.len() + 1 > 4096 {
            return Err(PATH_ERROR);
        }
        Ok(format!("{parent}/{name}"))
    }

    async fn destination(&self, name: &str) -> Result<String> {
        let path = self.child(name)?;
        match self.session.lstat(&path).await {
            Err(Error::Status(status)) if status.status_code == StatusCode::NoSuchFile => Ok(path),
            Err(error) => Err(failure(error)),
            Ok(_) => Err("This name is already in use. Choose another name."),
        }
    }

    async fn apply(&mut self, request: Request) -> Result<()> {
        match request {
            Request::List { path } => return self.list(path).await,
            Request::ListMore { cursor } => {
                if cursor != self.sequence.to_string() {
                    return Err(INVALID);
                }
                let path = self.directory.clone().ok_or(INVALID)?;
                let listing = self.listing.take().ok_or(INVALID)?;
                return self.read_page(path, listing).await;
            }
            Request::Mkdir { name } => {
                self.session
                    .mkdir(self.child(&name)?, FileAttributes::empty())
                    .await
                    .map_err(failure)?;
            }
            Request::Rename { name, to } => {
                self.session
                    .rename(self.child(&name)?, self.destination(&to).await?)
                    .await
                    .map_err(failure)?;
            }
            Request::Delete { name, directory } => {
                let path = self.child(&name)?;
                if directory {
                    self.session.rmdir(path).await
                } else {
                    self.session.remove(path).await
                }
                .map_err(failure)?;
            }
            Request::Download { name, size } => self.download(self.child(&name)?, size).await?,
            Request::Upload { name, size } => {
                self.upload(self.destination(&name).await?, size).await?
            }
            _ => return Err(INVALID),
        }
        wire::send(json!({"type": "done"}))
    }

    async fn list(&mut self, path: String) -> Result<()> {
        if let Some(listing) = self.listing.take() {
            self.session.close(listing.handle).await.map_err(failure)?;
        }
        if path.len() > 4096 || (path != "." && !path.starts_with('/')) || !is_visible(&path) {
            return Err(PATH_ERROR);
        }
        let real = self.session.realpath(path).await.map_err(failure)?;
        let path = real
            .files
            .into_iter()
            .next()
            .ok_or(PATH_ERROR)?
            .filename
            .into_string()
            .map_err(|_| PATH_ERROR)?;
        if !path.starts_with('/') || path.len() > 4096 || !is_visible(&path) {
            return Err(PATH_ERROR);
        }

        let handle = self.session.opendir(&path).await.map_err(failure)?.handle;
        self.read_page(path, Listing::new(handle)).await
    }

    async fn read_page(&mut self, path: String, mut listing: Listing) -> Result<()> {
        let page = match listing.read(&self.session).await {
            Ok(page) => page,
            Err(error) => {
                let _ = self.session.close(listing.handle).await;
                return Err(error);
            }
        };
        let number = listing.page;
        let next = if listing.has_more() {
            self.sequence += 1;
            self.listing = Some(listing);
            Some(self.sequence.to_string())
        } else {
            self.session.close(listing.handle).await.map_err(failure)?;
            None
        };
        wire::send(json!({
            "type": "entries", "path": path, "items": page.items,
            "page": number, "next": next, "skipped": page.skipped
        }))?;
        self.directory = Some(path);
        Ok(())
    }
}
