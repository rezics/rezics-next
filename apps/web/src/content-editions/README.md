# Content editions

Decision: `contract.ts` contains the Edition DTO and API state types. Runtime response schemas and exact document
validation live in the Web API adapter's `edition-schema.ts`; `edition-api.ts` re-exports the parsers and applies
them to native responses before returning data.

The buyer-facing `/editions/$id` route, its pending state, and both Storybook presentations use
`ContentEditionReader`. The Storybook page and region mount `EditionRoute` through the same fixture
loader, so retry and fresh authorization use the same route lifecycle. The region leaves out the site
shell. Same-tab purchase return and its viewer checks belong to Checkout.

Published reading keeps the same admitted order or entitlement destination above the title and after the licence
and technical details. A direct visit uses current purchases at both ends. The document, byline and Subject link
require a matching published read. Loading, refusal, withdrawal and mismatch render no retained document.

For creator inventory and publication, follow the [Web contract](../../README.md). At 390 and 1280 pixels, exercise
a long published label, a withheld withdrawn row, a sparse continuation, an invalid replacement revision and
return to the same inventory occurrence. Confirm the draft before publication and check that resume never
reconstructs the source text.
