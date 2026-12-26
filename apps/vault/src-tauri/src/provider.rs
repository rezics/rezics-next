// The system provider has a separate custody session but shares Vault's
// transactional log. Only the approved response crosses the system boundary.
use crate::storage::{self, Records, Storage};
use rezics_vault_core::Vault;
use serde::Deserialize;
use std::path::PathBuf;

#[derive(Deserialize)]
#[serde(tag = "command", content = "args")]
enum Command {
    #[serde(rename = "vault_request")]
    Request { request: String },
    #[serde(rename = "vault_scope")]
    Scope {},
    #[serde(rename = "vault_manifest")]
    Manifest {},
    #[serde(rename = "vault_scan", rename_all = "camelCase")]
    Scan {
        expected: String,
        prefix: String,
        after: String,
        limit: i64,
        reverse: bool,
        keys_only: bool,
    },
    #[serde(rename = "vault_count")]
    Count { expected: String, prefix: String },
    #[serde(rename = "vault_get")]
    Get { expected: String, keys: Vec<String> },
    #[serde(rename = "vault_swap", rename_all = "camelCase")]
    Swap {
        expected: String,
        manifest: String,
        records: Records,
        remove: Vec<String>,
        clear_prefixes: Vec<String>,
    },
}

pub struct Session {
    vault: Vault,
    data: PathBuf,
    path: PathBuf,
    storage: Storage,
}

impl Session {
    pub fn open(data: PathBuf) -> Option<Self> {
        let path = storage::active_database(&data).ok()?;
        let storage = Storage::open(&path).ok()?;
        Some(Self {
            vault: Vault::default(),
            data,
            path,
            storage,
        })
    }

    pub fn call(&mut self, input: &str) -> Option<String> {
        if self.path != storage::active_database(&self.data).ok()? {
            return None;
        }
        let db = &mut self.storage;
        let result = match serde_json::from_str(input).ok()? {
            Command::Request { request } => {
                serde_json::to_string(&self.vault.execute(request).ok()?)
            }
            Command::Scope {} => serde_json::to_string(&storage::scope(&self.data).ok()?),
            Command::Manifest {} => serde_json::to_string(&db.manifest().ok()?),
            Command::Get { expected, keys } => {
                serde_json::to_string(&db.get(&expected, keys).ok()?)
            }
            Command::Count { expected, prefix } => {
                serde_json::to_string(&db.count(&expected, &prefix).ok()?)
            }
            Command::Scan {
                expected,
                prefix,
                after,
                limit,
                reverse,
                keys_only,
            } => serde_json::to_string(
                &db.scan(&expected, &prefix, &after, limit, reverse, keys_only)
                    .ok()?,
            ),
            Command::Swap {
                expected,
                manifest,
                records,
                remove,
                clear_prefixes,
            } => serde_json::to_string(
                &db.swap(
                    Some(&expected),
                    &manifest,
                    &records,
                    &remove,
                    &clear_prefixes,
                )
                .ok()?
                .0,
            ),
        };
        result.ok()
    }
}

#[cfg(target_os = "android")]
mod android {
    use super::*;
    use jni::{
        JNIEnv,
        objects::{JObject, JString},
        sys::jstring,
    };
    use std::{
        collections::HashMap,
        sync::{LazyLock, Mutex},
    };

    static REQUESTS: LazyLock<Mutex<HashMap<String, Session>>> =
        LazyLock::new(|| Mutex::new(HashMap::new()));

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_app_rezics_vault_folders_ProviderActivity_dispatch(
        mut env: JNIEnv,
        _: JObject,
        root: JString,
        token: JString,
        payload: JString,
    ) -> jstring {
        let mut call = || -> Option<jstring> {
            let token: String = env.get_string(&token).ok()?.into();
            let mut sessions = REQUESTS.lock().ok()?;
            if payload.is_null() {
                sessions.remove(&token);
                return None;
            }
            let data: String = env.get_string(&root).ok()?.into();
            let input: String = env.get_string(&payload).ok()?.into();
            if !sessions.contains_key(&token) {
                sessions.insert(token.clone(), Session::open(data.into())?);
            }
            let result = sessions.get_mut(&token)?.call(&input)?;
            Some(env.new_string(result).ok()?.into_raw())
        };
        call().unwrap_or(std::ptr::null_mut())
    }
}
