/**
 * Compile-time guard: the wrapper {@link Client} must expose every public
 * method of the legacy client it replaces, so a method added to the pure SDK
 * cannot ship without a delegator here. If this fails to type-check, add the
 * listed method(s) to `client.ts`.
 */
import type { Client as LegacyClient } from "@lendasat/lendaswap-sdk-pure";
import type { Client } from "./client.js";

type MissingFromWrapper = Exclude<keyof LegacyClient, keyof Client>;

export const legacySurfaceCovered: [MissingFromWrapper] extends [never]
  ? true
  : MissingFromWrapper = true;
