use super::{MAX_SIZE, failure, valid_name};
use crate::Result;
use russh_sftp::{
    client::{RawSftpSession, error::Error},
    protocol::{File, FileType, SftpHandle, StatusCode},
};
use serde::Serialize;
use std::vec::IntoIter;

const MAX_ENTRIES: usize = 1000;

#[derive(Serialize)]
pub(super) struct Entry {
    name: String,
    kind: &'static str,
    size: Option<u64>,
    modified: Option<u32>,
}

#[derive(Default)]
pub(super) struct Page {
    pub items: Vec<Entry>,
    pub skipped: bool,
    examined: usize,
}

impl Page {
    fn consume(&mut self, files: &mut IntoIter<File>) {
        while self.items.len() < MAX_ENTRIES && self.examined < MAX_ENTRIES * 2 {
            let Some(file) = files.next() else { break };
            self.examined += 1;
            if file.filename == "." || file.filename == ".." {
                continue;
            }
            let name = match file.filename.into_string() {
                Ok(name) if valid_name(&name) => name,
                _ => {
                    self.skipped = true;
                    continue;
                }
            };
            let kind = match file.attrs.file_type() {
                FileType::Dir => "folder",
                FileType::File => "file",
                FileType::Symlink => "link",
                FileType::Other => "other",
            };
            self.items.push(Entry {
                name,
                kind,
                size: file.attrs.size.filter(|&size| size <= MAX_SIZE),
                modified: file.attrs.mtime,
            });
        }
    }
}

// READDIR advances by a server-chosen batch. Retain its unread tail with the
// live handle even when the last visible name landed inside that batch.
pub(super) struct Listing {
    pub handle: SftpHandle,
    pub page: u64,
    unread: IntoIter<File>,
}

impl Listing {
    pub fn new(handle: SftpHandle) -> Self {
        Self {
            handle,
            page: 0,
            unread: Vec::new().into_iter(),
        }
    }

    pub fn has_more(&self) -> bool {
        self.unread.len() > 0
    }

    pub async fn read(&mut self, session: &RawSftpSession) -> Result<Page> {
        self.page += 1;
        let mut page = Page::default();
        loop {
            page.consume(&mut self.unread);
            if self.has_more() {
                break;
            }
            // A full page ending exactly on a batch boundary needs one lookahead
            // to distinguish end of directory from a resumable read.
            self.unread = match session.readdir(&self.handle).await {
                Ok(batch) if batch.files.is_empty() => break,
                Ok(batch) => batch.files.into_iter(),
                Err(Error::Status(status)) if status.status_code == StatusCode::Eof => break,
                Err(error) => return Err(failure(error)),
            };
        }
        Ok(page)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resumes_inside_a_server_batch_without_repeating_or_losing_a_name() {
        let mut page = Page::default();
        page.consume(
            &mut (1..MAX_ENTRIES)
                .map(|i| File::dummy(i.to_string()))
                .collect::<Vec<_>>()
                .into_iter(),
        );
        let mut batch =
            vec![File::dummy("."), File::dummy("last"), File::dummy("next")].into_iter();
        page.consume(&mut batch);
        assert_eq!(page.items.len(), MAX_ENTRIES);
        assert_eq!(page.items.last().unwrap().name, "last");
        let mut later = Page::default();
        later.consume(&mut batch);
        assert_eq!(later.items.len(), 1);
        assert_eq!(later.items[0].name, "next");
    }

    #[test]
    fn skipped_names_can_fill_an_empty_page_before_a_valid_file() {
        let mut files = vec![File::dummy("bad/name"); MAX_ENTRIES * 2];
        files.push(File::dummy("valid"));
        let mut batch = files.into_iter();
        let mut page = Page::default();
        page.consume(&mut batch);
        assert!(page.skipped && page.items.is_empty());
        let mut later = Page::default();
        later.consume(&mut batch);
        assert!(!later.skipped);
        assert_eq!(later.items[0].name, "valid");
    }
}
