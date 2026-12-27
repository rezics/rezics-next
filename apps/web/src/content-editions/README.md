# Content editions

Decision: `contract.ts` contains the Edition DTO and API state types. Runtime response schemas and exact document
validation live in the Web API adapter's `edition-schema.ts`; `edition-api.ts` re-exports the parsers and applies
them to native responses before returning data.

The buyer-facing `/editions/$id` route, its pending state, and both Storybook presentations use
`ContentEditionReader`. The Storybook page and region mount `EditionRoute` through the same fixture
loader, so retry and fresh authorization use the same route lifecycle. The region leaves out the site
shell. Same-tab purchase return and its viewer checks belong to Checkout.

The fixed reader owns one sticky exit to the current order or access record, including its admitted list
positions. Direct and pending visits can always leave for purchases. Keep the title, byline and document
on the same reading measure. The subject title is the backlink. Edition details hold the source licence,
the scope of this revision and its technical references. Opening details shows each exact reference
ready to copy. Only creators see the separate target subject reference.

The document, creator, subject link and edition details require a matching published read. Loading,
refusal, withdrawal and mismatch conceal the previous text, images and attribution. Use a fresh
authorization for retry. Preserve image credits with the illustration and return focus on close.

On a new edition, browse the current account’s public reviews, discussions and replies by subject-linked
revision. Use the authenticated session to select the account and a public read for discovery. Titles,
excerpts and dates help identify candidates. Only selecting a candidate starts exact source admission.
Keep the same-site revision link for older versions and posts outside public lists.

Draft titles resume the exact draft. Published titles open the edition. Withdrawn titles have no destination.
Inventory rows identify the original subject, state, known revision date and licence. Show a compact
edition reference only for matching rows. Publication distinguishes identically named, available subjects
in both the choice and confirmation. Withheld choices stay disabled. Explain a missing publication prerequisite at the blocked
choice. A refresh that needs review replaces the publish controls until the creator accepts the current
version. The confirmation names the fixed subject, licence and revision before the separate publish action.

The publication preview and published edition use the shared document image reader. Preview requests include
only declared images referenced in the selected revision. Omitted media leave the text intact and the image
unavailable. A resumed draft has no preview and makes no media request.

For creator inventory and publication, follow the [Web contract](../../docs/editions.md). At 390 and 1280 pixels, exercise
a long published label, a withheld withdrawn row, a sparse continuation, an invalid replacement revision and
return to the same inventory occurrence. Confirm the draft before publication and check that resume never
reconstructs the source text.
