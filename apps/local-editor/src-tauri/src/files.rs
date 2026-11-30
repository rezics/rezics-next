use serde::Serialize;
use std::{
    fs::{self, File, Metadata},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::NamedTempFile;
use uuid::Uuid;

const MAX_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum FileError {
    FileUnavailable,
    InvalidEncoding,
    TooLarge,
    UnsupportedExtension,
    DestinationExists,
    Io,
}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::NotFound => Self::FileUnavailable,
            io::ErrorKind::AlreadyExists => Self::DestinationExists,
            _ => Self::Io,
        }
    }
}

pub(crate) type FileResult<T> = Result<T, FileError>;

#[derive(Debug, Serialize)]
pub(crate) struct LocalFile {
    handle: String,
    name: String,
}

#[derive(Serialize)]
pub(crate) struct OpenedManuscript {
    #[serde(flatten)]
    file: LocalFile,
    source: String,
}

#[derive(Debug, Serialize)]
#[serde(
    tag = "status",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub(crate) enum SaveManuscript {
    Saved { file: LocalFile },
    Conflict { external_source: Option<String> },
}

struct ActiveManuscript {
    handle: String,
    path: PathBuf,
    fingerprint: blake3::Hash,
}

impl ActiveManuscript {
    fn selection(&self) -> LocalFile {
        LocalFile {
            handle: self.handle.clone(),
            name: self
                .path
                .file_name()
                .expect("a selected manuscript has a file name")
                .to_string_lossy()
                .into_owned(),
        }
    }
}

#[derive(Default)]
pub(crate) struct ManuscriptFiles(Mutex<Option<ActiveManuscript>>);

impl ManuscriptFiles {
    pub(crate) fn open(&self, path: PathBuf) -> FileResult<OpenedManuscript> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        let path = selected_path(&path)?;
        let bytes = read_bytes(&path)?;
        let fingerprint = blake3::hash(&bytes);
        let source = String::from_utf8(bytes).map_err(|_| FileError::InvalidEncoding)?;
        let manuscript = ActiveManuscript {
            handle: Uuid::new_v4().to_string(),
            path,
            fingerprint,
        };
        let file = manuscript.selection();
        *active = Some(manuscript);
        Ok(OpenedManuscript { file, source })
    }

    pub(crate) fn save(&self, handle: &str, source: &str) -> FileResult<SaveManuscript> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        let manuscript = active
            .as_mut()
            .filter(|file| file.handle == handle)
            .ok_or(FileError::FileUnavailable)?;
        if let Some(conflict) = revision_conflict(&manuscript.path, &manuscript.fingerprint)? {
            return Ok(conflict);
        }

        let fingerprint = blake3::hash(source.as_bytes());
        if fingerprint != manuscript.fingerprint {
            let mut staged = stage(&manuscript.path, source)?;
            staged
                .as_file_mut()
                .set_permissions(file_metadata(&manuscript.path)?.permissions())?;

            // Finish staging before checking again so a large write never delays the final check.
            if let Some(conflict) = revision_conflict(&manuscript.path, &manuscript.fingerprint)? {
                return Ok(conflict);
            }
            staged
                .persist(&manuscript.path)
                .map_err(|error| FileError::from(error.error))?;
            manuscript.fingerprint = fingerprint;
        }
        Ok(SaveManuscript::Saved {
            file: manuscript.selection(),
        })
    }

    pub(crate) fn save_as(&self, mut path: PathBuf, source: &str) -> FileResult<LocalFile> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        if path.extension().is_none() {
            path.set_extension("md");
        }
        let path = selected_path(&path)?;
        // A Save As copy cannot replace the conflicted original or any existing file.
        stage(&path, source)?
            .persist_noclobber(&path)
            .map_err(|error| FileError::from(error.error))?;
        let manuscript = ActiveManuscript {
            handle: Uuid::new_v4().to_string(),
            path,
            fingerprint: blake3::hash(source.as_bytes()),
        };
        let file = manuscript.selection();
        *active = Some(manuscript);
        Ok(file)
    }
}

