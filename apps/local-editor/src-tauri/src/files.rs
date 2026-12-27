use serde::Serialize;
use std::{
    fs::{self, File, Metadata},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::{NamedTempFile, TempDir};
use uuid::Uuid;

const MAX_BYTES: u64 = 16 * 1024 * 1024;
const PREVIOUS_FILE: &str = "previous.markdown";
const STAGED_FILE: &str = if cfg!(windows) {
    "draft.markdown"
} else {
    PREVIOUS_FILE
};

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum FileError {
    FileUnavailable,
    InvalidEncoding,
    TooLarge,
    UnsupportedExtension,
    SafeSaveUnavailable,
    DestinationExists,
    ProofUnverified,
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
    Saved {
        file: LocalFile,
    },
    Conflict {
        external_source: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        recovery_name: Option<String>,
    },
}

struct ActiveManuscript {
    handle: String,
    path: PathBuf,
    fingerprint: blake3::Hash,
    recovered: Option<PathBuf>,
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

    fn conflict(&self) -> FileResult<Option<SaveManuscript>> {
        if let Some(path) = &self.recovered {
            return Ok(Some(recovery_conflict(path)));
        }
        revision_conflict(&self.path, &self.fingerprint)
    }

    fn keep_displaced(&mut self, path: PathBuf) -> SaveManuscript {
        let conflict = recovery_conflict(&path);
        self.recovered = Some(path);
        conflict
    }

    fn install(
        &mut self,
        staged: TempDir,
        fingerprint: blake3::Hash,
    ) -> FileResult<SaveManuscript> {
        // The staging directory can contain another writer's only copy once replacement starts.
        let directory = staged.keep();
        let replacement = directory.join(STAGED_FILE);
        let displaced = directory.join(PREVIOUS_FILE);
        if let Err(error) = replace_file(&self.path, &replacement, &displaced) {
            // A filesystem may report failure after moving the original into recovery.
            let may_have_displaced_file = if replacement == displaced {
                !read_bytes(&replacement).is_ok_and(|bytes| blake3::hash(&bytes) == fingerprint)
            } else {
                !matches!(fs::symlink_metadata(&displaced), Err(error) if error.kind() == io::ErrorKind::NotFound)
            };
            if may_have_displaced_file {
                return Ok(self.keep_displaced(displaced));
            }
            let _ = fs::remove_file(replacement);
            let _ = fs::remove_dir(directory);
            return match error.kind() {
                io::ErrorKind::NotFound => Ok(revision_conflict(&self.path, &self.fingerprint)?
                    .unwrap_or(SaveManuscript::Conflict {
                        external_source: None,
                        recovery_name: None,
                    })),
                io::ErrorKind::Unsupported | io::ErrorKind::InvalidInput => {
                    Err(FileError::SafeSaveUnavailable)
                }
                _ => Err(error.into()),
            };
        }

        if !remove_expected_displaced(&directory, &displaced, &self.fingerprint) {
            return Ok(self.keep_displaced(displaced));
        }
        self.fingerprint = fingerprint;
        Ok(SaveManuscript::Saved {
            file: self.selection(),
        })
    }
}

#[derive(Default)]
pub(crate) struct ManuscriptFiles(Mutex<Option<ActiveManuscript>>);

impl ManuscriptFiles {
    pub(crate) fn release(&self, handle: &str) -> FileResult<()> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        if !active.as_ref().is_some_and(|file| file.handle == handle) {
            return Err(FileError::FileUnavailable);
        }
        *active = None;
        Ok(())
    }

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
            recovered: None,
        };
        let file = manuscript.selection();
        *active = Some(manuscript);
        Ok(OpenedManuscript { file, source })
    }

    pub(crate) fn check(&self, handle: &str) -> FileResult<Option<SaveManuscript>> {
        let active = self.0.lock().map_err(|_| FileError::Io)?;
        active
            .as_ref()
            .filter(|file| file.handle == handle)
            .ok_or(FileError::FileUnavailable)?
            .conflict()
    }

    pub(crate) fn save(&self, handle: &str, source: &str) -> FileResult<SaveManuscript> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        let manuscript = active
            .as_mut()
            .filter(|file| file.handle == handle)
            .ok_or(FileError::FileUnavailable)?;
        if let Some(conflict) = manuscript.conflict()? {
            return Ok(conflict);
        }

        let fingerprint = blake3::hash(source.as_bytes());
        if fingerprint != manuscript.fingerprint {
            let staged = stage_replacement(&manuscript.path, source)?;

            // Finish staging before checking again so a large write never delays the final check.
            if let Some(conflict) = revision_conflict(&manuscript.path, &manuscript.fingerprint)? {
                return Ok(conflict);
            }
            return manuscript.install(staged, fingerprint);
        }
        Ok(SaveManuscript::Saved {
            file: manuscript.selection(),
        })
    }

    pub(crate) fn save_as(&self, path: PathBuf, source: &str) -> FileResult<LocalFile> {
        let mut active = self.0.lock().map_err(|_| FileError::Io)?;
        let path = create_copy(path, source, active.as_ref())?;
        let manuscript = ActiveManuscript {
            handle: Uuid::new_v4().to_string(),
            path,
            fingerprint: blake3::hash(source.as_bytes()),
            recovered: None,
        };
        let file = manuscript.selection();
        *active = Some(manuscript);
        Ok(file)
    }

    // A proof must not acquire or replace the editing grant, even on a read-back failure.
    pub(crate) fn write_proof(&self, path: PathBuf, source: &str) -> FileResult<String> {
        let active = self.0.lock().map_err(|_| FileError::Io)?;
        let path = create_copy(path, source, active.as_ref())?;
        if !read_bytes(&path).is_ok_and(|bytes| bytes == source.as_bytes()) {
            return Err(FileError::ProofUnverified);
        }
        Ok(path
            .file_name()
            .expect("a selected copy has a file name")
            .to_string_lossy()
            .into_owned())
    }
}

