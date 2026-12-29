use super::StoredSwap;
use super::SwapMetadata;
use super::SwapStorage;
use crate::Error;
use crate::Result;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

/// A storage operation that can yield without blocking the calling thread.
/// Native futures can move between executor threads. WASM futures can borrow
/// local JS objects.
#[cfg(not(target_family = "wasm"))]
pub type StorageFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T>> + Send + 'a>>;
#[cfg(target_family = "wasm")]
pub type StorageFuture<'a, T> = Pin<Box<dyn Future<Output = Result<T>> + 'a>>;

#[doc(hidden)]
#[cfg(not(target_family = "wasm"))]
pub trait StoragePlatform: Send + Sync {}
#[cfg(not(target_family = "wasm"))]
impl<T: Send + Sync + ?Sized> StoragePlatform for T {}
#[doc(hidden)]
#[cfg(target_family = "wasm")]
pub trait StoragePlatform {}
#[cfg(target_family = "wasm")]
impl<T: ?Sized> StoragePlatform for T {}

/// Shared handle for a swap store, local to the JS event loop on WASM.
#[cfg(not(target_family = "wasm"))]
pub type AsyncSwapStorageHandle = Arc<dyn AsyncSwapStorage>;
#[cfg(target_family = "wasm")]
pub type AsyncSwapStorageHandle = std::rc::Rc<dyn AsyncSwapStorage>;

/// Awaitable persistence for complete swap records, scoped to one wallet.
///
/// Operations must report success only after their transaction commits.
/// Allocation, counter advancement and read/modify/write merges must be atomic
/// within the backing store. A cancelled future may have already committed.
/// Once its caller drops it, its write must either never commit or commit before
/// any later operation on the store runs. A write that lands after later ones
/// can release a newer execution reservation and allow a second broadcast.
/// Use one client and its clones with a store; separate clients, browser tabs
/// and processes do not share the locks that order creation, recovery and execution.
/// Allocated indices may be skipped, but never reclaimed or reused, including
/// after deletion or a restart.
///
/// On native targets an implementation must be `Send + Sync`, since its
/// futures can move between executor threads. On WASM it may hold JS objects.
pub trait AsyncSwapStorage: StoragePlatform {
    /// Allocate a fresh index below 2^31. Return an error on exhaustion.
    fn next_key_index(&self) -> StorageFuture<'_, u32>;

    /// Advance the next index without moving it backwards.
    fn ensure_next_key_index(&self, next_index: u32) -> StorageFuture<'_, ()>;

    /// Insert a complete record or merge it into the existing record using
    /// [StoredSwap::merge]. Persist before returning.
    fn store_swap(&self, record: StoredSwap) -> StorageFuture<'_, ()>;

    fn get_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<StoredSwap>>;

    /// Find the original index. Stores that import legacy index-only mappings
    /// can override this method to recover those mappings before a refresh.
    fn get_swap_key_index<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<u32>> {
        Box::pin(async move {
            Ok(ClientStorage::load(self, id)
                .await?
                .map(|record| record.key_index))
        })
    }

    fn list_swaps(&self) -> StorageFuture<'_, Vec<StoredSwap>>;

    /// Atomically merge metadata into an existing record.
    /// Use [StoredSwap::merge_metadata] within the backing store transaction.
    /// Fail when the record is missing: success tells the client the metadata,
    /// such as the hash of a transaction it just broadcast, is stored. The
    /// client reads the record back with [Self::get_swap] and requires a value
    /// in every field it set, so that read must return what was merged.
    fn update_metadata<'a>(&'a self, id: &'a str, metadata: SwapMetadata) -> StorageFuture<'a, ()>;

    /// Forget the record while retaining the allocation counter.
    fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()>;

    /// Forget this wallet's records while retaining the allocation counter.
    fn clear(&self) -> StorageFuture<'_, ()>;

    /// The wallet ID the store is scoped to, if it knows it: the string form
    /// of the signer's [`crate::Signer::derive_user_id_xpub`], which the `sqlite`
    /// feature's `AsyncSqliteSwapStorage::open` takes. The client refuses to
    /// build when it differs from the ID its signer derives.
    fn wallet_id(&self) -> Option<&str> {
        None
    }

    /// The SQLite file behind an [`crate::AsyncSqliteSwapStorage`]. Only this
    /// crate can call or override it.
    #[doc(hidden)]
    fn sqlite_path(&self, _: sealed::Token) -> Option<&std::path::Path> {
        None
    }
}

pub(crate) mod sealed {
    /// Unnameable outside the crate, so `AsyncSwapStorage::sqlite_path` is too.
    pub struct Token;
}

