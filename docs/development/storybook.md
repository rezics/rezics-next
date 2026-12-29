# Storybook catalogue

- [Choose a story or a control](storybook/examples.md) for the decision under review.
- [Find and inspect a preview](storybook/preview.md), including local access for agents.
- [Publish Storybook](storybook/publication.md) or diagnose a duplicate component owner,
  missing asset or stale revision.

## Catalogue and ownership

See [sidebar organization](../../apps/web/.storybook/README.md#sidebar-organization) for browsing and display titles
and [source layout](../../apps/web/.storybook/README.md#source-layout) for story placement across Web, Auth, UI, Editor, REZICS Library, Vault and REZICS Browser.

Lead with a populated, ordinary visit in the real shell. Reuse recordings and contract-shaped fakes across the
journey. Vary records, images and relationships, including meaningful personal facts for signed-in readers.
Exercise the product's [information hierarchy](../design/README.md#information-placement) with rich input.
Keep fixture explanations in story docs. Give sparse, overflowing, unavailable and recovery outcomes their own
examples where they change the experience.

Name stories for persona and outcome. Add a page variant when the frame, access or journey changes. Use a
connected story without the shell for regional differences. Cover shared control states once at their owner.
Use the same story across viewport, theme and locale unless behavior or data differs. Reserve `play` for
necessary setup or a consequential outcome such as focus return or retry. Leave ordinary examples at rest
for visual review. [Test value](verification.md#test-value)

Regression stories carry the `!dev` tag. Use `exposure` for cross-cutting exposure views on their page.

The composed desktop manager starts with the addon panel closed. Use **Show addon panel** or
**Alt+A** to inspect Controls, Actions, Interactions or Accessibility. On a phone, use **Open addon panel**
in the bottom bar. Drag the sidebar divider to read longer names or give the preview more room.

Use the toolbar to review each canonical ID at `phone390` and `desktop1280`. Leave viewport, theme and locale
free for global controls in stories and the runner. Set project defaults in `initialGlobals`. Add a locale fixture
only for a distinct interaction or supplied data. Use Controls for layout options independent of width.
The canvas is white in light mode and black in dark mode. Shared application colors stay unchanged.
Legacy size links resolve to the same outcome with a toolbar selection. Keep size aliases out of the index.

Publish one URL per distinct outcome. Keep the recovered comparison at
`pages-library-collection-comparison--recovered-comparison` at both toolbar sizes. Preserve Current Book editor's
`pages-catalogue-book-and-book-series-work-editor--current-book` identity. The responsive navigation family uses
`patterns-shell-navigation`; product phone navigation and credential-device labels retain their semantic meaning.
An explicit sheet presentation is a component behavior fixture, independent of preview width. Shared `PageStory`
and `PatternStory` remain the production composition owners; story wrappers must inherit theme and available width.
Source identity coverage is in `apps/web/tests/storybook-identities.test.ts`; publication coverage checks all six built
indexes in `apps/web/tests/storybook-catalogue.test.ts`. A source delivery does not establish built-index, browser,
smoke-scenario or physical-image acceptance; the combined catalogue verifier owns those checks.

Group ordinary content with headings, spacing, and a horizontal divider where adjacent sections need separation.
Do not frame ordinary sections with an outline, raised surface, or decorative card. Controls and focus indicators
retain their own boundaries.

The title and story name rules follow [Storybook naming](https://storybook.js.org/docs/writing-stories/naming-components-and-hierarchy),
[tags](https://storybook.js.org/docs/writing-stories/tags), [globals](https://storybook.js.org/docs/essentials/toolbars-and-globals),
and [refs](https://storybook.js.org/docs/api/main-config/main-config-refs).

## Scenario ownership

Start with the decision a reader can make, the interaction that changes the result and the owner that can
demonstrate it. Link the existing story from Overview when several journeys need the same destination.
A discovery Zone curates a field. A work encyclopedia has its own navigation and organizes a particular
fictional world. Both can refer to the same Subjects. Subject pages own shared facts and credits, a Realm
owns its discussions and Library owns personal progress. Preserve the issuing selection and return point
across these boundaries. A demo may combine these visits without copying the destination into every feature.

## Collection size and layout

Use a small cast of consistent records across the catalogue, details, search and signed-in views. Keep identity
and relationships in the shared fixture or recording. Derive each response at its existing contract boundary.
Choose enough distinct records for the visible layout, meaningful sort differences and reachable continuations.
For a page of N rows, N + 1 exercises overflow and a short last page. Use 2N + 1 when a full intermediate
page matters. A sparse page with a cursor and an exhausted page answer different questions. Exercise the
actual continuation and return control. Keep hundreds of rows for a specific scale requirement such as
virtualization, a distant cursor or compressed pagination. Generate those windows on demand in that scenario.

Reuse existing media or deterministic placeholders for ordinary rows. Reserve new assets for an observable
difference such as cropping, contrast or artwork inspection. Keep missing, unavailable and restricted media
distinct where the product responds differently. Review and regression stories must work with repeatable
inputs without depending on a random image service.

Use pagination or virtualization to bound rendered rows. Check the amount of data fetched and retained separately
from the number of mounted rows. A server cursor bounds a response. The consumer still decides whether each
response replaces or accumulates rows. A responsive layout should mount one copy of each visible data row.

Check the same story at 390 px and 1280 px. Verify page movement, reachable final items, keyboard focus and
horizontal page overflow. Cover sparse pages carrying continuation and empty results where the producer supports
both. Include filtering, selected values or retry when those interactions can cross a page boundary. Keep review
stories at rest and put automated multi-page walks in a separate regression story.
