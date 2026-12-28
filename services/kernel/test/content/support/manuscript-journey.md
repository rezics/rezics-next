# Original Book journey fixtures

The [private author API](../../../src/content/manuscript.md) owns document heads and the
[hosted catalogue](../../../src/content/hosted-chapters.md) owns placements and releases.
These scenarios follow the same document from a private edit through a public link. They use
independently generated text so each exact revision, digest and paragraph can be distinguished.

Run these selectors together from `services/kernel` on a migrated Kernel candidate.

```sh
bun scripts/check.ts --tests-only test/content/manuscript-journey.test.ts test/content/manuscript-journey-reuse.test.ts test/content/manuscript-journey-readers.test.ts test/content/hosted-gamebook.test.ts test/content/hosted-manuscript-estimate.test.ts
```

- [Authoring](../manuscript-journey.test.ts) uses a writer with only manuscript scopes. Its disposable
  database clone lacks the forum policy, viewer reaction and reaction total tables during the journey.
  A query observer checks for swallowed failures. A second case uses two Books in the same account home
  to distinguish Book identity from routing and authorship.
- [Publication and reuse](../manuscript-journey-reuse.test.ts) checks an unpublished opening and a
  deliberately created private Post. Two occurrences share one grant. A second Book cannot use it.
- [Prepared estimates](../hosted-manuscript-estimate.test.ts) uses 513 placements to cross the
  direct limit with repeated pins. It covers page replay, an authority restart, point replacement,
  an exact hold and reversal. A separate case expires an unused sibling after activation and
  checks the cleanup claim against that candidate’s pins.
- [Gamebook publication](../hosted-gamebook.test.ts) keeps an entry across a prepared release and a
  point correction. Missing destinations and a translation that redirects the same option must leave
  that release current. A later reading-only subset must preserve both historical entries.
- [Reader return and moderation](../manuscript-journey-readers.test.ts) delivers the committed opening
  event to the native Subject projection. The fixture has no background worker, so withdrawal can also
  be checked while the discovery result is stale. Open reading progress in the disposable system.
  Save as an ordinary reader and sign in again to [resume the original translation](../../../../../docs/areas/content/books.md#resume-a-translated-chapter).
  The moderation case checks a denied account and a Global moderator against the same published chapter.

Each case creates an isolated native Auth and Kernel system and disposes of both on failure or success.
All Books, placements, grants of source consent and publication evidence come from mounted requests.
