---
"@lendasat/lendaswap-sdk-pure": patch
---

`recoverSwaps` derives the keys of each stored swap that could lend its EVM
account once per pass, instead of once per swap looking for an account. Its
key derivations now grow with the number of stored swaps rather than its
square, so restoring a wallet with hundreds of old gasless swaps no longer
blocks the browser for minutes. Recovered swaps are unchanged.
