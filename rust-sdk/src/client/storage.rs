use super::Client;
use crate::Error;
use crate::Result;
use crate::storage::ClientStorage;
use crate::storage::EvmKeySource;
use crate::storage::StoredSwap;
use crate::storage::SwapMetadata;
use crate::storage::SwapStorage;
use crate::types::GetSwapResponse;

impl Client {
    /// Keep async ingestion and deletion on one client and its clones ordered. Creation
    /// holds this before its request reaches the server so recovery cannot
    /// mistake the gap before its first commit for missing funding history.
    pub(super) async fn lock_swap_ingestion(&self) -> Option<tokio::sync::MutexGuard<'_, ()>> {
        if self.storage.is_async() {
            Some(self.swap_ingestion.lock().await)
        } else {
            None
        }
    }

    /// Read a complete local snapshot without making a network request. An
    /// index-only store keeps no records, so the process-local copy is consulted.
    pub fn get_stored_swap(&self, id: &str) -> Result<Option<StoredSwap>> {
        match self.storage.synchronous()?.get_swap(id)? {
            Some(record) => Ok(Some(record)),
            None => self.process_records.get_swap(id),
        }
    }

    pub fn list_all_swaps(&self) -> Result<Vec<StoredSwap>> {
        let mut records = self.storage.synchronous()?.list_swaps()?;
        let known: std::collections::HashSet<_> =
            records.iter().map(|r| r.response.id().to_owned()).collect();
        records.extend(
            self.process_records
                .list_swaps()?
                .into_iter()
                .filter(|r| !known.contains(r.response.id())),
        );
        records.sort_by(|a, b| a.response.id().cmp(b.response.id()));
        Ok(records)
    }

    pub fn update_swap_metadata(&self, id: &str, metadata: SwapMetadata) -> Result<()> {
        let storage = self.storage.synchronous()?;
        if storage.get_swap(id)?.is_some() {
            storage.update_metadata(id, metadata)
        } else {
            self.process_records.update_metadata(id, metadata)
        }
    }

    /// Forget the local record. This does not cancel a swap or reset key allocation.
    pub fn delete_swap(&self, id: &str) -> Result<()> {
        self.storage.synchronous()?.delete_swap(id)?;
        self.process_records.delete_swap(id)
    }

    /// Forget this wallet's local records without resetting key allocation.
    pub fn clear_swap_storage(&self) -> Result<()> {
        self.storage.synchronous()?.clear()?;
        self.process_records.clear()
    }

    #[cfg(all(feature = "native-rails", not(target_family = "wasm")))]
    pub(crate) fn unreadable_swaps(&self) -> Result<Vec<(String, String)>> {
        self.storage.synchronous()?.unreadable_swaps()
    }

    /// Read a complete local snapshot, awaiting the configured backend if needed.
    pub async fn get_stored_swap_async(&self, id: &str) -> Result<Option<StoredSwap>> {
        match &self.storage {
            ClientStorage::Sync(_) => self.get_stored_swap(id),
            ClientStorage::Async(store) => ClientStorage::load(store.as_ref(), id).await,
        }
    }

    /// List this wallet's stored swap records. A malformed record returned
    /// by a custom async store fails the list with a storage error.
    pub async fn list_all_swaps_async(&self) -> Result<Vec<StoredSwap>> {
        match &self.storage {
            ClientStorage::Sync(_) => self.list_all_swaps(),
            ClientStorage::Async(store) => {
                let mut records = store.list_swaps().await?;
                records.iter().try_for_each(StoredSwap::validate)?;
                records.sort_by(|a, b| a.response.id().cmp(b.response.id()));
                Ok(records)
            }
        }
    }

    /// Merge metadata and wait for it to commit.
    pub async fn update_swap_metadata_async(&self, id: &str, metadata: SwapMetadata) -> Result<()> {
        match &self.storage {
            ClientStorage::Sync(_) => self.update_swap_metadata(id, metadata),
            ClientStorage::Async(store) => {
                ClientStorage::update_metadata_checked(store.as_ref(), id, metadata).await
            }
        }
    }

    /// Forget a record without resetting allocation.
    pub async fn delete_swap_async(&self, id: &str) -> Result<()> {
        match &self.storage {
            ClientStorage::Sync(_) => self.delete_swap(id),
            ClientStorage::Async(store) => {
                // A snapshot being persisted must not reinsert the record
                // without the execution journal this removes.
                let _ingestion = self.lock_swap_ingestion().await;
                store.delete_swap(id).await
            }
        }
    }

    /// Forget this wallet's records without resetting allocation.
    pub async fn clear_swap_storage_async(&self) -> Result<()> {
        match &self.storage {
            ClientStorage::Sync(_) => self.clear_swap_storage(),
            ClientStorage::Async(store) => {
                let _ingestion = self.lock_swap_ingestion().await;
                store.clear().await
            }
        }
    }

    /// Refresh an existing local swap, retaining its execution metadata.
    /// Also upgrades index-only entries from older SDK databases. A response
    /// [`Self::get_swap_details`] refuses leaves the store unchanged.
    pub async fn refresh_swap(&self, id: &str) -> Result<GetSwapResponse> {
        let index = || async {
            self.storage
                .get_swap_key_index(id)
                .await?
                .ok_or_else(|| Error::Storage("swap key index not found".into()))
        };
        // A swap this wallet never stored fails here, without a request.
        index().await?;
        // Fetch before locking, as recovery does: a slow server must not stall
        // creation and recovery on this client. Refresh needs a committed key
        // index, so it cannot race the creation of the same swap, but a delete
        // can land during the fetch, so the index is read again under the lock.
        let response = self.fetch_swap_response(id).await?;
        let _ingestion = self.lock_swap_ingestion().await;
        let index = index().await?;
        self.check_swap_snapshot(id, &response).await?;
        self.persist_server_swap(index, response.clone()).await?;
        Ok(response)
    }

    /// Persists a server snapshot from refresh or recovery.
    pub(crate) async fn persist_server_swap(
        &self,
        index: u32,
        response: GetSwapResponse,
    ) -> Result<()> {
        let id = response.id().to_owned();
        let journal_unknown =
            !self.storage.is_async() && self.process_records.get_swap(&id)?.is_none();
        let evm_source = matches!(
            response,
            GetSwapResponse::EvmToBitcoin(_)
                | GetSwapResponse::EvmToArkade(_)
                | GetSwapResponse::EvmToLightning(_)
        );
        let mut metadata = SwapMetadata::default();
        if evm_source && self.storage.is_async() && self.get_stored_swap_async(&id).await?.is_none()
        {
            // A server snapshot cannot tell whether this wallet submitted funding
            // before the original local journal was lost.
            metadata.evm_fund_started = Some(true);
        }
        self.persist_swap_with_metadata(index, response, metadata)
            .await?;
        if journal_unknown && evm_source && self.storage.synchronous()?.get_swap(&id)?.is_none() {
            // This store keeps no journal, so a funding sent before a restart or by
            // another Client is invisible here. Treat it as unresolved, not absent.
            self.process_records.update_metadata(
                &id,
                SwapMetadata {
                    evm_fund_started: Some(true),
                    ..Default::default()
                },
            )?;
        }
        Ok(())
    }

    pub(super) async fn persist_swap_with_metadata(
        &self,
        index: u32,
        response: GetSwapResponse,
        mut metadata: SwapMetadata,
    ) -> Result<()> {
        let address = match &response {
            GetSwapResponse::EvmToBitcoin(r) => Some(&r.client_evm_address),
            GetSwapResponse::EvmToArkade(r) => Some(&r.client_evm_address),
            GetSwapResponse::EvmToLightning(r) => Some(&r.client_evm_address),
            GetSwapResponse::BitcoinToEvm(r) => Some(&r.client_evm_address),
            GetSwapResponse::ArkadeToEvm(r) => Some(&r.client_evm_address),
            GetSwapResponse::LightningToEvm(r) => Some(&r.client_evm_address),
            GetSwapResponse::SparkToEvm(r) => Some(&r.client_evm_address),
            _ => None,
        };
        let evm_key_source = address
            .map(|address| -> Result<EvmKeySource> {
                let signer = self.signer.as_ref().ok_or_else(|| {
                    Error::InvalidSigner("persisting EVM ownership requires a signer".into())
                })?;
                if signer
                    .derive_evm_key(index)?
                    .address
                    .eq_ignore_ascii_case(address)
                {
                    Ok(EvmKeySource::RustPerSwap)
                } else if signer
                    .derive_wallet_evm_key()?
                    .address
                    .eq_ignore_ascii_case(address)
                {
                    Ok(EvmKeySource::Bip44Wallet)
                } else if signer
                    .derive_legacy_evm_key(index)?
                    .address
                    .eq_ignore_ascii_case(address)
                {
                    Ok(EvmKeySource::LegacySwapKey)
                } else {
                    Ok(EvmKeySource::External {
                        address: address.clone(),
                    })
                }
            })
            .transpose()?;
        metadata.evm_key_source = evm_key_source;
        let record = StoredSwap::new(index, response, metadata)?;
        if self.storage.is_async() {
            return self.storage.store_swap(record).await;
        }
        self.storage.store_swap(record.clone()).await?;
        if self
            .storage
            .synchronous()?
            .get_swap(record.response.id())?
            .is_none()
        {
            self.process_records.store_swap(record)?;
        }
        Ok(())
    }
}
