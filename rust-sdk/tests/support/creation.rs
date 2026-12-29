//! Swap creation fixtures shared by the readiness and Bitcoin creation tests.
use lendaswap_sdk::Signer;
use serde_json::Value;
use serde_json::json;

pub const MNEMONIC: &str =
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

pub fn fixture(direction: &str) -> Value {
    let fixtures: Value =
        serde_json::from_str(include_str!("../fixtures/swap-responses.json")).unwrap();
    fixtures[direction].clone()
}

/// A Bitcoin→Arkade or Bitcoin→EVM creation response whose HTLC the client's keys
/// at `key_index` rebuild, as creation requires.
pub fn bitcoin_htlc_response(direction: &str, key_index: u32) -> Value {
    use bitcoin::hashes::Hash;
    use bitcoin::hashes::hash160;
    use bitcoin::secp256k1::PublicKey;
    let signer = Signer::from_mnemonic(MNEMONIC).unwrap();
    let params = signer.derive_swap_params(key_index).unwrap();
    let server =
        PublicKey::from_slice(&signer.derive_swap_params(999).unwrap().public_key).unwrap();
    let htlc = lendaswap_sdk::bitcoin::BitcoinHtlc {
        network: bitcoin::Network::Regtest,
        hash_lock: hash160::Hash::hash(&params.preimage).to_byte_array(),
        claimer: server.x_only_public_key().0,
        refunder: PublicKey::from_slice(&params.public_key)
            .unwrap()
            .x_only_public_key()
            .0,
        refund_locktime: 1,
        script_version: 1,
    };
    let (hash_lock, server_pk) = match direction {
        "btc_to_arkade" => ("hash_lock", "server_vhtlc_pk"),
        _ => ("btc_hash_lock", "btc_server_pk"),
    };
    let mut response = fixture(direction);
    response[hash_lock] = json!(hex::encode(htlc.hash_lock));
    response[server_pk] = json!(server.to_string());
    response["btc_htlc_address"] = json!(htlc.address().unwrap().to_string());
    response
}
