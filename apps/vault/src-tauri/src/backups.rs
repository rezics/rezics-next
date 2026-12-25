use crate::{Response, Shared, Storage, blocking};
use rusqlite::{OptionalExtension, TransactionBehavior, params};
use serde::de::{Deserializer, Error, IgnoredAny, SeqAccess, Visitor};
#[cfg(desktop)]
use std::path::PathBuf;
use std::{
    io::{self, BufReader, Seek, Write},
    sync::{Arc, Mutex},
};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
#[cfg(mobile)]
use tauri_plugin_vault_folders as mobile;

#[cfg(desktop)]
type ExportFile = std::fs::File;
#[cfg(mobile)]
type ExportFile = tempfile::NamedTempFile;

const SETTINGS: &str = "Could not save the backup settings.";
const WRITE: &str = "Could not save the encrypted backup.";

// Only a native picker can supply a path. Selecting a folder grants no scope to the
// WebView's file system plugin. A canceled or expired selection leaves the old plan intact.
#[derive(Default)]
pub struct Selection(Mutex<Option<(String, String)>>);

#[tauri::command]
pub async fn vault_pick_backup_folder(
    app: tauri::AppHandle,
    pending: State<'_, Selection>,
    id: String,
) -> Response<Option<String>> {
    #[cfg(mobile)]
    let picked = tauri::async_runtime::spawn_blocking(move || mobile::pick(&app))
        .await
        .map_err(|_| SETTINGS)??;
    #[cfg(desktop)]
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = app
            .dialog()
            .file()
            .set_title("Choose a backup folder")
            .blocking_pick_folder()
        else {
            return Ok(None);
        };
        let path = folder
            .into_path()
            .map_err(|_| SETTINGS)?
            .canonicalize()
            .map_err(|_| SETTINGS)?;
        let local = app
            .path()
            .app_local_data_dir()
            .map_err(|_| SETTINGS)?
            .canonicalize()
            .map_err(|_| SETTINGS)?;
        if !path.is_dir() || path.starts_with(local) {
            return Err(SETTINGS);
        }
        let path = path.into_os_string().into_string().map_err(|_| SETTINGS)?;
        Ok(Some((path.clone(), path)))
    })
    .await
    .map_err(|_| SETTINGS)??;
    let mut pending = pending.inner().0.lock().map_err(|_| SETTINGS)?;
    *pending = None;
    Ok(picked.map(|(token, name)| {
        *pending = Some((id, token));
        name
    }))
}

#[tauri::command]
pub async fn vault_backup_plan(
    state: State<'_, Shared<Storage>>,
    device: String,
) -> Response<Option<String>> {
    blocking(state, move |db| {
        db.0.query_row(
            "SELECT plan FROM backup_folder WHERE device = ?1",
            [device],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| SETTINGS)
    })
    .await
}

