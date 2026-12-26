use rusqlite::{Connection, Error, OptionalExtension, Result, TransactionBehavior, params};
use std::{path::Path, time::Duration};

fn selector(data: &Path) -> Result<Connection> {
    let db = Connection::open(data.join("selection.sqlite3"))?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS selection (
        singleton INTEGER PRIMARY KEY CHECK (singleton=1), scope TEXT NOT NULL) STRICT;",
    )?;
    Ok(db)
}

pub fn scope(data: &Path) -> Result<String> {
    let value = selector(data)?
        .query_row("SELECT scope FROM selection", [], |row| row.get(0))
        .optional()?;
    Ok(value.unwrap_or_else(|| "m".to_owned()))
}

fn database(data: &Path, scope: &str) -> Result<std::path::PathBuf> {
    if scope.is_empty() {
        return Ok(data.join("vault.sqlite3"));
    }
    if scope.len() > 80
        || !scope
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(Error::InvalidQuery);
    }
    Ok(data.join(format!("vault-{scope}.sqlite3")))
}

pub fn active_database(data: &Path) -> Result<std::path::PathBuf> {
    database(data, &scope(data)?)
}

pub fn select(data: &Path, scope: &str) -> Result<Storage> {
    let storage = Storage::open(&database(data, scope)?)?;
    selector(data)?.execute("INSERT OR REPLACE INTO selection VALUES (1, ?1)", [scope])?;
    Ok(storage)
}

pub type Records = Vec<(String, String)>;
pub struct Storage(pub(crate) Connection);

