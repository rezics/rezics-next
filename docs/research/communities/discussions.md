# Which discussion belongs to a work?

[Current contract](../../products/community/posts.md)

Compare the relationship between a work, its discussion, the individual post and the community that can moderate it.

## Primary evidence and decision

- Discourse exposes reply targets in
  [`app/serializers/post_serializer.rb`](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/serializers/post_serializer.rb).
  Its [`app/controllers/posts_controller.rb`](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/controllers/posts_controller.rb)
  separates history visibility, deletion and recovery; `lib/post_revisor.rb` checks the expected body under a lock.
  Adopt explicit reply context and conflict-aware edits; retain REZICS's immutable revisions rather than Discourse's
  configurable revision/grace-period behavior.
- [RFC 8785 §3.1](https://www.rfc-editor.org/rfc/rfc8785.html#section-3.1) preserves string data during
  canonicalization. [SPDX](https://spdx.github.io/spdx-spec/v3.0.1/annexes/spdx-license-expressions/)
  distinguishes listed identifiers and local licence references. Recommendation: preserve authored text and the
  recorded licence through edits; keep Content's existing identifier/`LicenseRef` subset, without a relicensing UI.
- [ActivityPub §6.4](https://www.w3.org/TR/activitypub/#delete-activity-outbox) permits tombstones in references
  and absence responses. Adopted [deletion](../../capabilities/accounts/deletion.md), retention and disclosure policy wins: retain the
  30-day author undo window, immediate account-erasure rules and existing status codes. Federation stays outside this work.

The shared pattern is stable reply/revision identity with separately controlled availability. Applying it costs
some reply/provenance UI and bounded reference resolution; it requires neither an unbounded reply tree nor another
content authority. Standards identify useful patterns, not a new REZICS permission or retention policy.
