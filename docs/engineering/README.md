# Engineering reference

Start with the [product model](../products/model.md) for the boundaries between the index, domain
data, analytics, applications and services. Use the [module map](../architecture/README.md) to
find the code owner. Use the [product map](../products/README.md) to reproduce a journey.
Check [release scope](../products/scope.md) before treating an implemented capability as publicly available.
For supported programmatic entry points and their access requirements, see [agent-native products](../architecture/agent-native.md#find-an-entry-point).

The [source reference](reference-code.md) indexes upstream implementations. The website also lists
module guides from the source tree below the article.

## Trace a complete operation

Start from the person and the action. Find the contract below or use
`bun run guide --path <file>` from the repository. Check the
[first case beyond one step](../architecture/scale.md#bounded-operations), then
[trace its cost](../areas/performance/operations.md) and [verify the outcome](../areas/README.md).
Use [large-data acceptance](../areas/performance.md#large-data-acceptance) for capacity claims.

## Index & Analytics

**Does this need a new type, a relationship or an occurrence?**

[Relationships and context](../capabilities/catalogue/relationship-model.md), [shared index](../architecture/scale.md#reusing-the-common-index), [editing](../capabilities/catalogue/catalogue-editing.md), [Subject pages](../capabilities/catalogue/subject-pages.md) · [Definitions](../../packages/definitions/README.md), [Semantic](../../services/kernel/src/semantic/README.md)

**What does a reader see after a correction?**

[Review and adoption](../capabilities/catalogue/import-review.md), [viewer actions](../capabilities/catalogue/viewer-actions.md) · [Importer](../../services/importer/README.md), [correction recovery](../../apps/web/src/features/catalogue/correction-recovery.md)

**What does a count or comparison cover?**

[Index & Analytics](../capabilities/catalogue/entity-analysis.md), [filtered lists](../capabilities/search/filtered-lists.md), [Benchmarks](../capabilities/benchmarks.md) · [Collection comparison](../../apps/web/src/library/collections/collection-comparison/README.md), [operational insights](../../apps/web/src/insights/README.md)

**What does this query include?**

- Find a work, edition or chapter through [Search](../capabilities/search/README.md), [Books](../capabilities/catalogue/book-discovery.md)
  or [SEO](../capabilities/search/seo.md). Trace the [Web reader](../../apps/web/src/search/README.md) and
  [Kernel execution](../../services/kernel/src/search/README.md).
- Find a [public Collection](../../services/kernel/src/search/collection-discovery.md),
  [browse its members](../capabilities/library/collection-presentation.md) or
  [search inside it as a guest](../capabilities/search/sources.md#search-within-one-collection).
  Compare the [matching visit](../areas/search.capabilities.md#guest-collection-search)
  with the [cost of the complete search](../capabilities/search/filtered-list-cost.md#complete-collection-visits).

**Which view belongs to a community?**

[Classify discussions](../capabilities/community/realm-classification.md) · [Compare editorial choices](../capabilities/catalogue/context.md) ·
[Identify the rating population](../capabilities/catalogue/scores.md#which-book-rating-changes)

[Zones](../capabilities/zones/README.md), [membership](../capabilities/zones/zone-membership.md), [sections](../capabilities/zones/zone-sections.md), [feeds](../capabilities/community/feeds.md) · [Communities](../../services/kernel/src/community/README.md), [Realm menus](../../apps/web/src/community/realm-catalogue-navigation.md)

**Which map should host a location?**

[Geo](../capabilities/places/geo.md), [spatial annotations](../capabilities/places/geo-spatial-annotations.md), [Atlas](../capabilities/places/atlas.md) · [Geography](../../apps/web/src/features/geography/README.md), [maps in Posts](../../apps/web/src/threads/subject-boards/maps.md)

## Writing, reading and keeping a history

- **Books and Posts.** [Editor](../capabilities/creation/editor.md), [source and desktop editing](../capabilities/creation/editor-source-and-desktop.md),
  [templates](../capabilities/creation/creation-templates.md), [emoji](../capabilities/creation/emoji-packs.md), [Studio](../../apps/web/src/studio/manuscript-workspace.md),
  [publication and reading](../../services/kernel/src/content/hosted-chapters.md) and [content](../../services/kernel/src/content/README.md).
- **Research.** [Knowledge workspaces](../capabilities/knowledge/README.md), [acceptance](../capabilities/knowledge/knowledge-workspaces-acceptance.md),
  [Conversations](../capabilities/knowledge/conversations.md) and [agent examples](../../examples/agents/README.md).
- **Private and shared records.** [Library and Collections](../capabilities/library/README.md), [progress and statistics](../capabilities/library/consumption-statistics.md),
  [time spent](../capabilities/library/footprint.md), [ratings](../../services/kernel/src/rating/README.md)
  and [messaging](../../apps/web/src/messaging/README.md).
- **Accounts and access.** [Accounts](../capabilities/accounts/README.md), [resource names](../capabilities/accounts/paths.md),
  [deletion and restore](../capabilities/accounts/deletion.md), [Access](../../services/kernel/src/access/README.md) and [Auth](../../services/auth/README.md).

## Applications and distribution

- **Clients.** [Main site](../../apps/web/README.md), [Desktop](../../apps/desktop/README.md),
  [Mobile](../../apps/mobile/README.md), [Browser and Connect](../capabilities/browser.md), [Scripts](../../apps/browser-scripts/README.md)
  and [Vault](../capabilities/vault.md).
- **Desktop resources, games and packages.** [REZICS Library](../../apps/library/README.md), [Launcher](../capabilities/launcher/README.md), [extension SDK](../capabilities/launcher/extension-sdk.md),
  [game packs](../capabilities/launcher/game-packs.md) and [package resolution](../../packages/distribution/README.md).
- **Ownership and trading.** [Commerce](../capabilities/economy/commerce.md), [module boundaries](../capabilities/economy/commerce-modules.md),
  [asset library](../capabilities/library/asset-library.md), [inventory](../capabilities/economy/inventory.md), [shop](../capabilities/economy/asset-shop.md) and [economy](../capabilities/economy/README.md).

## Engineering and evidence

Choose a [product area](../areas/README.md) for the acceptance criteria, then follow
[architecture](../architecture/scale.md), [service boundaries](../architecture/services.md),
[module enforcement](../architecture/README.md) and the
[development workflow](../development/README.md). [Local setup](../development/local-stack.md),
[interface design](../design/README.md), [shared UI](../../packages/ui/README.md),
[verification](../development/verification.md) and [release](../operations/release.md) each have a separate owner.

[Research](../research/README.md), [interface studies](../../ref/README.md), [reference implementations](reference-code.md)
and [performance investigations](../development/performance/README.md) show how decisions were reached.
Filter studies by subject and follow **Current contract** to see the rule each one informs.
The performance guides describe how to measure a workload and who sets the capacity requirement.