#[tauri::command]
pub async fn vault_set_backup_plan(
    _app: tauri::AppHandle,
    state: State<'_, Shared<Storage>>,
    pending: State<'_, Selection>,
    device: String,
    expected: Option<String>,
    plan: Option<String>,
    selection: Option<String>,
) -> Response<()> {
    if plan.is_none() && selection.is_some() {
        return Err(SETTINGS);
    }
    let path = match selection {
        Some(id) => {
            let (key, path) = pending
                .inner()
                .0
                .lock()
                .map_err(|_| SETTINGS)?
                .take()
                .ok_or(SETTINGS)?;
            if key != id {
                return Err(SETTINGS);
            }
            Some(path)
        }
        None => None,
    };
    blocking(state, move |db| {
        let tx =
            db.0.transaction_with_behavior(TransactionBehavior::Immediate)
                .map_err(|_| SETTINGS)?;
        let current: Option<(String, String)> = tx
            .query_row(
                "SELECT plan, path FROM backup_folder WHERE device = ?1",
                [&device],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .optional()
            .map_err(|_| SETTINGS)?;
        if expected.as_ref() != current.as_ref().map(|(plan, _)| plan) {
            return Err(SETTINGS);
        }
        #[cfg(target_os = "android")]
        let prior = current.as_ref().map(|(_, token)| token.clone());
        #[cfg(target_os = "android")]
        let selected = path.clone();
        if let Some(plan) = &plan {
            let folder = path
                .or_else(|| current.map(|(_, folder)| folder))
                .ok_or(SETTINGS)?;
            let stored = tx
                .execute(
                    "INSERT OR REPLACE INTO backup_folder (device, path, plan)
                 SELECT ?1, ?2, ?3 FROM vault_records
                 WHERE slot = 'manifest' AND json_extract(record, '$.disk.device') = ?1",
                    params![device, folder, plan],
                )
                .map_err(|_| SETTINGS)?;
            if stored != 1 {
                return Err(SETTINGS);
            }
        } else {
            tx.execute("DELETE FROM backup_folder WHERE device = ?1", [device])
                .map_err(|_| SETTINGS)?;
        }
        // Persist access only for an accepted selection. Never release the current grant
        // when the user reselects the same tree or when a settings update fails.
        #[cfg(target_os = "android")]
        if let Some(token) = selected.as_deref() {
            mobile::remember(&_app, token).map_err(|_| "backup-permission")?;
        }
        let committed = tx.commit().map_err(|_| SETTINGS);
        #[cfg(target_os = "android")]
        if let Some(token) = selected.as_deref() {
            if Some(token) != prior.as_deref() {
                if committed.is_err() {
                    mobile::release(&_app, token);
                } else if let Some(old) = prior {
                    mobile::release(&_app, &old);
                }
            }
        } else if plan.is_none() && committed.is_ok() {
            if let Some(old) = prior {
                mobile::release(&_app, &old);
            }
        }
        committed
    })
    .await
}

// An unfinished export is private to this webview. Closing its resource also
// deletes the temporary file if generating the next chunk failed.
struct Staged(Mutex<ExportFile>);
impl tauri::Resource for Staged {}

#[tauri::command]
pub async fn vault_begin_backup(view: tauri::Webview) -> Response<tauri::ResourceId> {
    let cache = view.path().app_cache_dir().map_err(|_| WRITE)?;
    let file = tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&cache)?;
        #[cfg(desktop)]
        {
            tempfile::tempfile_in(cache)
        }
        #[cfg(mobile)]
        {
            // The native provider bridge needs the path of a private cache file.
            tempfile::Builder::new()
                .prefix("vault-export-")
                .tempfile_in(cache)
        }
    })
    .await
    .map_err(|_| WRITE)?
    .map_err(|_| WRITE)?;
    Ok(view.resources_table().add(Staged(Mutex::new(file))))
}

#[tauri::command]
pub async fn vault_write_backup(
    view: tauri::Webview,
    rid: tauri::ResourceId,
    chunk: String,
) -> Response<()> {
    let file = view
        .resources_table()
        .get::<Staged>(rid)
        .map_err(|_| WRITE)?;
    tauri::async_runtime::spawn_blocking(move || {
        file.0
            .lock()
            .map_err(|_| WRITE)?
            .write_all(chunk.as_bytes())
            .map_err(|_| WRITE)
    })
    .await
    .map_err(|_| WRITE)?
}

// Check the envelope before publishing without retaining the records. The
// portable archive reader verifies its MAC and authenticates each ciphertext.
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Archive {
    format: String,
    #[serde(rename = "records", deserialize_with = "records")]
    _records: (),
    mac: String,
}

fn records<'de, D: Deserializer<'de>>(input: D) -> Result<(), D::Error> {
    struct Records;
    impl<'de> Visitor<'de> for Records {
        type Value = ();

        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("Vault archive records")
        }

        fn visit_seq<A: SeqAccess<'de>>(self, mut rows: A) -> Result<(), A::Error> {
            let first = rows.next_element::<(String, IgnoredAny)>()?;
            if !first.is_some_and(|(kind, _)| kind == "profile") {
                return Err(A::Error::custom("Missing backup profile."));
            }
            while rows.next_element::<IgnoredAny>()?.is_some() {}
            Ok(())
        }
    }
    input.deserialize_seq(Records)
}