#[derive(Clone)]
pub(crate) enum ClientStorage {
    Sync(Arc<dyn SwapStorage>),
    Async(AsyncSwapStorageHandle),
}

impl ClientStorage {
    pub(crate) fn synchronous(&self) -> Result<&dyn SwapStorage> {
        match self {
            Self::Sync(store) => Ok(store.as_ref()),
            Self::Async(_) => Err(Error::Storage(
                "this operation requires synchronous swap storage".into(),
            )),
        }
    }

    pub(crate) fn is_async(&self) -> bool {
        matches!(self, Self::Async(_))
    }

    pub(crate) async fn next_key_index(&self) -> Result<u32> {
        match self {
            Self::Sync(store) => store.next_key_index(),
            Self::Async(store) => {
                let index = store.next_key_index().await?;
                if index >= super::KEY_INDEX_LIMIT {
                    return Err(Error::Storage(
                        "allocated swap index is out of range".into(),
                    ));
                }
                Ok(index)
            }
        }
    }

    pub(crate) async fn ensure_next_key_index(&self, next: u32) -> Result<()> {
        match self {
            Self::Sync(store) => store.ensure_next_key_index(next),
            Self::Async(store) => store.ensure_next_key_index(next).await,
        }
    }

    pub(crate) async fn get_swap_key_index(&self, id: &str) -> Result<Option<u32>> {
        match self {
            Self::Sync(store) => store.get_swap_key_index(id),
            Self::Async(store) => store.get_swap_key_index(id).await,
        }
    }

    pub(crate) async fn load(
        store: &(impl AsyncSwapStorage + ?Sized),
        id: &str,
    ) -> Result<Option<StoredSwap>> {
        let record = store.get_swap(id).await?;
        if let Some(record) = &record {
            record.validate()?;
            if record.response.id() != id {
                return Err(Error::Storage("store returned a different swap".into()));
            }
        }
        Ok(record)
    }

    /// Merges metadata into an existing record, then reads the record back: a
    /// custom store can return success for a missing record, or one deleted in
    /// the meantime, without storing anything. The write goes first, so a slow
    /// read cannot delay it past a later write. Each field written must hold a
    /// value, not necessarily the one written: a store may normalise it, a
    /// write-once field keeps its first value, and a later write may replace it.
    pub(crate) async fn update_metadata_checked(
        store: &(impl AsyncSwapStorage + ?Sized),
        id: &str,
        metadata: SwapMetadata,
    ) -> Result<()> {
        let json = |metadata: &SwapMetadata| {
            serde_json::to_value(metadata).map_err(|error| Error::Storage(error.to_string()))
        };
        let written = json(&metadata)?;
        store.update_metadata(id, metadata).await?;
        let stored = store
            .get_swap(id)
            .await?
            .ok_or_else(|| Error::Storage("swap record not found".into()))?;
        let stored = json(&stored.metadata)?;
        let kept = written.as_object().is_some_and(|fields| {
            fields.iter().all(|(name, value)| {
                value.is_null() || stored.get(name).is_some_and(|stored| !stored.is_null())
            })
        });
        if !kept {
            return Err(Error::Storage(
                "the store did not keep the metadata it accepted".into(),
            ));
        }
        Ok(())
    }

    pub(crate) async fn store_swap(&self, record: StoredSwap) -> Result<()> {
        match self {
            Self::Sync(store) => store.store_swap(record),
            Self::Async(store) => store.store_swap(record).await,
        }
    }
}

#[cfg(all(test, not(target_family = "wasm")))]
mod tests {
    use super::*;
    use crate::InMemorySwapStorage;
    use std::time::Duration;
    use tokio::sync::Notify;

    /// Pauses the first snapshot write after the client has read the record.
    /// With `lenient`, it returns success for metadata writes without storing them.
    #[derive(Default)]
    struct PausingStore {
        memory: InMemorySwapStorage,
        lenient: bool,
        pause: std::sync::atomic::AtomicBool,
        writing: Notify,
        resume: Notify,
    }

    impl AsyncSwapStorage for PausingStore {
        fn next_key_index(&self) -> StorageFuture<'_, u32> {
            Box::pin(async { self.memory.next_key_index() })
        }

