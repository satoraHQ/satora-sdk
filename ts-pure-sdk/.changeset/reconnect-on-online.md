---
"@lendasat/lendaswap-sdk-pure": patch
---

The swap status WebSocket reconnects as soon as the browser is back online or
the page becomes visible again, instead of waiting out a backoff of up to 30s.
It also resubscribes in frames of at most 64 ids: the server refused a larger
frame, so a client watching more swaps than that received no updates.
