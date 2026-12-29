# How a contributor finds a reusable interaction

On 2026-12-25 I followed public documentation and examples in BrowserOS on desktop, including
a 1150 × 740 capture of the Primer example. I read the linked implementations and guidance.
Responsive behavior of the external examples below comes from source. Phone observations concern
the REZICS pages. No account, transaction or external submission was involved.

## From a task to the working parts

| Starting point | What a caller gets | What the caller still owns |
| --- | --- | --- |
| [GOV.UK Check answers](https://design-system.service.gov.uk/patterns/check-answers/) → [Summary list](https://design-system.service.gov.uk/components/summary-list/) | A complete example followed by guidance about when to use it, how to change one answer and where to return. Repeated Change links exposed different names for name, address and licence type. The [template](https://github.com/alphagov/govuk-frontend/blob/main/packages/govuk-frontend/src/govuk/components/summary-list/template.njk) combines caller text and the optional card title in the accessible name. | Supply the distinguishing words and actual destination. Restore the previous answer, ask dependent questions and return to the summary. The example links themselves were placeholders. |
| [USWDS Collection](https://designsystem.digital.gov/components/collection/) | The same stories appear with text, media, dates or headings alone, followed by implementation and accessibility guidance. The [template](https://github.com/uswds/uswds/blob/develop/packages/usa-collection/src/usa-collection.twig) separates linked headings, descriptions, metadata and topics. The [styles](https://github.com/uswds/uswds/blob/develop/packages/usa-collection/src/styles/_usa-collection.scss) change media size at the tablet breakpoint. | Choose a scannable representation, useful labels and the right heading level in context. The collection alone has no search or return policy. |
| [Primer ActionMenu](https://primer.style/product/components/action-menu/) | Overview, guidance and accessibility connect examples to Storybook and source. Opening the example focused the first of three items. Escape collapsed the trigger. The [implementation](https://github.com/primer/react/blob/main/packages/react/src/ActionMenu/ActionMenu.tsx) coordinates the trigger, overlay, keyboard navigation and list through shared state. | Supply the commands, current selection and permissions. A focus return after a route replaces the trigger still needs the application. |
| [Shopify Index](https://shopify.dev/docs/api/app-home/latest/patterns/templates/resource-index) → [Index table](https://shopify.dev/docs/api/app-home/latest/patterns/compositions/index-table) | The embedded puzzles grid puts search and sorting next to selectable rows and links. The [filters migration](https://shopify.dev/docs/apps/build/app-home/migrate-from-polaris-react/filters) shows how the pieces share committed search parameters and drop a stale cursor on change. | Own the query, result identities and bulk action. REZICS also has private selections that cannot travel on a shared URL. |
| [Storybook Composition](https://storybook.js.org/docs/sharing/storybook-composition) | One manager can browse the stories of multiple projects via local and published references. | The product still needs a searchable task name, a source and a usable example. A module index cannot infer which combination owns a visit. |

## Consequences for REZICS

Consider reaching a review by score, narrowing by theme and returning from a published review.
A primitive chart can display the same distribution in a public overview and a filtered view.
It cannot decide which place admits writing, whether a theme is available or which window to
restore. A page recipe would leave those decisions repeated at every placement. A general list
widget would need to learn about publications, source revisions and private selections.
Keep the combination executable at its existing product owner. Connect it to the catalogue through
a routed example and reuse the controls underneath it.

See [how to choose a component](../../docs/design/README.md#shared-interface-components)
and [the Subject review journey](../../docs/capabilities/catalogue/community.md#browse-and-narrow-reviews).

## Local comparison

I compared three versions of the same phone distribution. Splitting the ten ranges into two rows
interrupted the scale. A single horizontal axis gave the right comparison but used a separate row
for the mean. Pairing the mean with a single axis kept the following evidence closer. The compact
ticks use the upper bounds. The links retain exact ranges and vote counts. At 320 pixels I saw the
whole axis wrap below the score with 28-pixel links. At 360, 390 and 412 it fit alongside. On desktop keep
the printed ranges, counts and shares. The chart and review links measure different sets. In the
Game example the 8.5–9 range held 1,300 votes and opened one published review.

The first integration in `5aa6464b472a` paired the chart and score. In `f13897fc25d5` I opened the
[routed examples](../../apps/web/src/stories/community/reviews/review-section.stories.tsx) in local Web
Storybook with Playwright. At 390 pixels the Traditional Chinese Game Overview exposed three of four
reviews and one sign-in path. At 1280 the English Book page kept the order controls next to the results.
I changed theme and order, opened the first review and went Back to the same link. On a phone, a return
from the private author subset brought back the long summary and pushed the focused control behind
navigation. Revealing the focused control after the article settled corrected that. I also compared
summary alone, themes after withdrawal, an empty first visit and a failed list with a published score.
These observations concern local fixtures. They do not establish live publication or native data access.
