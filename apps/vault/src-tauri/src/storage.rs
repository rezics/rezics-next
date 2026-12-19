use rusqlite::{Connection, OptionalExtension, Result, TransactionBehavior};
use std::{path::Path, time::Duration};

pub type Records = Vec<(String, String)>;
pub struct Storage(pub(crate) Connection);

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

    pub fn read(&self) -> Result<Records> {
        // One SELECT keeps the manifest and every block in the same read transaction.
        let mut query = self.0.prepare("SELECT slot, record FROM vault_records")?;
        query
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect()
    }

    pub fn swap(
        &mut self,
        expected: Option<&str>,
        manifest: &str,
        records: &[(String, String)],
        remove: &[String],
    ) -> Result<(bool, Option<String>)> {
        // Acquire the writer before checking the manifest, including across app processes.
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let current: Option<String> = tx
            .query_row(
                "SELECT record FROM vault_records WHERE slot = 'manifest'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        if current.as_deref() != expected {
            return Ok((false, None));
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
            "DELETE FROM backup_folder WHERE device IS NOT json_extract(?1, '$.device') RETURNING path",
            [manifest], |row| row.get(0),
        ).optional()?;
        tx.commit()?;
        Ok((true, removed))
    }
}