        fn ensure_next_key_index(&self, next_index: u32) -> StorageFuture<'_, ()> {
            Box::pin(async move { self.memory.ensure_next_key_index(next_index) })
        }

        fn store_swap(&self, record: StoredSwap) -> StorageFuture<'_, ()> {
            Box::pin(async move {
                if self.pause.swap(false, std::sync::atomic::Ordering::SeqCst) {
                    self.writing.notify_one();
                    self.resume.notified().await;
                }
                self.memory.store_swap(record)
            })
        }

        fn get_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, Option<StoredSwap>> {
            Box::pin(async move { self.memory.get_swap(id) })
        }

        fn list_swaps(&self) -> StorageFuture<'_, Vec<StoredSwap>> {
            Box::pin(async { self.memory.list_swaps() })
        }

        fn update_metadata<'a>(
            &'a self,
            id: &'a str,
            metadata: SwapMetadata,
        ) -> StorageFuture<'a, ()> {
            Box::pin(async move {
                if self.lenient {
                    return Ok(());
                }
                self.memory.update_metadata(id, metadata)
            })
        }

        fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()> {
            Box::pin(async move { self.memory.delete_swap(id) })
        }

        fn clear(&self) -> StorageFuture<'_, ()> {
            Box::pin(async { self.memory.clear() })
        }
    }

    async fn removal_waits_for_refresh(clear: bool) {
        let responses: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/swap-responses.json")).unwrap();
        let response = &responses["evm_to_lightning"];
        let id = response["id"].as_str().unwrap();
        let server = wiremock::MockServer::start().await;
        wiremock::Mock::given(wiremock::matchers::path(format!("/swap/{id}")))
            .respond_with(wiremock::ResponseTemplate::new(200).set_body_json(response))
            .mount(&server)
            .await;

        let store = Arc::new(PausingStore::default());
        let funded = SwapMetadata {
            evm_fund_started: Some(true),
            ..Default::default()
        };
        let record =
            StoredSwap::new(7, serde_json::from_value(response.clone()).unwrap(), funded).unwrap();
        store.memory.store_swap(record).unwrap();
        store.pause.store(true, std::sync::atomic::Ordering::SeqCst);
        let client = crate::Client::builder()
            .base_url(server.uri())
            .mnemonic("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about")
            .async_storage(store.clone())
            .build()
            .unwrap();

        let refreshing = client.clone();
        let removing = client.clone();
        let refresh = async { refreshing.refresh_swap(id).await };
        let remove = async {
            tokio::time::timeout(Duration::from_secs(5), store.writing.notified())
                .await
                .expect("refresh never reached its write");
            let removal = async {
                if clear {
                    removing.clear_swap_storage_async().await
                } else {
                    removing.delete_swap_async(id).await
                }
            };
            tokio::pin!(removal);
            assert!(
                tokio::time::timeout(Duration::from_millis(50), &mut removal)
                    .await
                    .is_err(),
                "removal ran between the refresh's read and write"
            );
            store.resume.notify_one();
            removal.await
        };
        let (refreshed, removed) = tokio::join!(refresh, remove);
        refreshed.unwrap();
        removed.unwrap();
        assert!(client.get_stored_swap_async(id).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn metadata_for_a_missing_record_fails_even_if_the_store_accepts_it() {
        let client = crate::Client::builder()
            .mnemonic("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about")
            .async_storage(Arc::new(PausingStore {
                lenient: true,
                ..Default::default()
            }))
            .build()
            .unwrap();
        let updated = client
            .update_swap_metadata_async("missing", SwapMetadata::default())
            .await;
        assert!(
            matches!(&updated, Err(Error::Storage(message)) if message == "swap record not found"),
            "{updated:?}"
        );
    }

    #[tokio::test]
    async fn metadata_the_store_accepts_but_drops_fails() {
        let responses: serde_json::Value =
            serde_json::from_str(include_str!("../../tests/fixtures/swap-responses.json")).unwrap();
        let response = &responses["evm_to_lightning"];
        let id = response["id"].as_str().unwrap();
        let store = Arc::new(PausingStore {
            lenient: true,
            ..Default::default()
        });
        let record = StoredSwap::new(
            7,
            serde_json::from_value(response.clone()).unwrap(),
            SwapMetadata::default(),
        )
        .unwrap();
        store.memory.store_swap(record).unwrap();
        let client = crate::Client::builder()
            .mnemonic("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about")
            .async_storage(store)
            .build()
            .unwrap();
        let updated = client
            .update_swap_metadata_async(
                id,
                SwapMetadata {
                    evm_fund_txid: Some("0xabc".into()),
                    ..Default::default()
                },
            )
            .await;
        assert!(
            matches!(&updated, Err(Error::Storage(message)) if message.contains("did not keep")),
            "{updated:?}"
        );
    }

    #[tokio::test]
    async fn delete_waits_for_a_snapshot_being_persisted() {
        removal_waits_for_refresh(false).await;
    }

    #[tokio::test]
    async fn clear_waits_for_a_snapshot_being_persisted() {
        removal_waits_for_refresh(true).await;
    }
}
