# Run a Web journey and read its evidence

[Web outcomes](../web.md) · [Acceptance by task](../web.capabilities.md) ·
[Web release qualification](../../development/verification.md#web-release-qualification)

## First-public-scope walk

The [path catalogue](../../../apps/web/scripts/first-public-scope-paths.ts) selects 36 paths.
Sixteen use the [shared seeded walk](../../../apps/web/scripts/first-public-scope-walk.ts).
Twenty use independent native hosts. The two closed financial paths are outside this set.

Follow [seeded journey setup](../../development/local-stack.md#seeded-journey-walks). From the
repository root, run the relevant command under native and browser admission. Add
`--scope community` to the journey script for only the mixed discussion and Realm cases.

```sh
bun services/auth/scripts/dev-stack.ts walk -- bun apps/web/scripts/first-public-scope-walk.ts
```

| Shared stack | Required visit                                                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W01–W02      | Navigate a localized shell on phone and desktop. Open each supported work, release and agent                                                             |
| W03–W04      | Advance through Editions and Contents. Open the exact target and return                                                                                  |
| W05–W08      | Follow Cast to Character, Crew to a qualified Person or Organization, multilingual credited works and a graph relation. Recover each selection on return |
| W09–W11      | Inspect competing sourced facts and immutable history, a canonical handle and signed-out mixed Home through to a Subject                                 |
| W18          | Publish a curated Collection explicitly. Inspect the public reader and ItemList anonymously                                                              |
| W29 and W31  | Open a conversation, post or reply and inspect history. Exercise an admitted Realm membership or appearance change and read back the result              |
| W34–W35      | Open a configured static Zone and return. Inspect page metadata, sharing, JSON-LD, robots and each eligible sitemap shard                                |

## Independent host suites

The seeded report records an independent path as `FAIL-unreached` with its exact command.
Record its own result under that command. A passing host case cannot retroactively change
the seeded report. Use `firstPublicAcceptanceCommand` in the path catalogue for the precise
arguments. This example runs the catalogue journey from the root.

```sh
bun apps/web/scripts/check.ts --host tests/native/book-catalogue-journey.host.test.ts
```

| Selection                    | Check                                                                                             | Suite in `apps/web/tests/native/`                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| W12                          | A signed-in Following or Continue action and return across session replacement                    | [Home actions](../../../apps/web/tests/native/first-public-home-account-actions.host.test.ts)                           |
| W13                          | Exact kind, Realm and question filters with continuation or retry                                 | [Home filters](../../../apps/web/tests/native/first-public-home-filters.host.test.ts), `NATIVE_WEB_HOME_FILTERS_ONLY=1` |
| W14, W15, W17, W19, W20, W25 | Shelf and profile, private labels, dynamic membership, progress, copies, preferences and recovery | [Personal journeys](../../../apps/web/tests/native/first-public-personal.host.test.ts)                                  |
| W16                          | Add or transfer exact occurrences in a new curated Collection                                     | [Curated Collections](../../../apps/web/tests/native/native-curated-collections.host.test.ts)                           |
| W21                          | Browse Following, inspect a destination and change the edge                                       | [Following](../../../apps/web/tests/native/native-following.host.test.ts)                                               |
| W22 and W24                  | Safe private return, sign-out, step-up, credential change and renewed session                     | [Auth security](../../../apps/web/tests/native/native-auth-security.host.test.ts)                                       |
| W23                          | Grant or decline a client and return as the current caller                                        | [External consent](../../../apps/web/tests/native/external-client-consent.host.test.ts)                                 |
| W26                          | Complete personal upload or download as the current caller                                        | [Archive restore](../../../apps/web/tests/native/private-library-archive-restore.host.test.ts)                          |
| W30                          | Submit a Global standard rating or review and read the result                                     | [Subject ratings](../../../apps/web/tests/native/subject-rating.host.test.ts)                                           |
| W32                          | Report, resolve, inspect the affected-author receipt and appeal                                   | [Moderation](../../../apps/web/tests/native/native-moderation.host.test.ts)                                             |
| W33                          | Inspect a reply, mention or moderation notice, its current destination and preference             | [Notifications](../../../apps/web/tests/native/native-notifications.host.test.ts)                                       |

Select the built-in dynamic Collection case with its dedicated operands.

```sh
NATIVE_WEB_COLLECTION_FILTERS=1 NATIVE_WEB_BUNDLED_CLIENT=prebuild \
  bun apps/web/scripts/check.ts --host --test-name-pattern '^W17' tests/native/first-public-personal.host.test.ts
```

## Book and knowledge journeys

- **[Catalogue and Library](../../../apps/web/tests/native/book-catalogue-journey.host.test.ts) (W36).**
  Discover the canonical Book, Series and Edition, open the public reader and inspect the exact-type
  personal shelf in its popup. Keep the initiating Books page alive and use Back to recover typed
  Search. Verify the actual owner APIs at every step.
- **[Studio and reading](../../../apps/web/tests/native/hosted-book-journey.host.test.ts) (W37).**
  Edit drafts for a complete book and a hosted serial. Add, reorder and move chapters in a nested
  table of contents. Inspect revision history, compare and preview. Publish one explicit frozen
  selection with exact body revisions. Check public chapter navigation and stable deep links,
  progress and Continue. Move and edit later drafts. Earlier published readings stay intact and
  unselected drafts stay private. Preserve article and series presentation in shared Studio.
  [Content acceptance](../content.md#acceptance) and [mounted parity](../web.md#acceptance) are
  independent release requirements.
- **[Knowledge workspaces](../../../apps/web/tests/native/knowledge-journey.host.test.ts) (W38).**
  Create a private nested notebook, attach a Subject, publish one exact revision and reuse that
  revision in another notebook. Confirm private material remains withheld.
  [Knowledge acceptance](../../knowledge-workspaces-acceptance.md) covers the broader contract.

## Limits of earlier evidence

At `8529d3359d` on `76ee0200bf`, native identity startup stopped after 349.874 seconds.
The first error was `Invalid or missing AUTH_JWKS_URL`. The worker exited before readiness.
Native JWKS and Kernel definition probes were refused. No persona, seed, browser, locale or page
was reached. All 35 paths in that older selection were unreached, including two financial paths
now closed. No observation was made for the three Book and knowledge suites above.

Keep the original [Web stack](../../../apps/web/tests/native/stack.host.test.ts),
[Auth stack](../../../apps/web/tests/native/auth-stack.host.test.ts),
[agent identity](../../../apps/web/tests/native/native-agent-identity.host.test.ts) and
[publication interruption](../../../apps/web/tests/native/web-publication-interrupt.host.test.ts)
checks independent of the selection list.

The [interface review](../../research/terra-period-quality-review.md),
[critical-path review](../../research/critical-path-attempts-review.md) and
[catalogue review](../../research/catalogue-family-quality-followup.md) record their own revisions,
capture counts and rejected images. Discard rejected and wrong-viewport captures as acceptance
evidence. Matching filenames cannot prove a current result. Auth captures retain existing desktop
names and the light-login phone name. Other phone captures use `<state>.<locale>.<theme>.phone.png`.
Record visual, native, privacy and growth results separately from public delivery.
