# What belongs on a community card?

[Current contract](../../products/community/realms.md)

Compare the metadata community tools expose before someone joins. These records inform the [Realm guide](../../products/community/realms.md).

## Primary evidence

- **Lemmy**, commit `1cc23de9ec0baf13dc4f02c47f6722985c0c60d3`, AGPL-3.0
  ([manifest](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/Cargo.toml),
  [licence](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/LICENSE)).
  [Community storage](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/crates/db_schema/src/source/community.rs)
  separates title, short summary, sidebar, icon/banner, subscribers and activity figures.
  [Community uploads](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/crates/routes/src/images/upload.rs)
  authorize against the community before changing its images.
  [Subscriber triggers](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/crates/diesel_utils/replaceable_schema/triggers.sql)
  derive deltas from actual follow changes; [views](https://github.com/LemmyNet/lemmy/blob/1cc23de9ec0baf13dc4f02c47f6722985c0c60d3/crates/db_views/community/src/impls.rs)
  filter visibility/removal. Follow totals are evidence for incremental maintenance, not REZICS membership semantics.
  Official [user documentation](https://join-lemmy.org/docs/users/01-getting-started.html) places rules beside subscribing.
- **Discourse**, commit `589325e2b8466178ee83acac9ec411de555a0093`, GPL-2.0-or-later
  ([licensing declaration](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/README.md),
  [licence](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/LICENSE.txt)).
  [Category](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/models/category.rb)
  owns uploaded logo/background references and links its description to a real topic/first post and revisions.
  [Group](https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/models/group.rb)
  maintains a separate user count and repairs it with a membership tally. That recount strategy is unsuitable for
  a bounded native request. Shared pattern: container-owned optional presentation, real editorial content and
  source-derived statistics; disagreement: Markdown sidebar versus topic-backed description. Adopt the latter
  storage pattern using existing REZICS posts, and incremental statistics using Realm membership.

Reused caches: `.reference/content-moderation-appeals/lemmy/` and
`.reference/partitioned-sitemap-feeds/discourse/` in the main checkout. Paths in the links above are the inspected
source paths; sparse files were read with `git show`, without installing, building or running either project.