fn create_copy(
    mut path: PathBuf,
    source: &str,
    active: Option<&ActiveManuscript>,
) -> FileResult<PathBuf> {
    if path.extension().is_none() {
        path.set_extension("md");
    }
    let path = selected_path(&path)?;
    // Even a missing original is still the editor's save target.
    if let Some(file) = active {
        if path == file.path
            || (cfg!(windows)
                && path.to_string_lossy().to_lowercase()
                    == file.path.to_string_lossy().to_lowercase())
        {
            return Err(FileError::DestinationExists);
        }
    }
    stage(&path, source)?
        .persist_noclobber(&path)
        .map_err(|error| FileError::from(error.error))?;
    Ok(path)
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
    read_open_file(&File::open(path)?)
}

fn read_open_file(file: &File) -> FileResult<Vec<u8>> {
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(FileError::FileUnavailable);
    }
    let size = metadata.len();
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
            recovery_name: None,
        })),
        Err(FileError::FileUnavailable | FileError::TooLarge) => {
            Ok(Some(SaveManuscript::Conflict {
                external_source: None,
                recovery_name: None,
            }))
        }
        Err(error) => Err(error),
    }
}

fn recovery_conflict(path: &Path) -> SaveManuscript {
    let directory = path.parent().and_then(Path::file_name).unwrap_or_default();
    SaveManuscript::Conflict {
        external_source: read_bytes(path)
            .ok()
            .and_then(|bytes| String::from_utf8(bytes).ok()),
        recovery_name: Some(
            Path::new(directory)
                .join(PREVIOUS_FILE)
                .to_string_lossy()
                .into_owned(),
        ),
    }
}

fn write_source(file: &mut File, source: &str) -> FileResult<()> {
    if source.len() as u64 > MAX_BYTES {
        return Err(FileError::TooLarge);
    }
    file.write_all(source.as_bytes())?;
    file.sync_all()?;
    Ok(())
}

fn stage(path: &Path, source: &str) -> FileResult<NamedTempFile> {
    let parent = path.parent().ok_or(FileError::FileUnavailable)?;
    let mut staged = NamedTempFile::new_in(parent)?;
    write_source(staged.as_file_mut(), source)?;
    Ok(staged)
}

fn stage_replacement(path: &Path, source: &str) -> FileResult<TempDir> {
    let parent = path.parent().ok_or(FileError::FileUnavailable)?;
    let mut builder = tempfile::Builder::new();
    builder.prefix("rezics-recovery-");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        builder.permissions(fs::Permissions::from_mode(0o700));
    }
    let staged = builder.tempdir_in(parent)?;
    let mut file = File::create_new(staged.path().join(STAGED_FILE))?;
    #[cfg(not(windows))]
    file.set_permissions(file_metadata(path)?.permissions())?;
    write_source(&mut file, source)?;
    Ok(staged)
}

fn open_displaced(path: &Path) -> FileResult<File> {
    file_metadata(path)?;
    let mut options = fs::OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_DELETE, FILE_SHARE_READ};
        // Hold a no-write share until a verified backup has been removed.
        options.share_mode(FILE_SHARE_READ | FILE_SHARE_DELETE);
    }
    Ok(options.open(path)?)
}

