# Subject page composition

Start with the [Subject page contract](../../../../../docs/capabilities/catalogue/overview.md)
and [page model](page-model.ts). The page brings together released facts, community
contributions and private reader controls. Each operation still belongs to its source.

| Decision | Guide | First implementation to inspect |
| --- | --- | --- |
| What belongs on Overview, Reviews or in a purchase slot? | [Overview and actions](overview.md) | [Overview](overview.tsx), [purchase channels](subject-purchase-channels.ts) |
| Which page, reader and session can display a result? | [Visits and composition](visits.md) | [Visit identity](candidate-reading-application.ts), [host](visit-host-port.ts) |
| How does More advance one planned list? | [Configured lists](lists.md) | [Catalogue list context](catalogue-list-context/README.md) |
| Can a card show a score, reply action, author or image? | [Community cards](community.md) | [Projection](subject-community-card.ts), [window](subject-community-window.ts) |
| How does a type change the reading order? | [Work and recording readers](work-readers.md) | [Work characters](character-directory/read.ts), [Game overview](game-overview.ts) |
| What survives a grouped relation visit and return? | [Work relationships](relationships.md) | [Graph browser](graph-browser/README.md) |

## Bounded page experience

A page supplies recognizable item identity, context, current viewer state and applicable actions together, so a
person can act deliberately and recover truthfully. Shared controls alone do not complete an experience without
page interaction state. Keep bounded public responses distinct from private overlays; missing producers, dropped
admitted fields and deliberately withheld fields require different remedies. Per-row point reads, invented zeros,
synthetic revisions, browser registries and client candidate scans do not supply missing page capabilities.

For a new read, identify the owning operation, derive its cost and measure it
at three scales. Check the default route with actual reader permissions.
A prepared story, a native result and a reviewed page establish different things.

## Related readers

Follow the owning component for [recipe publication](recipe-publication/README.md),
[asset comparison](asset-version-comparison.md),
[quotations](quotation-reading/README.md), [source concepts](source-concept-reading/README.md),
[producer history](producer-history-reading/README.md) or
[draft preview](draft-preview-review/README.md).
