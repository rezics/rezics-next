# Bring a reader position into one edition

Choose the session for the edition you used. Check the local file against that edition, then compare
the proposed value with your saved value. A position from another device can be older than your last
edit here. Keep the saved value or deliberately review the change back. A file cannot select the
edition, start a session, finish the book or clear a value.

Each transfer reads one JSON file on your device. Cancel before saving to withdraw the proposal.
There is no ongoing connection to revoke. The next transfer needs a new selection. A saved value
remains part of [private session history](progress-measures.md) and can be corrected there.
No request needs an external account password, provider token or uploaded reading file.

## Supported inputs

- A [Readium Locator](https://readium.org/architecture/models/locators/) exported by a reader or its
  agent supplies the publication fraction in `locations.totalProgression`. A chapter's `progression`,
  location index or audio fragment cannot establish a position in the whole book. For example,
  `{"href":"chapter-2.xhtml","type":"application/xhtml+xml","locations":{"totalProgression":0.125}}`
  proposes 12.5 percent. Only the media type identifies the resource in the preview. The locator can
  include a signed URL or private text, so the adapter discards both.
- From your own [Audiobookshelf server](https://api.audiobookshelf.org/), save the JSON response to
  `GET /api/me/progress/<LibraryItemID>` for one audiobook. Use the **Get a Media Progress** operation
  with the book's item ID and no podcast episode. Compare the item ID and update time. The adapter
  reads `currentTime` as whole elapsed seconds, dropping the fractional second, and reads `progress`
  independently. For example, `{"libraryItemId":"li_7","duration":1440,"currentTime":720,"progress":0.5,"lastUpdate":1704067200000}`
  offers 720 seconds or 50 percent. The reader's duration never replaces the session total.
- [Kobo documents an account connection to StoryGraph](https://help.kobo.com/hc/en-us/articles/40276991427223-Sync-Your-Kobo-Reading-Progress-with-StoryGraph).
  That integration grants no access to REZICS. No sanctioned public Kobo position endpoint for this
  use was identified. Enter the displayed percent manually. Revisit automatic sync if Kobo publishes
  a suitable API or grants access with a documented consent and revocation flow.

The [adapter](../../packages/progress/src/reader-position.ts) bounds both input and parsing work at
64 KiB of UTF-8 per selection. It never follows links. Both formats supply a fraction between zero
and one, rounded to two decimal places after conversion to percent. A recorded zero survives.
A publication fraction cannot supply a page number or elapsed listening time.

## Personal agents

Use the owner's existing authenticated [typed client](../../packages/client/src/index.ts) with
`progress_session:read` and, to save, `progress_session:update`. Respect the reading progress gate.
For a new reading, use `progress_session:create` only when the owner asks to start. For example,
the following [listening session](progress-measures.md#listening-and-percent) tracks both units on
a book with an explicit edition. Keep the same command and key on an uncertain retry.

```ts
const startKey = JSON.stringify(crypto.randomUUID());
const started = await client.progressSessions.post(
  {
    subjectId: bookId,
    versionSubjectId: editionId,
    mode: 'scalar_amount',
    unit: 'second',
    total: '18000',
    additionalMeasures: [{ unit: 'percent' }],
  },
  { headers: { 'idempotency-key': startKey } },
);
```

Keep the consent, selected edition, account, session and revision together until submission.
Read both the current visible subjects and the accepted unit presentation. For example, with a
`KernelClient` named `client`, an owner-selected session ID, unit and file text, and the exact
edition ID the owner confirmed, prepare one review as follows.

```ts
import { parseReaderPosition, reviewReaderPosition, type ReaderPositionTarget } from '@rezics/progress';

const endpoint = client.progressSessions({ sessionId });
const read = await endpoint.get({ query: { view: 'FULL', presentation: 'FULL' } });
const session = read.data?.progressSession;
if (!session) throw new Error('Session unavailable');
const target: ReaderPositionTarget = { editionId, sessionId, revision: session.revision, unit };
const position = parseReaderPosition(fileText);
const review = position && reviewReaderPosition(position, session, target);
if (!review) throw new Error('Check the selected file, edition and measure');
```

Show the source reference, edition, saved amount and proposal before asking for approval. Skip
`same`. Obtain explicit confirmation for `first`, `forward` or `behind`. Discard an unsent proposal
on cancellation, sign-out, account change or loss of access. After approval, capture the exact
command, account and key before sending.

```ts
const { revision, measureId, amount } = review;
const command = { revision, measureId, amount };
const options = { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } };
const result = await endpoint.$record.post(command, options);
```

An unknown outcome needs the same command and key on that same account. A definite revision conflict
requires another read and a fresh decision before using a new key. A changed or unavailable profile
can block recording even after review. Use the returned revision and review again before changing
another measure. See the [position fixtures](../../packages/progress/tests/reader-position.test.ts).
