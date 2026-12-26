# Engineering reference

Start with the [product model](product-model.md) for the boundaries between the index, domain
data, analytics, applications and services. The [product guide](products/index.md) explains
the user journey. Use this directory to find the rule behind a step and the code that owns it.
Check [release scope](scope.md) before treating an implemented capability as publicly available.

## Index & Analytics

**Does this need a new type, a relationship or an occurrence?**

[Shared index](architecture.md#reusing-the-common-index), [editing](catalogue-editing.md), [Subject pages](subject-pages.md) · [Definitions](../packages/definitions/README.md), [Semantic](../services/kernel/src/semantic/README.md)

**What does a reader see after a correction?**

[Review and adoption](import-review.md), [viewer actions](viewer-actions.md) · [Importer](../services/importer/README.md), [correction recovery](../apps/web/src/features/catalogue/correction-recovery.md)

**What does a count or comparison cover?**

[Index & Analytics](entity-analysis.md), [filtered lists](filtered-lists.md), [Benchmarks](benchmarks.md) · [Collection comparison](../apps/web/src/library/collection-comparison/README.md), [operational insights](../apps/web/src/insights/README.md)

**What does this query include?**

[Search](search/README.md), [Books](book-discovery.md), [SEO](seo.md) · [Search reader](../apps/web/src/search/README.md), [execution](../services/kernel/src/search/README.md)

**Which view belongs to a community?**

[Zones](zones.md), [membership](zone-membership.md), [sections](zone-sections.md), [feeds](feeds.md) · [Communities](../services/kernel/src/community/README.md), [Realm menus](../apps/web/src/community/realm-catalogue-navigation.md)

**Which map should host a location?**

[Geo](geo.md), [spatial annotations](geo-spatial-annotations.md), [Atlas](atlas.md) · [Geography](../apps/web/src/features/geography/README.md), [maps in Posts](../apps/web/src/threads/subject-boards/maps.md)

## Writing, reading and keeping a history

- **Books and Posts.** [Editor](editor.md), [source and desktop editing](editor-source-and-desktop.md),
  [templates](creation-templates.md), [emoji](emoji-packs.md), [Studio](../apps/web/src/studio/manuscript-workspace.md),
  [publication and reading](../services/kernel/src/content/hosted-chapters.md) and [content](../services/kernel/src/content/README.md).
- **Research.** [Knowledge workspaces](knowledge-workspaces.md), [acceptance](knowledge-workspaces-acceptance.md),
  [Conversations](conversations.md) and [agent examples](../examples/agents/README.md).
- **Private and shared records.** [Library and Collections](library/README.md), [progress and statistics](library/consumption-statistics.md),
  [time spent](library/footprint.md), [ratings](../services/kernel/src/rating/README.md)
  and [messaging](../apps/web/src/messaging/README.md).
- **Accounts and access.** [Accounts](accounts.md), [resource names](paths.md),
  [deletion and restore](deletion.md), [Access](../services/kernel/src/access/README.md) and [Auth](../services/auth/README.md).

## Applications and distribution

- **Clients.** [Main site](../apps/web/README.md), [Desktop](../apps/desktop/README.md),
  [Mobile](../apps/mobile/README.md), [Browser and Connect](browser.md), [Scripts](../apps/browser-scripts/README.md)
  and [Vault](vault.md).
- **Games and packages.** [Launcher](launcher.md), [extension SDK](launcher/extension-sdk.md),
  [game packs](launcher/game-packs.md) and [package resolution](../packages/distribution/README.md).
- **Ownership and trading.** [Commerce](commerce.md), [module boundaries](commerce-modules.md),
  [asset library](asset-library.md), [inventory](inventory.md), [shop](asset-shop.md) and [economy](economy.md).

## Engineering and evidence

Choose a [product area](areas/README.md) for the acceptance criteria, then follow
[architecture](architecture.md), [service boundaries](architecture/services.md),
[module enforcement](architecture/README.md) and the
[development workflow](development/README.md). [Local setup](development/local-stack.md),
[interface design](development/feature-design.md), [shared UI](../packages/ui/README.md),
[verification](development/verification.md) and [release](development/release.md) each have a separate owner.

[Research](research/README.md), [interface studies](../ref/README.md), [reference implementations](reference-code.md)
and [performance investigations](development/performance/README.md) show how decisions were reached.
Open the research directory to filter by topic or decision. Follow the owner link to check which findings
became part of a contract. The performance directory keeps measurements separate from current capacity requirements.
