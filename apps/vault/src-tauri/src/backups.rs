use crate::{Response, Shared, Storage, blocking};
use rusqlite::{OptionalExtension, TransactionBehavior, params};
use std::{io::Write, path::PathBuf, sync::Mutex};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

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
    let path = tauri::async_runtime::spawn_blocking(move || {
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
        Ok(Some(
            path.into_os_string().into_string().map_err(|_| SETTINGS)?,
        ))
    })
    .await
    .map_err(|_| SETTINGS)??;
    *pending.inner().0.lock().map_err(|_| SETTINGS)? = path.clone().map(|path| (id, path));
    Ok(path)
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
    state: State<'_, Shared<Storage>>,
    pending: State<'_, Selection>,
    device: String,
    expected: Option<String>,
    plan: Option<String>,
    selection: Option<String>,
) -> Response<()> {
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
        if let Some(plan) = plan {
            let folder = path
                .or_else(|| current.map(|(_, folder)| folder))
                .ok_or(SETTINGS)?;
            let stored = tx
                .execute(
                    "INSERT OR REPLACE INTO backup_folder (device, path, plan)
                 SELECT ?1, ?2, ?3 FROM vault_records
                 WHERE slot = 'manifest' AND json_extract(record, '$.device') = ?1",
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
        tx.commit().map_err(|_| SETTINGS)
    })
    .await
}

#[tauri::command]
pub async fn vault_write_backup(
    state: State<'_, Shared<Storage>>,
    device: String,
    expected: String,
    archive: String,
    name: String,
) -> Response<()> {
    let folder: String = blocking(state, move |db| {
        db.0.query_row(
            "SELECT path FROM backup_folder WHERE device = ?1 AND plan = ?2",
            params![device, expected],
            |row| row.get(0),
        )
        .map_err(|_| SETTINGS)
    })
    .await?;
    // A disconnected share must never block vault edits or locking.
    tauri::async_runtime::spawn_blocking(move || {
        let stem = name
            .strip_prefix("rezics-vault-")
            .and_then(|s| s.strip_suffix(".json"))
            .ok_or(WRITE)?;
        if stem.is_empty() || !stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return Err(WRITE);
        }
        let data: serde_json::Value = serde_json::from_str(&archive).map_err(|_| WRITE)?;
        if data["format"] != "rezics-vault-v1"
            || !data["payload"].is_string()
            || !data["mac"].is_string()
        {
            return Err(WRITE);
        }
        drop(data);
        let folder = PathBuf::from(folder);
        if folder.canonicalize().map_err(|_| WRITE)? != folder {
            return Err(WRITE);
        }
        let mut file = tempfile::Builder::new()
            .prefix(".rezics-")
            .suffix(".part")
            .tempfile_in(&folder)
            .map_err(|_| WRITE)?;
        file.write_all(archive.as_bytes()).map_err(|_| WRITE)?;
        file.as_file().sync_all().map_err(|_| WRITE)?;
        file.persist_noclobber(folder.join(name))
            .map_err(|_| WRITE)?;
        #[cfg(unix)]
        std::fs::File::open(&folder)
            .and_then(|dir| dir.sync_all())
            .map_err(|_| WRITE)?;
        Ok(())
    })
    .await
    .map_err(|_| WRITE)?
}
