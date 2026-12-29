---
"@satora/swap": patch
---

Swap creation moves on to the next key index and retries when the server
answers 409 with code `user_id_in_use`, on every route. Arkade, Bitcoin and EVM
to Lightning keep the caller's invoice and change only the key index. A failed
create's error now carries the server's `status` and `code` as properties; its
message is unchanged.
