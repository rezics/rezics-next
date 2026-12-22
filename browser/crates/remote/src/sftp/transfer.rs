use super::{Files, INVALID, MAX_SIZE, Request, UNSAFE_SIZE, failure};
use crate::{Result, wire};
use russh_sftp::protocol::{FileAttributes, OpenFlags, SftpHandle};
use serde_json::json;

const CANCELED: &str = "Transfer canceled.";

impl Files {
    pub(super) async fn download(&mut self, path: String, size: u64) -> Result<()> {
        let attrs = self.session.lstat(&path).await.map_err(failure)?.attrs;
        if !attrs.is_regular() || attrs.size != Some(size) || size > MAX_SIZE {
            return Err(UNSAFE_SIZE);
        }
        let handle = self
            .session
            .open(path, OpenFlags::READ, FileAttributes::empty())
            .await
            .map_err(failure)?
            .handle;
        let result = self.read_chunks(&handle, size).await;
        let closed = self.session.close(handle).await;
        result?;
        closed.map_err(failure)?;
        Ok(())
    }

    async fn read_chunks(&mut self, handle: &SftpHandle, size: u64) -> Result<()> {
        let mut offset = 0;
        while offset < size {
            let len = (size - offset).min(wire::BLOCK as u64) as u32;
            let data = self
                .session
                .read(handle, offset, len)
                .await
                .map_err(failure)?
                .data;
            if data.is_empty() || data.len() > len as usize {
                return Err(UNSAFE_SIZE);
            }
            offset += data.len() as u64;
            wire::send(json!({"type": "chunk", "data": wire::encode(&data)}))?;
            match self.requests.recv().await {
                Some(Request::Next) => {}
                Some(Request::Cancel) | None => return Err(CANCELED),
                _ => return Err(INVALID),
            }
        }
        Ok(())
    }

    pub(super) async fn upload(&mut self, path: String, size: u64) -> Result<()> {
        if size > MAX_SIZE {
            return Err(UNSAFE_SIZE);
        }
        let mut random = [0_u8; 16];
        getrandom::fill(&mut random).map_err(|_| "Unable to stage the upload.")?;
        let staged = self.child(&format!(
            ".rezics-upload-{:032x}",
            u128::from_be_bytes(random)
        ))?;
        let flags = OpenFlags::CREATE | OpenFlags::WRITE | OpenFlags::EXCLUDE;
        let attrs = FileAttributes {
            permissions: Some(0o600),
            ..FileAttributes::empty()
        };
        let handle = self
            .session
            .open(&staged, flags, attrs)
            .await
            .map_err(failure)?
            .handle;
        // Report only files we created exclusively. The tab needs the exact
        // remote path if the connection dies before rename or cleanup.
        let written = match wire::send(json!({"type": "staged", "path": staged})) {
            Ok(()) => self.write_chunks(&handle, size).await,
            Err(error) => Err(error),
        };
        let closed = self.session.close(handle).await.map_err(failure);
        // SFTP v3 RENAME refuses existing destinations. Do not use posix-rename.
        let result = match written.and(closed) {
            Ok(_) => self
                .session
                .rename(&staged, path)
                .await
                .map(|_| ())
                .map_err(failure),
            Err(error) => Err(error),
        };
        if result.is_err() && self.session.remove(staged).await.is_ok() {
            wire::send(json!({"type": "cleaned"}))?;
        }
        result
    }

    async fn write_chunks(&mut self, handle: &SftpHandle, size: u64) -> Result<()> {
        let mut offset = 0;
        while offset < size {
            wire::send(json!({"type": "next"}))?;
            let data = match self.requests.recv().await {
                Some(Request::Chunk { data }) => wire::decode(data)?,
                Some(Request::Cancel) | None => return Err(CANCELED),
                _ => return Err(INVALID),
            };
            let next = offset + data.len() as u64;
            if next > size {
                return Err(UNSAFE_SIZE);
            }
            self.session
                .write(handle, offset, data)
                .await
                .map_err(failure)?;
            offset = next;
        }
        Ok(())
    }
}
