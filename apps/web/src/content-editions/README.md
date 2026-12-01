# Content editions

Decision: `contract.ts` contains the Edition DTO and API state types. Runtime response schemas and exact document
validation live in the Web API adapter's `edition-schema.ts`; `edition-api.ts` re-exports the parsers and applies
them to native responses before returning data.

The buyer-facing `/editions/$id` route, its pending state, and both Storybook presentations use
`ContentEditionReader`. The Storybook page and region mount `EditionRoute` through the same fixture
loader, so retry and fresh authorization use the same route lifecycle. The region leaves out the site
shell. Same-tab purchase return and its viewer checks belong to Checkout.
