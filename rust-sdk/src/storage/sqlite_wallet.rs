use super::WalletStorage;
use super::wallet::normalized;
use crate::Error;
use crate::Result;
use rusqlite::Connection;
use rusqlite::OptionalExtension;
use rusqlite::TransactionBehavior;
use std::path::Path;
use std::sync::Mutex;
use std::sync::MutexGuard;
use std::time::Duration;

/// Seed store in a SQLite file, in plaintext.
///
/// Uses the TypeScript `SqliteWalletStorage` table, so a wallet file written
/// by the TypeScript SDK opens directly. Its `key_index` column is left alone.
/// Keep this file separate from the swap database.
pub struct SqliteWalletStorage {
    connection: Mutex<Connection>,
}

impl SqliteWalletStorage {
    /// Open or create a wallet file in an existing directory. On Unix a new
    /// file is created readable by its owner only. Names SQLite treats
    /// specially (empty, `:memory:`, a `file:` URI) are refused; use
    /// [`InMemoryWalletStorage`](super::InMemoryWalletStorage) for a store that is not saved.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref();
        // For these SQLite would write the seed to a file other than the one
        // created owner-only below (the bundled build parses `file:` URIs
        // whatever the open flags), or to memory or a temporary file.
        let name = path.as_os_str().as_encoded_bytes();
        if name.is_empty() || name == b":memory:" || name.starts_with(b"file:") {
            return Err(Error::Storage(format!(
                "wallet file {} is not a plain file path",
                path.display()
            )));
        }
        #[cfg(unix)]
        create_owner_only(path)?;
        let connection = Connection::open(path)?;
        connection.busy_timeout(Duration::from_secs(5))?;
        connection.execute_batch(
            "CREATE TABLE IF NOT EXISTS wallet (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                mnemonic TEXT,
                key_index INTEGER NOT NULL DEFAULT 0
            );
            INSERT OR IGNORE INTO wallet (id, key_index) VALUES (1, 0);",
        )?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|_| Error::Storage("wallet storage lock poisoned".into()))
    }

    fn read(connection: &Connection) -> Result<Option<String>> {
        let mnemonic: Option<Option<String>> = connection
            .query_row("SELECT mnemonic FROM wallet WHERE id = 1", [], |row| {
                row.get(0)
            })
            .optional()?;
        // The TypeScript builder treats an empty value as no mnemonic.
        Ok(mnemonic.flatten().filter(|m| !m.is_empty()))
    }
}

#[cfg(unix)]
fn create_owner_only(path: &Path) -> Result<()> {
    use std::os::unix::fs::OpenOptionsExt;
    match std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
    {
        Ok(_) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        Err(error) => Err(Error::Storage(format!(
            "cannot create wallet file {}: {error}",
            path.display()
        ))),
    }
}

impl std::fmt::Debug for SqliteWalletStorage {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SqliteWalletStorage")
            .finish_non_exhaustive()
    }
}

impl WalletStorage for SqliteWalletStorage {
    fn get_mnemonic(&self) -> Result<Option<String>> {
        Self::read(&*self.connection()?)
    }

    fn set_mnemonic(&self, mnemonic: &str) -> Result<()> {
        let mnemonic = normalized(mnemonic)?;
        self.connection()?.execute(
            "INSERT INTO wallet (id, mnemonic) VALUES (1, ?1)
             ON CONFLICT(id) DO UPDATE SET mnemonic = excluded.mnemonic",
            [mnemonic],
        )?;
        Ok(())
    }

    fn get_or_init_mnemonic(&self, candidate: &str) -> Result<String> {
        let candidate = normalized(candidate)?;
        let mut connection = self.connection()?;
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute(
            "INSERT INTO wallet (id, mnemonic) VALUES (1, ?1)
             ON CONFLICT(id) DO UPDATE SET mnemonic = excluded.mnemonic
             WHERE coalesce(wallet.mnemonic, '') = ''",
            [candidate],
        )?;
        let stored = Self::read(&tx)?
            .ok_or_else(|| Error::Storage("wallet row has no mnemonic after saving".into()))?;
        tx.commit()?;
        Ok(stored)
    }

    fn clear(&self) -> Result<()> {
        self.connection()?
            .execute("UPDATE wallet SET mnemonic = NULL WHERE id = 1", [])?;
        Ok(())
    }
}
