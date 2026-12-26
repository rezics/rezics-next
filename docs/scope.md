# First public scope

REZICS aims to bring [all knowledge](README.md#why-rezics-exists) together and
[provide the works](README.md#providing-the-works). The first release focuses on books and
hosted novels. Readers can discover a book, read an available chapter in REZICS and return
to the same work from their Library. [Gamebooks](products/applications/reader.md#play-an-interactive-book)
also support choices, saved routes and free chapter reading within the same Book. Interactive film
and visual novel production are outside this release.
The [system inventory](research/system-inventory.md) records the evidence. The [area briefs](areas/README.md)
identify the owners and acceptance criteria.

## What a release promises

Keep three questions separate when planning or reviewing a feature.

1. **What can the engine express?** Design [shared capabilities](architecture.md#reusing-the-common-index)
   across kinds. A new definition or a working API can demonstrate reuse before a dedicated interface exists.
2. **What can someone do today?** Name the supported target, action and entry point. Verify the whole
   promised task there. Record incomplete paths and usability issues separately from missing engine support.
3. **What is public?** The [table below](#public-systems) and platform grants determine which parts
   open to whom. A successful experiment grants no access.

For example, books and software can share a distribution property while public catalogue discovery
starts with books, series and editions. Each public path must meet its stated acceptance, including
correct results, access, withdrawal and recovery. A future use of the same property can wait.

Keep improving REZICS after launch. Observe where people struggle and weigh their feedback alongside
operating costs. A later release can refine the same task or bring it to another kind of information.
Reuse the shared capability, update its owner contract and verify the new outcome.

**Closed; inactive by default** marks every system or portion kept behind platform grants. It is excluded from
the first public release and receives no proactive research, implementation, polishing, acceptance expansion or
activation unless the maintainer explicitly requests that work. Existing code, an existing checklist or an
unfinished contract does not authorize continuation. Other owners apply the same status to dependent work;
released portions of a mixed system retain their own scope. Opening a gate requires a separate explicit decision.

## Standalone deployment

[Account](accounts.md) can launch before Main. The [hosted Vault beta](vault.md) is restricted to direct
Global grants. Deploying either product does not open Main or qualify the first public catalogue.
[Independent deployment](development/release.md#independent-product-deployment) records each installed revision.

## Release sequence

1. Verify backend startup, migrations and critical native API paths. Prepare representative first-public data in
   one retained environment using approved catalogue contributions and development fixtures. Confirm the environment
   serves the resulting catalogue.
2. Use that environment for browser verification and visual fixes. Recheck affected pages against the same data.
   The [Web qualification rules](development/verification.md#web-release-qualification) own check selection.
3. Pin the resulting candidate and complete [release qualification](development/release.md), including verified publication.
   Target two hours from the start of this closeout. Data preparation, browser review and its fixes belong to
   the preceding phases.

## Zone and Realm directories

The maintainer retired the combined Explore example from active product development. Keep the
[historical prototype](research/zone-explore.md) and its review evidence, but do not expand,
qualify or promote it. This does not retire the book catalogue, ordinary Zone pages and back
navigation, Realm community pages, or the shared search entry point.

The [catalogue Zone](zones.md#public-directory) and Browse by type link to independent destinations. It carries no combined inventory.
A discovery home helps readers choose a destination. Its full catalogue retains filters and page position.
Use owner-provided data for a **Zone directory** for
discoverable published Zones, and a **Realm directory** for discoverable Realm communities.
Reuse each owner's native visibility and continuation, and use the common Web shell, components
and localization. A directory entry confers no membership or source access. The Zone directory
does not mount closed Zone sources. Do not combine the inventories, duplicate a search box,
or use fictional review entries as live data. Scope and release admission remain separate.

## Public systems

A shared engineering owner does not couple two releases. The `commerce` owner maintains
both [Library](areas/library.md) and [Commerce](areas/commerce.md) modules. Personal copies,
progress and Collections can launch while checkout stays closed. A saved copy does not
establish entitlement to a protected file.

[Benchmark methods](products/knowledge/benchmarks.md) use the catalogue’s identity and
visibility rules. Listing a method makes no release commitment for reported scores, task
evaluation, Arena, Judgment or provider execution. Public availability for those tools
remains undecided.

| System                                                                                    | Owner                                                                | First public scope                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Book library and hosted novels                                                            | content, web; semantic (bibliography), Library   | In: book discovery, the book catalogue, personal Library, complete books and hosted-novel management, publication and reading are required at launch. Release requires both [Content native API acceptance](areas/content.md#acceptance) and [Web mounted author/reader acceptance](areas/web.md#acceptance).                                                                                                                                             |
| Subject pages, relations, editions and credits                                            | web                                                                  | In ([subject pages](subject-pages.md))                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Catalogue, editorial contributions, identity resolution, definitions and vertical editors | semantic                                                             | In: existing released catalogue profiles, common editors and ordinary contributions/readers; custom catalogue publication, advanced identity mutation, reviewed vocabulary seeds and measured-input expansion are **Closed; inactive by default** behind explicit platform grants                                                                                                                                                                                  |
| External catalogue contributions                                                          | imports and semantic (Source)                                        | In: on-demand acquisition, ordinary cited proposals and optional Source update reports. Provider adapters support expressly chosen jobs. Official bulk ingestion requires a separate access, rights and publication decision. Scheduling and synchronization are deferred to an independent Task Hub. Recipe contributions use definitions and editors, with licensed data where available.                                                               |
| Search, facets and discovery                                                              | search                                                               | In: current Book/Series/Edition discovery is required at launch. Other Search is **Closed; inactive by default** behind existing grants; advanced facets, scopes and rating sorts are in the second scope. Release still requires native privacy, physical, erasure and growth evidence.                                                                                                                                                                                      |
| [Geo](geo.md) | geo | **Closed; inactive by default**. Earth queries, source intake, location management, scoped composition, spatial annotations, and regional subscriptions use explicit account grants. |
| Library, Collections, progress and copies                                                 | [Library](areas/library.md), web                                               | In ([library and Collections](library/README.md)): profiles, labels, curated and built-in dynamic Collections; user-saved dynamic queries and importing a person's own list from VNDB, Bangumi, MyAnimeList and AniList exports (with export of their Library) are in the second scope                                                                                                                                                           |
| Ratings and reviews                                                                       | content                                                              | In; content publishes the bounded public aggregate of the Global standard question (privacy threshold, Bayesian prior from the same question and population) that search sorts by; Realm rating sorts are in the second scope, private Realm figures never enter the public index                                                                                                                                                                         |
| Posts, threads and boards                                                                 | content                                                              | In; pins, slow mode, watch, public Collections/reviews/Realms in discovery and a moderator workbench are in the second scope. Account mute/block remains deferred unless a later maintainer decision adopts it.                                                                                                                                                                                                                                           |
| Subject-connected knowledge workspaces                                                    | content (coordination), semantic, accounts, search, web, performance | In: [first-public knowledge loop](knowledge-workspaces.md#release-priorities), including private nested documents, shared Subject attachments, viewer-aware composition and selected public revisions with exact reuse. Local databases, rich math, team/realtime collaboration and computation follow in later versions. Opening requires the [native and browser acceptance](knowledge-workspaces-acceptance.md); the design is not shipped capability. |
| Articles, non-book hosted works and media                                                 | content                                                              | **Closed; inactive by default** behind platform grants                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Realms                                                                                    | content (accounts for membership and Access)                         | In                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Zones                                                                                     | semantic                                                             | In: configured static routed sites with no source reads; saved-scope/mounted-Collection unions, direct catalogue targets and retained preparation are **Closed; inactive by default** behind platform grants                                                                                                                                                                                                                                                       |
| Agents and public profiles                                                                | accounts                                                             | In (one agent, one page)                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Moderation, reports and appeals                                                           | content                                                              | In: reports and moderator resolution across owners; appeals minimal: each owner resolves appeals of its own sanctions, with a shared case reference and navigation, and no platform-wide adjudication                                                                                                                                                                                                                                                     |
| Notifications                                                                             | content; accounts for preferences                                    | In, minimal: in-app notices for replies, mentions and moderation outcomes, with per-kind preferences and send-time access checks; no email                                                                                                                                                                                                                                                                                                                |
| [Site Messaging](areas/messaging.md) | messaging | **Closed; inactive by default** behind individual platform grants |
| Follows                                                                                   | accounts, Library                                                    | In: follow edges; follower counts visible to their owner only                                                                                                                                                                                                                                                                                                                                                                                             |
| Feeds                                                                                     | content; web for the home page                                       | In: the home is one natively mixed stream of public discovery, the person's Following and Continue, bounded per request; kinds, Realms and Contexts select candidates and never render a section each. Following covers recent activity (30 days or 2,000 references per person) and links to each source's full history; no archive. Realms and Zones supply their own special homes                                                                     |
| Recommendations and rankings                                                              | web                                                                  | In: reader-directed [Feed tuning](feeds.md#choosing-a-feed-on-home) in the browser. Deferred: server-side personalised recommendations. Public discovery on the home and rankings use curated Collections, recency and content's public rating aggregate                                                                                                                                                                                                                                                                                                  |
| Commerce, offers and orders                                                       | commerce                                                             | **Closed; inactive by default**: all Commerce APIs and journeys, including offers, checkout, orders, entitlements, money, settlement and payouts; excluded from the first public release ([boundary](commerce.md#system-boundary-and-release-status))                                                                                                                                                                                                                                                                                                                                                                                            |
| [Inventory](inventory.md) | economy | Closed by default. Private holder directories for issued copies and explicitly classified ledger units. |
| [Economy](economy.md) | economy | Closed by default and outside first-public scope. Later implementation uses private, explicitly granted account APIs. |
| [Custom emoji and sticker packs](emoji-packs.md) | Deferred | **Closed; inactive by default**. Shared built-in emoji and icon pickers are separate. |
| Accounts, authentication, preferences and deletion                                        | accounts                                                             | In ([accounts](accounts.md))                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Sitemaps, metadata, sharing and SEO                                                       | web                                                                  | In ([SEO](seo.md))                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Partner API and external participation                                                    | none                                                                 | Deferred; Collection export as schema.org ItemList is part of Collections                                                                                                                                                                                                                                                                                                                                                                                 |

An In system has an owner who maintains its contract and dispatches in-scope work. Closed systems may retain an
owner and contracts without authorizing further work. Assign unowned deferred work when explicitly scheduled.
Change this table when the scope changes.
