# Content editions

Decision: `contract.ts` contains the Edition DTO and API state types. Runtime response schemas and exact document
validation live in the Web API adapter's `edition-schema.ts`; `edition-api.ts` re-exports the parsers and applies
them to native responses before returning data.

The buyer-facing `/editions/$id` route, its pending state, and both Storybook presentations use
`ContentEditionReader`. The Storybook page and region mount `EditionRoute` through the same fixture
loader, so retry and fresh authorization use the same route lifecycle. The region leaves out the site
shell. Same-tab purchase return and its viewer checks belong to Checkout.

Published reading keeps the same admitted order or entitlement destination above the title and after the text.
A direct visit uses current purchases at both ends. Link the subject heading and group the declared licence and
details with the byline. The document, byline and Subject link require a matching published read. Loading,
refusal, withdrawal and mismatch render no retained document.

Draft titles resume the exact draft. Published titles open the edition. Withdrawn titles have no destination.
Inventory rows identify the original subject, state, known revision date and licence. Version numbers and
copyable references belong in the disclosure. Explain a missing publication prerequisite at the blocked
choice. A refresh that needs review replaces the publish controls until the creator accepts the current
version. The confirmation names the fixed subject, licence and revision before the separate publish action.

The publication preview and published edition use the shared document image reader. Preview requests include
only declared images referenced in the selected revision. Omitted media leave the text intact and the image
unavailable. A resumed draft has no preview and makes no media request.

For creator inventory and publication, follow the [Web contract](../../README.md). At 390 and 1280 pixels, exercise
a long published label, a withheld withdrawn row, a sparse continuation, an invalid replacement revision and
return to the same inventory occurrence. Confirm the draft before publication and check that resume never
reconstructs the source text.
