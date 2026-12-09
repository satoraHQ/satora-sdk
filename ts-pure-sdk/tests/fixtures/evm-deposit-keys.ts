// biome-ignore lint/correctness/useImportExtensions: a JSON module keeps its extension
import vectors from "../../../fixtures/evm-deposit-keys.json";

/**
 * EVM deposit accounts derived from one seed, shared with the Rust SDK's
 * signer tests so both SDKs check their own derivation against the same bytes.
 */
export default vectors;
