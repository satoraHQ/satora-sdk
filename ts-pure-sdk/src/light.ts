/**
 * Token, address and version helpers without the client and its chain
 * libraries, for code that must load before (or without) the full SDK.
 */
export type { TokenId, TokenInfo } from "./api/client.js";
export { CCTP_DOMAINS, USDC_ADDRESSES } from "./cctp/constants.js";
export { isValidSolanaAddress } from "./cctp/utils.js";
export { PROTOCOL_HEADERS } from "./protocol.js";
export * from "./tokens.js";
export type { Chain } from "./types/chain.js";
export { isValidTronAddress } from "./usdt0-bridge/tron.js";
export { CLIENT_AGENT, SDK_COMMIT_HASH, SDK_VERSION } from "./version.js";
