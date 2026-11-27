# Composed sections

[Zones](zones.md) own the page, admission and route. [Filtered lists](filtered-lists.md) own indexed
population and continuation. A section is an authored block or a projection of an admitted list;
it is not a Zone type, discovery engine or new search authority.

## What determines the title

- **Editorial sections** use a localized title map supplied by their author. Give the section and
  destination stable keys independently of text, language and display order.
- **Taxonomy or collection sections** use the authoritative label of the selected category, tag,
  Collection or type, with an optional translated title override. Select by identity, not label;
  never use a free-text heading as the filter. Generated sections use the eligibility and bounded
  buckets of the same authorized catalogue query, not a scan or totals inferred from a preview.
- **Time/ranking sections** get a translated message template, bound to the declared metric and
  window: e.g. “New this week” only when the date filter and reporting timezone match. A personal
  group is not necessarily a trending group. Do not generate titles with a model at request time.

All human-facing fields use native localization: map for authored copy and catalogue labels,
message templates for product UI, the usual language fallback when a translation is absent.
A title override cannot change membership, ordering or permission. Renaming or translating a
heading must not change the link, route, query, section ID or cursor.

## Preview and continuation

A curated Explore section builds a short view and routes to its separate configured page with a
standard `Section` block. Its localized title and child content can be edited; the optional
`moreRoute` selector works only under a host that can resolve the exact currently disclosed
destination. The Zone host resolves it with the same ID and locale, drops it if no longer
disclosed, and supplies no data or access by doing so.

For source-backed lists, the existing `TypeList` carries its title, list ID and actual predicate.
Keep preview, “See all”, and in-list continuation on that exact list, not the generic directory or
implicit Global. Preview limits presentation, not membership. Use “See all” to open the stable full
list and “More” on a ranked list only when the owner proves continuation. Do not show ranking claims
or fake totals when evidence is unavailable. Different sibling lists do not share cursors. A Book
Zone can curate “Mystery”, resolve a category's actual label, or offer a true date-based “New this
week” section without changing the component. The list predicates must account for the chosen title
and respect the existing source gate on all paths.

## Public palette and private extensions

Public users compose a released palette, not executable files: layout (Section, Stack, Columns),
localized text and links, media and list blocks already supported by the owner, then reviewed
cards, tabbed sections and optional Carousel as the primitives are qualified. Reuse shared
shadcn variants and tokens. A component being present in the UI library does not automatically make
it embeddable on an authored page. Define safe props, slots, accessibility, rendering fallback and
read dependencies for each applicable primitive. Nothing in this decision opens gated data sources.

Official internal previews can use first-party React/JSX and imports directly in code-owned stories,
routes or isolated preview builds. That is an optional path for trusted Rezics-published code, not
an input accepted by the public document API. A second internal path is a build-time registry of
named, versioned components with statically enumerated import loaders. These two paths can develop
independently: prototype freely in the official preview, then promote suitable blocks into the
released palette with stable props, localization, admission and failure behavior. Public launch
does not include a JavaScript field, arbitrary imports, remote module URLs or a plugin API.

Give dynamic components a stable server-rendered fallback; hydrate only when present, with large
optional client chunks kept out of ordinary routes and the editor kept out of public readers.
Data-bearing components declare their reads for owner admission and use the resulting slots rather
than fetching arbitrary endpoints from props.
