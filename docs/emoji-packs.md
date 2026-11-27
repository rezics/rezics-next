# Custom emoji packs

**Deferred and closed to the public.** The shared Unicode emoji and built-in icon pickers are independent.
This boundary does not enable a custom pack API, upload flow, package publication or ordinary-user discovery.

## Reference and boundary

[Telegram custom emoji](https://core.telegram.org/api/custom-emoji) separates the inline entity, stable artwork ID
and ordinary emoji fallback from the pack. [Telegram stickers](https://core.telegram.org/api/stickers) covers
installation, management, suggestion and discovery. [Telegram Bot Features](https://core.telegram.org/bots/features)
describes creator operations and keywords. These are interaction and data-model references, not requirements to
copy Telegram's wire protocol, pricing or permissions.

Keep two owners separate:

- **Rezics catalogue and search** own informational pack records and their authorized index projection: stable
  pack identity, title, creator, localized description/keywords, and safe cover or preview metadata. Index
  visibility is an independent decision. A private pack must not leak via search hits, suggestions, facets,
  counts, cached previews or the existence of its ID.
- **Pack service** owns pack editions, item identity and order, asset admission, palette membership, current
  resolution, rights and removal. Its interface does not rely on search for authorization or bytes. Keep the
  module boundary portable so it can become a separate service without rewriting messages or catalogue IDs.

## Deferred private candidate

A custom emoji reference should carry a stable typed item identity and a valid Unicode fallback. Use the
existing message extension mechanism once its exact admission and serialization are verified. Display and access
are checked at resolve time; a missing, removed or withheld item displays the fallback without revealing why.
Start with static assets. Version items so a creator cannot silently replace the meaning of an already sent
message. Do not authorize asset access through a pack title, a search result, a stale membership record or a URL
supplied by the sender. Apply owner-approved media validation and size/animation limits; never execute an
uploaded payload and never include private media in a public projection. Only then consider animated variants
and reduced-motion fallback.

The smallest internal witness is one pack and two users: author a valid package, project only authorized metadata,
find it by name and keyword, add it to a private palette, insert one custom emoji and batch-resolve the same item
in a second message. Withdraw the item or access and verify Unicode fallback and index removal without touching
the original message. Compare an ungranted user and an unrelated pack. No external visibility, unsafe hotlinking,
monetization or deployment split is necessary for this witness.
