# Shared capabilities

Start here when a [product](../products/README.md) needs a decision another product may already make.
The links lead to the contract for that decision. Use [Engineering](../engineering/README.md) to find
a caller and [area briefs](../areas/README.md) to find the case that would disprove it.

| Question | Owner | Check the boundary |
| --- | --- | --- |
| Who is acting, and which resource do they mean? | [Accounts](accounts/README.md), [Paths](accounts/paths.md) | A name or a link grants no permission. |
| What is the work, edition or release? | [Catalogue](catalogue/README.md), [relationships](catalogue/relationship-model.md) | [Corrections and source review](catalogue/import-review.md) need the exact target. |
| Which version of a video can play here? | [Video](creation/video.md), [gallery](catalogue/media.md#follow-a-gallery-link) | Check the work, exact appearance, cut and current source separately. |
| Which entries can the reader find? | [Search](search/README.md), [filters](search/filtered-lists.md), [SEO](search/seo.md) | A known link can work while discovery stays closed. |
| Which comparison is meaningful? | [Analysis](catalogue/entity-analysis.md), [benchmarks](benchmarks.md) | Match population, method and release before comparing reported values. |
| Who determines a site's navigation and selection? | [Zones](zones/README.md), [community and feeds](community/README.md) | Separate source permission from site access and group membership. |
| What should follow a reader? | [Library](library/README.md), [collections](library/collections.md), [history](library/consumption-history.md) | A reading position, a wish and a loan identify different things. |
| What can an author publish? | [Creation](creation/README.md), [knowledge](knowledge/README.md) | Identify the selected revision and audience. |
| Which location or time applies? | [Places and maps](places/README.md), [Openings](openings.md) | A location, request and confirmed booking have different lifetimes. |
| Who can use, transfer or sell a file? | [Asset workspaces](library/asset-library.md), [Commerce](economy/commerce.md), [Economy](economy/README.md) | A personal record, seat, entitlement and issued unit are independent. |
| What stays on a device? | [Browser](browser.md), [REZICS Library](../architecture/library.md), [Launcher](launcher/README.md), [Vault](vault.md) | Check local custody, recovery and any separate sync grant. |
| What can an assistant do? | [Agent entry points](../architecture/agent-native.md#find-an-entry-point), [model assistance](knowledge/ai.md) | Keep the same actor and authority when the caller changes. |

[Public scope](../products/scope.md) governs each use. A reusable capability may serve both an admitted journey and a closed one.
