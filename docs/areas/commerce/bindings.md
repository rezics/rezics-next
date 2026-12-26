# Reading an earlier Commerce or Library test record

[Commerce evidence guide](../commerce.capabilities.md) · [Current Library area](../library.md)

The [engineering owner](../commerce.md#ownership) is shared across two Kernel
areas. Earlier records often mixed a purchase question, a Library question and
a catalogue query. Use the operation under test to locate the owner. Commerce
remains [closed](../../scope.md).

## Native test entries

In the checkout at `8bbe12e5dd221`, the following Kernel entries supply a
driver before importing a root suite. The selector is relative to
`services/kernel` in a recorded `bun run --cwd services/kernel check <selector>`
command. Each link in the last column leads to the actual binding.

| Outcome suite | Kernel selector | Driver key and implementation |
| --- | --- | --- |
| [Library](../../../specs/library-outcomes.test.ts) | [`test/library/outcomes.test.ts`](../../../services/kernel/test/library/outcomes.test.ts) | [`LIBRARY_DRIVER`](../../../services/kernel/test/library/support/outcome-driver.ts) |
| [Profiles](../../../specs/library-profiles-outcomes.test.ts) | [`test/library/profiles-outcomes.test.ts`](../../../services/kernel/test/library/profiles-outcomes.test.ts) | [`LIBRARY_PROFILES_DRIVER`](../../../services/kernel/test/library/support/native-profiles-driver.ts) |
| [Labels](../../../specs/library-labels-outcomes.test.ts) | [`test/library/labels-outcomes.test.ts`](../../../services/kernel/test/library/labels-outcomes.test.ts) | [`LIBRARY_LABELS_DRIVER`](../../../services/kernel/test/library/support/native-labels-driver.ts) |
| [Dynamic Collections](../../../specs/dynamic-collections-outcomes.test.ts) | [`test/library/dynamic-outcomes.test.ts`](../../../services/kernel/test/library/dynamic-outcomes.test.ts) | [`DYNAMIC_COLLECTIONS_DRIVER`](../../../services/kernel/test/library/support/native-dynamic-driver.ts) |
| [Follow counts](../../../specs/follow-counts-outcomes.test.ts) | [`test/library/follow-counts-outcomes.test.ts`](../../../services/kernel/test/library/follow-counts-outcomes.test.ts) | [`FOLLOW_COUNTS_DRIVER`](../../../services/kernel/test/library/support/follow-counts-driver.ts) |
| [Viewer actions](../../../specs/viewer-actions-outcomes.test.ts) | [`test/access/viewer-actions-outcomes.test.ts`](../../../services/kernel/test/access/viewer-actions-outcomes.test.ts) | [`VIEWER_ACTIONS_DRIVER`](../../../services/kernel/test/access/viewer-actions-outcomes-driver.ts) |
| [Commerce](../../../specs/commerce-outcomes.test.ts) | [`test/commerce/outcomes.test.ts`](../../../services/kernel/test/commerce/outcomes.test.ts) | [`COMMERCE_DRIVER`](../../../services/kernel/test/commerce/support/outcome-driver.ts) |

The [shelves entry](../../../services/kernel/test/library/shelves-outcomes.test.ts)
uses its own `LIBRARY_SHELVES_DRIVER`. It was outside the original eleven
suite lists. The [viewer-action entry](../../../services/kernel/test/access/viewer-actions-outcomes.test.ts)
is in Access. A historical missing-binding note no longer describes that case.

The other four root suites read an external driver binding. The same source
review found no equivalent Kernel wrapper for those exact specifications.
Narrower native tests answer related questions independently.

| Root specification | Required driver variable | A related native observation |
| --- | --- | --- |
| [Bulk](../../../specs/library-bulk-outcomes.test.ts) | `LIBRARY_BULK_DRIVER` | [Capture, confirm and cancel](../../../services/kernel/test/library/collection-bulk-operation.test.ts) |
| [Collection Source](../../../specs/collection-source-outcomes.test.ts) | `COLLECTION_SOURCE_DRIVER` | [Native Source](../../../services/kernel/test/library/collection-source-native.test.ts) and [growth](../../../services/kernel/test/library/collection-source-native-growth.test.ts) |
| [Listing freshness](../../../specs/library-listing-freshness-outcomes.test.ts) | `LIBRARY_LISTING_FRESHNESS_DRIVER` | [Listing source](../../../services/kernel/test/library/listing-source-native.test.ts) and [version guards](../../../services/kernel/test/library/listing-version-guards.test.ts) |
| [Deletion](../../../specs/library-deletion-outcomes.test.ts) | `LIBRARY_DELETION_DRIVER` | [Entry Undo HTTP](../../../services/kernel/test/library/entry-undo-http.test.ts) |

A missing-driver refusal records setup behavior. It cannot establish a
successful outcome or demonstrate the absence of a product API. The older
list also predates [Collection user cases](../../../services/kernel/test/library/collection-user-cases.test.ts)
and [composed discovery](../../../services/kernel/test/performance/composed-discovery-user-cases.test.ts).
For the measured purchase, use the [paid edition record](../commerce.capabilities.md#historical-paid-edition-observation).

### Distinguish fixture setup from the tested effect

The Library driver uses the bundled release and production worker modules.
Part of its volume setup seeds the store and then uses a real final member
command. It cannot establish that every seeded member was created over HTTP.
The separate [Entry](../../../services/kernel/test/library/profile-entry-command.test.ts),
[session](../../../services/kernel/test/library/profile-session-command.test.ts)
and [copy](../../../services/kernel/test/library/profile-copy-command.test.ts)
command fixtures use compiled test releases. They distinguish behavior
under a profile from behavior under a particular bundled release.

## Shared personas and released fixture contract

**P** denoted the owner Alice, unrelated Bob, anonymous, an authenticated
caller without the required scope, invalid or revoked credentials, a
delegated editor with a distinct principal, and revoked grant, assignment
or consent. Check the actual current actor on reads, writes, receipt retry,
continuation and final disclosure. An authenticated refusal cannot become
an anonymous success.

Use the [native credential distinction](../../../services/kernel/test/library/support/released-library-population.md).
A genuine bearer held before suspension is revoked. It receives `401`,
JSON `invalid_credentials`, and `WWW-Authenticate: Bearer error="invalid_token"`.
The latter is the challenge error. Correct-password sign-in while suspended
instead receives `403 ACCOUNT_SUSPENDED` without a session. A defensive
Kernel `403 account_suspended` branch cannot supply a valid suspended
bearer. A protected-context ban also needs its own observation with an
otherwise independent read grant.

**M** added a buyer, a different buyer, a refunded buyer, seller, creator,
authorized operator and outsider. No right to sell, publish, repair or
attest payment follows from a purchase, an organization pointer or
authorship alone.

### Which fixture supplied each fact?

The [Definitions contract](../../../packages/definitions/src/released-discovery-fixtures.md)
and [native builder](../../../services/kernel/test/support/released-discovery.ts)
define `createReleasedDiscoveryFixture` version 1. The builder reads the
active release over HTTP, provides native actors, request helpers and
lazy groups for classifications, diet, words, Books and Recipes. Use
the actual IDs from receipts. The base’s `personal`, `sources`, `privacy`,
`profiles` and `platform` descriptors describe prerequisites.

The [Library population](../../../services/kernel/test/library/support/released-library-population.ts)
extends that base through `createReleasedLibraryPopulation` version 1.
Its state, labels, sessions, holdings, controls, overlapping supports,
recipes and Sources are distinct inputs. The
[population cases](../../../services/kernel/test/library/released-library-population.test.ts)
show which effects a setup reaches. An explicitly selected publication
through `publishDynamicSelection` cannot certify whole-query generation,
Zone composition or a configurable TypeList.

| Historical key | What distinguished the cases |
| --- | --- |
| B · Books | `B-long` has 1,200,001 words, `B-edge` 1,000,000 and `B-short` 999,999. `B-unknown` lacks an exact count. Character-only and edition-page counts supply no words. `schema:wordCount` is a nonnegative integer with unit `1`. |
| F · Form and tag | The light-novel form uses the released `wdt:P7937` meaning and a Concept for Q747381. The harem tag uses the source-specific Bangumi meaning through `schema:keywords`. Q690342 is a close match only. Keep form-only and tag-only controls. |
| R · Recipes | Vegetarian at 25, 30 and 31 minutes separates the time boundary. Nonvegetarian and unknown diets at 20 minutes are controls. Two 20-minute vegetarian Recipes have Alice’s and Bob’s separate completed sessions. `schema:suitableForDiet` uses the public Concept and `schema:cookTime` uses minutes (Q7727). Exclude preparation and rest. |
| G · Platforms | Switch and PC releases distinguish qualifiers on one statement from a spurious combination of language, date and platform on separate statements. |
| H · Profiles | Compare two immutable releases, accepted pins, retirement and rollback. An unprofiled Person must not acquire a fresh profiled state, session or holding by accident. |
| L · Independent support | Compare state only, label only, active or completed session only, holding only, overlap, no Entry, empty shell, follow only and another owner’s independent facts. |
| C · Collections | Public, unlisted and private Sources have independent occurrences and notes, readable canonical targets, aliases and overlapping mounts. Keep completed public output A separate from pending private B. |
| Q · Privacy and cursors | Withhold a tag, original, target, Source or consent. Include hidden aliases, sparse and deep results, real exhaustion, revoked credentials, delegation and protected bans. Check exclusion, order and cursor metadata as well as displayed fields. |
| O · Order and lifecycle | Two authorized offers in one partition share a price but differ in target. Include other sellers, paid and unpaid observations, refund and dispute, abandoned attempts, newer no-op, late payment, signed replay and forgery. Distinguish ordinary Undo from terminal custody. |

The values are controlled examples. They establish neither measured real-world
attributes nor product availability. The [Library comparison](library-overlap.md)
explains how these facts interact. The
[historical register](scenarios.md) preserves original case titles.