fn current(db: &Connection) -> Result<Option<String>> {
    let value = db
        .query_row(
            "SELECT record FROM vault_records WHERE slot = 'manifest'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    if value.is_none()
        && db
            .prepare("SELECT 1 FROM vault_records LIMIT 1")?
            .exists([])?
    {
        return Err(Error::InvalidQuery);
    }
    Ok(value)
}

fn valid(key: &str) -> bool {
    key.starts_with("c/")
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/_.:-".contains(&b))
}

fn bounds(prefix: &str) -> Result<(&str, String)> {
    let lower = if prefix.is_empty() { "c/" } else { prefix };
    if !valid(lower) {
        return Err(Error::InvalidQuery);
    }
    Ok((lower, format!("{lower}\x7f")))
}

impl Storage {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.busy_timeout(Duration::from_secs(5))?;
        db.execute_batch(
            "PRAGMA synchronous=FULL;
             PRAGMA secure_delete=ON;
             CREATE TABLE IF NOT EXISTS vault_records (
                 slot TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL
             ) STRICT;
             CREATE TABLE IF NOT EXISTS backup_folder (
                 device TEXT PRIMARY KEY NOT NULL, path TEXT NOT NULL, plan TEXT NOT NULL
             ) STRICT;",
        )?;
        Ok(Self(db))
    }

    pub fn manifest(&mut self) -> Result<Option<String>> {
        let tx = self.0.transaction()?;
        current(&tx)
    }

    fn read<T>(
        &mut self,
        expected: &str,
        work: impl FnOnce(&Connection) -> Result<T>,
    ) -> Result<T> {
        let tx = self.0.transaction()?;
        if current(&tx)?.as_deref() != Some(expected) {
            return Err(Error::InvalidQuery);
        }
        work(&tx)
    }

    pub fn count(&mut self, expected: &str, prefix: &str) -> Result<i64> {
        let (lower, upper) = bounds(prefix)?;
        self.read(expected, |db| {
            if prefix.is_empty() {
                return db.query_row("SELECT count(*) - 1 FROM vault_records", [], |row| {
                    row.get(0)
                });
            }
            db.query_row(
                "SELECT count(*) FROM vault_records WHERE slot >= ?1 AND slot < ?2",
                params![lower, upper],
                |row| row.get(0),
            )
        })
    }

    pub fn get(&mut self, expected: &str, keys: &[String]) -> Result<Records> {
        self.read(expected, |db| {
            let mut query = db.prepare("SELECT record FROM vault_records WHERE slot = ?1")?;
            let mut rows = Vec::new();
            for key in keys {
                if !valid(key) {
                    return Err(Error::InvalidQuery);
                }
                if let Some(value) = query.query_row([key], |row| row.get(0)).optional()? {
                    rows.push((key.clone(), value));
                }
            }
            Ok(rows)
        })
    }

    pub fn scan(
        &mut self,
        expected: &str,
        prefix: &str,
        after: &str,
        limit: i64,
        reverse: bool,
        keys_only: bool,
    ) -> Result<Records> {
        let (lower, upper) = bounds(prefix)?;
        if limit < 1 || (!after.is_empty() && (!valid(after) || !after.starts_with(lower))) {
            return Err(Error::InvalidQuery);
        }
        let exclusive = !after.is_empty() && !reverse;
        let start = if exclusive { after } else { lower };
        let end = if reverse && !after.is_empty() {
            after
        } else {
            &upper
        };
        self.read(expected, |db| {
            let mut query = db.prepare(&format!(
                "SELECT slot, {} FROM vault_records WHERE slot {} ?1 AND slot < ?2 ORDER BY slot {} LIMIT ?3",
                if keys_only { "''" } else { "record" },
                if exclusive { ">" } else { ">=" },
                if reverse { "DESC" } else { "ASC" },
            ))?;
            query
                .query_map(params![start, end, limit], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect()
        })
    }

    pub fn swap(
        &mut self,
        expected: Option<&str>,
        manifest: &str,
        records: &[(String, String)],
        remove: &[String],
        clear_prefixes: &[String],
    ) -> Result<(bool, Option<String>)> {
        // Acquire the writer before checking the manifest, including across app processes.
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        if current(&tx)?.as_deref() != expected {
            return Ok((false, None));
        }
        if manifest.is_empty()
            || clear_prefixes.iter().any(|p| !p.is_empty() && !valid(p))
            || records
                .iter()
                .map(|(key, _)| key)
                .chain(remove)
                .any(|key| !valid(key))
        {
            return Err(Error::InvalidQuery);
        }
        for prefix in clear_prefixes {
            if prefix.is_empty() {
                tx.execute("DELETE FROM vault_records", [])?;
                break;
            }
            let (lower, upper) = bounds(prefix)?;
            tx.execute(
                "DELETE FROM vault_records WHERE slot >= ?1 AND slot < ?2",
                params![lower, upper],
            )?;
        }
        if !remove.is_empty() {
            let mut delete = tx.prepare("DELETE FROM vault_records WHERE slot = ?1")?;
            for key in remove {
                delete.execute([key])?;
            }
        }
        {
            let mut put = tx.prepare(
                "INSERT INTO vault_records (slot, record) VALUES (?1, ?2)
                 ON CONFLICT(slot) DO UPDATE SET record = excluded.record",
            )?;
            for (key, value) in records {
                put.execute([key, value])?;
            }
            put.execute(["manifest", manifest])?;
        }
        // Forget the directory with the local installation. Exports live outside this database.
        let removed = tx.query_row(
            "DELETE FROM backup_folder WHERE device IS NOT json_extract(?1, '$.disk.device') RETURNING path",
            [manifest], |row| row.get(0),
        ).optional()?;
        tx.commit()?;
        Ok((true, removed))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paging_and_replacement_share_the_manifest() -> Result<()> {
        let mut db = Storage::open(Path::new(":memory:"))?;
        let old = r#"{"disk":{"device":"a"}}"#;
        let new = r#"{"disk":{"device":"a"},"stamp":"b"}"#;
        let prefix = "c/l/a_/";
        let keys = ["c/l/a_/1", "c/l/a_/2", "c/l/a_/3", "c/l/ab/1"].map(String::from);
        let rows = keys.clone().map(|key| (key, "value".to_owned()));
        assert!(db.swap(None, old, &rows, &[], &[])?.0);
        let newest = db.scan(old, prefix, "", 1, true, true)?;
        assert_eq!(newest, [(keys[2].clone(), String::new())]);
        let prior = db.scan(old, prefix, &newest[0].0, 1, true, false)?;
        assert_eq!(prior, rows[1..2]);
        assert_eq!(
            db.scan(old, prefix, &prior[0].0, 2, false, false)?,
            rows[2..3]
        );

        // A SQL LIKE prefix would also delete the adjacent log. Clearing after
        // insertion would erase the first row of the replacement.
        assert!(
            db.swap(Some(old), new, &rows[..1], &[], &[prefix.into()])?
                .0
        );
        assert!(db.scan(old, prefix, "", 1, false, false).is_err());
        assert!(db.count(old, prefix).is_err());
        assert!(db.get(old, &keys).is_err());
        assert!(!db.swap(Some(old), old, &[], &[], &[String::new()])?.0);
        assert_eq!(db.count(new, prefix)?, 1);
        assert_eq!(db.get(new, &keys)?, [rows[0].clone(), rows[3].clone()]);

        db.0.execute("DELETE FROM vault_records WHERE slot = 'manifest'", [])?;
        assert!(db.manifest().is_err());
        assert!(db.swap(None, old, &[], &[], &[]).is_err());
        Ok(())
    }
}
