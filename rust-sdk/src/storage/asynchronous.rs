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
/// Allocated indices may be skipped, but never reclaimed or reused, including
/// after deletion or a restart.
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
    fn update_metadata<'a>(&'a self, id: &'a str, metadata: SwapMetadata) -> StorageFuture<'a, ()>;

    /// Forget the record while retaining the allocation counter.
    fn delete_swap<'a>(&'a self, id: &'a str) -> StorageFuture<'a, ()>;

    /// Forget this wallet's records while retaining the allocation counter.
    fn clear(&self) -> StorageFuture<'_, ()>;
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

    pub(crate) async fn store_swap(&self, record: StoredSwap) -> Result<()> {
        match self {
            Self::Sync(store) => store.store_swap(record),
            Self::Async(store) => store.store_swap(record).await,
        }
    }
}
