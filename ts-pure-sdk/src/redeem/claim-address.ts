/**
 * A swap's claim must come from its recorded claim address, and no key of
 * this wallet controls that address. Retrying cannot help: the owner of the
 * address has to sign the claim.
 */
export class ClaimAddressNotControlledError extends Error {
  constructor(
    readonly swapId: string,
    readonly claimAddress: string | undefined,
  ) {
    super(
      `Swap ${swapId} can only be claimed by ${claimAddress ?? "an unrecorded address"}, which no key of this wallet controls. The owner of that address has to sign the claim.`,
    );
    this.name = "ClaimAddressNotControlledError";
  }
}