#[tauri::command]
pub async fn vault_finish_backup(
    view: tauri::Webview,
    state: State<'_, Shared<Storage>>,
    rid: tauri::ResourceId,
    target: Option<(String, String, String)>,
) -> Response<()> {
    let staged = view
        .resources_table()
        .take::<Staged>(rid)
        .map_err(|_| WRITE)?;
    let mut file = Arc::try_unwrap(staged)
        .map_err(|_| WRITE)?
        .0
        .into_inner()
        .map_err(|_| WRITE)?;
    let destination = if let Some((device, expected, name)) = target {
        let stem = name
            .strip_prefix("rezics-vault-")
            .and_then(|s| s.strip_suffix(".json"))
            .ok_or(WRITE)?;
        if stem.is_empty() || !stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return Err(WRITE);
        }
        let folder: String = blocking(state, move |db| {
            db.0.query_row(
                "SELECT path FROM backup_folder WHERE device = ?1 AND plan = ?2",
                params![device, expected],
                |row| row.get(0),
            )
            .map_err(|_| SETTINGS)
        })
        .await?;
        Some((folder, name))
    } else {
        None
    };
    let app = view.app_handle().clone();
    // Never hold a database lock while waiting on a dialog, share or provider.
    tauri::async_runtime::spawn_blocking(move || {
        file.rewind().map_err(|_| WRITE)?;
        let data: Archive =
            serde_json::from_reader(BufReader::new(&mut file)).map_err(|_| WRITE)?;
        if data.format != "rezics-vault-v2" || data.mac.is_empty() {
            return Err(WRITE);
        }
        file.rewind().map_err(|_| WRITE)?;
        if let Some((folder, name)) = destination {
            #[cfg(mobile)]
            return mobile::write(&app, &folder, &name, file.path());
            #[cfg(desktop)]
            {
                let folder = PathBuf::from(folder);
                if folder.canonicalize().map_err(|_| WRITE)? != folder {
                    return Err(WRITE);
                }
                return publish(folder.join(name), file, false);
            }
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(|_| WRITE)?
            .as_nanos();
        let Some(path) = app
            .dialog()
            .file()
            .set_file_name(format!("rezics-vault-{stamp}.json"))
            .add_filter("Encrypted backup", &["json"])
            .blocking_save_file()
        else {
            return Ok(());
        };
        #[cfg(desktop)]
        {
            publish(path.into_path().map_err(|_| WRITE)?, file, true)
        }
        #[cfg(mobile)]
        {
            use tauri_plugin_fs::{FsExt, OpenOptions};
            let mut options = OpenOptions::new();
            options.read(false).create(true).write(true).truncate(true);
            let result = app.fs().open(path.clone(), options).and_then(|mut output| {
                io::copy(&mut file, &mut output)?;
                output.flush()
            });
            #[cfg(target_os = "ios")]
            let _ = app.fs().stop_accessing_security_scoped_resource(path);
            result.map_err(|_| WRITE)
        }
    })
    .await
    .map_err(|_| WRITE)?
}

#[cfg(desktop)]
fn publish(path: PathBuf, mut archive: ExportFile, overwrite: bool) -> Response<()> {
    let folder = path.parent().ok_or(WRITE)?;
    let mut file = tempfile::Builder::new()
        .prefix(".rezics-")
        .suffix(".part")
        .tempfile_in(folder)
        .map_err(|_| WRITE)?;
    io::copy(&mut archive, &mut file).map_err(|_| WRITE)?;
    file.as_file().sync_all().map_err(|_| WRITE)?;
    if overwrite {
        file.persist(&path).map_err(|_| WRITE)?;
    } else {
        file.persist_noclobber(&path).map_err(|_| WRITE)?;
    }
    #[cfg(unix)]
    std::fs::File::open(folder)
        .and_then(|dir| dir.sync_all())
        .map_err(|_| WRITE)?;
    Ok(())
}
