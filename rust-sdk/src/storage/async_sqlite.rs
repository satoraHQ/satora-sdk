use super::AsyncSwapStorage;
use super::SqliteSwapStorage;
use super::StorageFuture;
use super::StoredSwap;
use super::SwapMetadata;
use super::SwapStorage;
use crate::Error;
use crate::Result;
use std::path::PathBuf;
use std::sync::Arc;

/// A native SQLite adapter that runs database operations on Tokio's blocking
/// pool. It opens the same wallet-scoped files as [SqliteSwapStorage].
/// Poll its operations inside a Tokio runtime.
///
/// Operations run in the order they are issued, even when a caller drops one:
/// the blocking task keeps running, and later operations wait until it ends.
#[derive(Clone)]
pub struct AsyncSqliteSwapStorage {
    storage: Arc<SqliteSwapStorage>,
    order: Arc<tokio::sync::Mutex<()>>,
}

impl AsyncSqliteSwapStorage {
    /// `wallet_id` must be the signer's `derive_user_id_xpub()` as a string,
    /// the ID [`crate::ClientBuilder::storage_path`] derives. A client refuses
    /// to build on a store opened under any other ID.
    pub async fn open(path: impl Into<PathBuf>, wallet_id: impl Into<String>) -> Result<Self> {
        let path = path.into();
        let wallet_id = wallet_id.into();
        blocking(move || SqliteSwapStorage::open(path, &wallet_id).map(Self::from)).await
    }

    fn run<T: Send + 'static>(
        &self,
        op: impl FnOnce(&SqliteSwapStorage) -> Result<T> + Send + 'static,
    ) -> StorageFuture<'static, T> {
        let storage = self.storage.clone();
        let order = self.order.clone();
        Box::pin(async move {
            // The guard moves into the blocking task, so a cancelled write still
            // holds back later ones until it has committed or failed.
            let guard = order.lock_owned().await;
            blocking(move || {
                let _order = guard;
                op(&storage)
            })
            .await
        })
    }
}

impl From<SqliteSwapStorage> for AsyncSqliteSwapStorage {
    fn from(storage: SqliteSwapStorage) -> Self {
        Self {
            storage: Arc::new(storage),
            order: Arc::new(tokio::sync::Mutex::new(())),
        }
    }
}

async fn blocking<T: Send + 'static>(op: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    let runtime = tokio::runtime::Handle::try_current().map_err(|error| {
        Error::Storage(format!("SQLite storage needs a Tokio runtime: {error}"))
    })?;
    runtime
        .spawn_blocking(op)
        .await
        .map_err(|error| Error::Storage(format!("SQLite storage task failed: {error}")))?
}

impl AsyncSwapStorage for AsyncSqliteSwapStorage {
    fn next_key_index(&self) -> StorageFuture<'_, u32> {
        self.run(SwapStorage::next_key_index)
    }

    fn ensure_next_key_index(&self, next_index: u32) -> StorageFuture<'_, ()> {
        self.run(move |storage| storage.ensure_next_key_index(next_index))
    }

    fn store_swap(&self, record: StoredSwap) -> StorageFuture<'_, ()> {
        self.run(move |storage| storage.store_swap(record))
    }

    fn get_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<StoredSwap>> {
        let id = id.to_owned();
        self.run(move |storage| storage.get_swap(&id))
    }

    fn get_swap_key_index<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<u32>> {
        let id = id.to_owned();
        self.run(move |storage| storage.get_swap_key_index(&id))
    }

    fn list_swaps(&self) -> StorageFuture<'_, Vec<StoredSwap>> {
        self.run(SwapStorage::list_swaps)
    }

    fn update_metadata<'a>(&'a self, id: &'a str, metadata: SwapMetadata) -> StorageFuture<'a, ()> {
        let id = id.to_owned();
        self.run(move |storage| storage.update_metadata(&id, metadata))
    }

    fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()> {
        let id = id.to_owned();
        self.run(move |storage| storage.delete_swap(&id))
    }

    fn clear(&self) -> StorageFuture<'_, ()> {
        self.run(SwapStorage::clear)
    }

    fn wallet_id(&self) -> Option<&str> {
        Some(self.storage.wallet_id())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn concurrent_allocations_are_unique_and_survive_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("swaps.sqlite");
        let first = AsyncSqliteSwapStorage::open(&path, "wallet").await.unwrap();
        let second = AsyncSqliteSwapStorage::open(&path, "wallet").await.unwrap();
        let (a, b) = tokio::join!(first.next_key_index(), second.next_key_index());
        assert_ne!(a.unwrap(), b.unwrap());
        first.clear().await.unwrap();
        drop((first, second));
        let reopened = SqliteSwapStorage::open(&path, "wallet").unwrap();
        assert_eq!(reopened.next_key_index().unwrap(), 2);
    }

    #[tokio::test]
    async fn refresh_upgrades_an_index_only_sqlite_record() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("swaps.sqlite");
        let responses: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/swap-responses.json")).unwrap();
        let response = &responses["evm_to_lightning"];
        let id = response["id"].as_str().unwrap();
        let index = 7;
        let mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
        let wallet_id = crate::Signer::from_mnemonic(mnemonic)
            .unwrap()
            .derive_user_id_xpub()
            .unwrap()
            .to_string();
        let legacy = SqliteSwapStorage::open(&path, &wallet_id).unwrap();
        legacy.put_swap_key_index(id, index).unwrap();
        drop(legacy);

        let server = wiremock::MockServer::start().await;
        wiremock::Mock::given(wiremock::matchers::path(format!("/swap/{id}")))
            .respond_with(wiremock::ResponseTemplate::new(200).set_body_json(response))
            .mount(&server)
            .await;
        let store = AsyncSqliteSwapStorage::open(&path, wallet_id)
            .await
            .unwrap();
        let client = crate::Client::builder()
            .base_url(server.uri())
            .mnemonic(mnemonic)
            .async_storage(Arc::new(store))
            .build()
            .unwrap();
        assert!(client.get_stored_swap_async(id).await.unwrap().is_none());
        client.refresh_swap(id).await.unwrap();
        let record = client.get_stored_swap_async(id).await.unwrap().unwrap();
        assert_eq!(record.key_index, index);
        assert_eq!(record.metadata.evm_fund_started, Some(true));
    }
}
