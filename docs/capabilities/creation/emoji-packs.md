# Custom emoji and sticker packs

**Deferred and closed to the public.** The shared Unicode emoji and built-in icon pickers are independent.
This boundary does not enable a custom pack API, upload flow, package publication or ordinary-user discovery.

## Reference and boundary

[Telegram custom emoji](https://core.telegram.org/api/custom-emoji) separates the inline entity, stable artwork ID
and ordinary emoji fallback from the pack. [Telegram stickers](https://core.telegram.org/api/stickers) covers
installation, management, suggestion and discovery. [Telegram Bot Features](https://core.telegram.org/bots/features)
describes creator operations and keywords. These are interaction and data-model references, not requirements to
copy Telegram's wire protocol, pricing or permissions. Regular stickers and inline emoji are distinct item kinds.

Keep two owners separate:

- **Rezics catalogue and search** own informational pack records and their authorized index projection: stable
  pack identity and kind, title, creator, localized description/keywords, and safe cover or preview metadata. Index
  visibility is an independent decision. A private pack must not leak via search hits, suggestions, facets,
  counts, cached previews or the existence of its ID.
- **Pack service** owns pack editions, item identity and order, asset admission, palette membership, current
  resolution, rights and removal. Its interface does not rely on search for authorization or bytes. Keep the
  module boundary portable so it can become a separate service without rewriting messages or catalogue IDs.

## Deferred private candidate

Use separate typed message representations for the two item kinds, through the existing message extension
mechanism once its exact admission and serialization are verified. An inline custom emoji carries a stable item
identity and a valid Unicode fallback. A sticker is a standalone visual message item with a stable sticker ID
and readable fallback or alt text; it is not substituted for a Unicode grapheme. Reject use of one kind in the
other slot. Share installed palette, membership, indexing and asset resolution where their contracts agree.
Display and access are checked at resolve time; a missing, removed or withheld item shows its safe fallback or
an unavailable placeholder without revealing why.
Start with static assets. Version items so a creator cannot silently replace the meaning of an already sent
message. Do not authorize asset access through a pack title, a search result, a stale membership record or a URL
supplied by the sender. Apply owner-approved media validation and size/animation limits; never execute an
uploaded payload and never include private media in a public projection. Only then consider animated variants
and reduced-motion fallback.

For the smallest internal witness use two users and one example pack of each kind. Author each pack, project only
authorized metadata, find it by name and keyword, and add it to a private palette. Insert one inline emoji and send
one standalone sticker; batch-resolve the admitted asset references without confusing item kinds. Withdraw the item
or access and verify Unicode or sticker placeholder fallback and index removal without touching the original message.
Compare an ungranted user and an unrelated pack. No external visibility, unsafe hotlinking,
monetization or deployment split is necessary for this witness.