fn selected_path(path: &Path) -> FileResult<PathBuf> {
    let extension = path.extension().and_then(|part| part.to_str());
    if !extension.is_some_and(|value| {
        value.eq_ignore_ascii_case("md") || value.eq_ignore_ascii_case("markdown")
    }) {
        return Err(FileError::UnsupportedExtension);
    }
    let name = path.file_name().ok_or(FileError::FileUnavailable)?;
    let parent = fs::canonicalize(path.parent().ok_or(FileError::FileUnavailable)?)?;
    Ok(parent.join(name))
}

fn file_metadata(path: &Path) -> FileResult<Metadata> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() {
        return Err(FileError::FileUnavailable);
    }
    Ok(metadata)
}

fn read_bytes(path: &Path) -> FileResult<Vec<u8>> {
    file_metadata(path)?;
    let file = File::open(path)?;
    let size = file.metadata()?.len();
    if size > MAX_BYTES {
        return Err(FileError::TooLarge);
    }
    let mut bytes = Vec::with_capacity(size as usize);
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(FileError::TooLarge);
    }
    Ok(bytes)
}

fn revision_conflict(path: &Path, expected: &blake3::Hash) -> FileResult<Option<SaveManuscript>> {
    match read_bytes(path) {
        Ok(bytes) if blake3::hash(&bytes) == *expected => Ok(None),
        Ok(bytes) => Ok(Some(SaveManuscript::Conflict {
            external_source: String::from_utf8(bytes).ok(),
        })),
        Err(FileError::FileUnavailable | FileError::TooLarge) => {
            Ok(Some(SaveManuscript::Conflict {
                external_source: None,
            }))
        }
        Err(error) => Err(error),
    }
}

fn stage(path: &Path, source: &str) -> FileResult<NamedTempFile> {
    if source.len() as u64 > MAX_BYTES {
        return Err(FileError::TooLarge);
    }
    let parent = path.parent().ok_or(FileError::FileUnavailable)?;
    let mut staged = NamedTempFile::new_in(parent)?;
    staged.write_all(source.as_bytes())?;
    staged.as_file().sync_all()?;
    Ok(staged)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn external_write_survives_and_a_new_session_reopens_the_exact_saved_copy() {
        let directory = tempfile::tempdir().unwrap();
        let original = directory.path().join("chapter.md");
        let saved = directory.path().join("chapter-copy.markdown");
        let initial = "\u{feff}# 作品\r\n\r\nقصة  \n[[opaque]]\r";
        let external = "# Colleague revision\r\n";
        let mine = format!("{initial}My edit\r\n");
        fs::write(&original, initial).unwrap();

        let editor = ManuscriptFiles::default();
        let opened = editor.open(original.clone()).unwrap();
        assert_eq!(opened.source, initial);
        fs::write(&original, external).unwrap();

        let conflict = editor.save(&opened.file.handle, &mine).unwrap();
        assert!(matches!(
            conflict,
            SaveManuscript::Conflict { external_source: Some(ref value) } if value == external
        ));
        assert_eq!(
            editor.save_as(original.clone(), &mine).unwrap_err(),
            FileError::DestinationExists
        );
        assert_eq!(fs::read(&original).unwrap(), external.as_bytes());

        editor.save_as(saved.clone(), &mine).unwrap();
        assert_eq!(fs::read(&saved).unwrap(), mine.as_bytes());
        assert_eq!(ManuscriptFiles::default().open(saved).unwrap().source, mine);
        assert_eq!(
            editor.save(&opened.file.handle, &mine).unwrap_err(),
            FileError::FileUnavailable
        );
    }

    #[test]
    fn an_unchanged_revision_saves_in_place_with_the_same_handle() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("chapter.md");
        fs::write(&path, "Original\r\n").unwrap();
        let editor = ManuscriptFiles::default();
        let granted = editor.open(path.clone()).unwrap().file;

        for source in ["Edited\r\n", "Edited again\n"] {
            let SaveManuscript::Saved { file } = editor.save(&granted.handle, source).unwrap()
            else {
                panic!("the current revision should save");
            };
            assert_eq!(file.handle, granted.handle);
            assert_eq!(fs::read(&path).unwrap(), source.as_bytes());
        }
    }
}
