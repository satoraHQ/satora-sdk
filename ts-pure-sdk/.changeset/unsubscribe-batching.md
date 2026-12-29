---
"@lendasat/lendaswap-sdk-pure": patch
---

The swap status WebSocket unsubscribes in frames of at most 64 ids: the server
refused a larger frame, so the dropped swaps kept counting towards its limit of
256 subscriptions per connection.