fn remove_expected_displaced(directory: &Path, path: &Path, expected: &blake3::Hash) -> bool {
    let Ok(file) = open_displaced(path) else {
        return false;
    };
    let removed = read_open_file(&file).is_ok_and(|bytes| blake3::hash(&bytes) == *expected)
        && fs::remove_file(path).is_ok();
    drop(file);
    if removed {
        let _ = fs::remove_dir(directory);
    }
    removed
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
fn replace_file(path: &Path, replacement: &Path, _displaced: &Path) -> io::Result<()> {
    use rustix::fs::{CWD, RenameFlags, renameat_with};
    renameat_with(CWD, replacement, CWD, path, RenameFlags::EXCHANGE).map_err(io::Error::from)
}

#[cfg(windows)]
fn replace_file(path: &Path, replacement: &Path, displaced: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use std::ptr::null_mut;
    use windows_sys::Win32::Storage::FileSystem::ReplaceFileW;

    fn wide(path: &Path) -> Vec<u16> {
        path.as_os_str().encode_wide().chain([0]).collect()
    }

    let path = wide(path);
    let replacement = wide(replacement);
    let displaced = wide(displaced);
    // All paths are NUL-terminated and live through the call. The optional pointers are unused.
    let result = unsafe {
        ReplaceFileW(
            path.as_ptr(),
            replacement.as_ptr(),
            displaced.as_ptr(),
            0,
            null_mut(),
            null_mut(),
        )
    };
    if result == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
fn replace_file(_path: &Path, _replacement: &Path, _displaced: &Path) -> io::Result<()> {
    Err(io::ErrorKind::Unsupported.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn proof_reopens_in_another_visit_without_retargeting_the_original() {
        let directory = tempfile::tempdir().unwrap();
        let original = directory.path().join("稿.md");
        let copy = directory.path().join("校樣.markdown");
        let section = "## 渡口 / Ferry\r\n潮水退了。🛶\nThe tide has gone out.\r";
        let proof = section.repeat(1400);
        let draft = format!("{proof}## Private\nEnd.");
        fs::write(&original, &draft).unwrap();
        let editor = ManuscriptFiles::default();
        let opened = editor.open(original.clone()).unwrap();
        assert_eq!(
            editor.write_proof(copy.clone(), &proof).unwrap(),
            "校樣.markdown"
        );
        assert_eq!(
            editor.write_proof(copy.clone(), &draft).unwrap_err(),
            FileError::DestinationExists
        );
        assert_eq!(fs::read(&original).unwrap(), draft.as_bytes());
        assert_eq!(ManuscriptFiles::default().open(copy).unwrap().source, proof);
        fs::rename(&original, directory.path().join("moved.md")).unwrap();
        assert_eq!(
            editor.write_proof(original.clone(), &proof).unwrap_err(),
            FileError::DestinationExists
        );
        assert!(!original.exists());
        assert!(matches!(
            editor.save(&opened.file.handle, &draft).unwrap(),
            SaveManuscript::Conflict {
                external_source: None,
                ..
            }
        ));
    }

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
            SaveManuscript::Conflict { external_source: Some(ref value), recovery_name: None } if value == external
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
            assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
        }
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    #[test]
    fn a_replacement_after_the_final_check_is_kept_and_remains_the_conflict_on_retry() {
        let directory = tempfile::tempdir().unwrap();
        let original = directory.path().join("chapter.md");
        let rival = directory.path().join("colleague.md");
        let mine = "# My draft\n[[opaque]]\r\n";
        let external = "# Colleague draft\r\n";
        fs::write(&original, "Baseline\r\n").unwrap();
        let editor = ManuscriptFiles::default();
        let opened = editor.open(original.clone()).unwrap();
        let recovery_name = {
            let mut active = editor.0.lock().unwrap();
            let manuscript = active.as_mut().unwrap();
            let staged = stage_replacement(&manuscript.path, mine).unwrap();
            assert!(
                revision_conflict(&manuscript.path, &manuscript.fingerprint)
                    .unwrap()
                    .is_none()
            );

            fs::write(&rival, external).unwrap();
            fs::rename(&rival, &original).unwrap();
            let result = manuscript
                .install(staged, blake3::hash(mine.as_bytes()))
                .unwrap();
            let SaveManuscript::Conflict {
                external_source: Some(source),
                recovery_name: Some(name),
            } = result
            else {
                panic!("replacement must report the preserved competing file");
            };
            assert_eq!(source, external);
            name
        };
        let retained = directory.path().join(&recovery_name);
        assert_eq!(fs::read(&retained).unwrap(), external.as_bytes());
        assert_eq!(fs::read(&original).unwrap(), mine.as_bytes());

        fs::write(&original, "Another writer\n").unwrap();
        let retry = editor.save(&opened.file.handle, mine).unwrap();
        assert!(
            matches!(retry, SaveManuscript::Conflict { recovery_name: Some(name), .. } if name == recovery_name)
        );
        editor.release(&opened.file.handle).unwrap();
        assert_eq!(
            editor.save(&opened.file.handle, mine).unwrap_err(),
            FileError::FileUnavailable
        );
        assert_eq!(fs::read(&retained).unwrap(), external.as_bytes());
        assert_eq!(fs::read(&original).unwrap(), b"Another writer\n");
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    #[test]
    fn a_competing_file_with_invalid_utf8_is_kept_byte_for_byte() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("chapter.md");
        fs::write(&path, "Baseline").unwrap();
        let editor = ManuscriptFiles::default();
        editor.open(path.clone()).unwrap();
        let mut active = editor.0.lock().unwrap();
        let manuscript = active.as_mut().unwrap();
        let staged = stage_replacement(&manuscript.path, "Writer draft").unwrap();

        let opaque = b"\xff\xfe\r\n";
        fs::write(&path, opaque).unwrap();
        let result = manuscript
            .install(staged, blake3::hash(b"Writer draft"))
            .unwrap();
        let SaveManuscript::Conflict {
            external_source: None,
            recovery_name: Some(name),
        } = result
        else {
            panic!("unreadable competing bytes must still be recoverable");
        };
        assert_eq!(fs::read(directory.path().join(name)).unwrap(), opaque);
    }
}
