# Bring a reader position into one edition

Choose the session for the edition you used. Check the local file against that edition, then compare
the proposed value with your saved value. A position from another device can be older than your last
edit here. Keep the saved value or deliberately review the change back. A file cannot select the
edition, start a session, finish the book or clear a value.

The Web file picker reads one JSON file on your device. Cancel before saving to withdraw the proposal.
Each file transfer needs a new selection and leaves no connection to revoke. Web never needs a
provider token or an uploaded reading file. A saved value remains part of
[private session history](progress-measures.md) and can be corrected there.
For later updates from a local calibre library or Audiobookshelf, use [ongoing sync](#ongoing-sync) in a trusted host.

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
- A [single calibre row](#kobo-through-calibre) can supply the percentage and last reading time
  saved by Kobo Utilities. With no such record, enter the displayed percent directly.

The [adapter](../../../packages/progress/src/reader-position.ts) bounds both input and parsing work at
64 KiB of UTF-8 per selection, including a lower 16 KiB limit for a calibre row. It never follows links.
Readium and Audiobookshelf supply a fraction between zero and one, rounded to two decimal places after
conversion to percent. A recorded zero survives. A percentage supplies no page number or listening time.

## Kobo through calibre

If you use [Kobo Utilities](https://www.mobileread.com/forums/showthread.php?t=215339), you can
bring the progress it saves for one book into REZICS. The plugin can store a position when you
connect your reader to calibre. A **file** lets you check one value in Web. An **agent link** lets
you request later updates without making another file yourself. Both use your local copy of the data.
[Kobo's StoryGraph connection](https://help.kobo.com/hc/en-us/articles/40276991427223-Sync-Your-Kobo-Reading-Progress-with-StoryGraph)
is separate. REZICS has no access to a Kobo account or cloud service.

1. Use a device profile and book record that belong to one reader. In calibre, map the plugin's
   percent read to an integer column with lookup name `koboreadpct` and last read to a date column
   named `kobolastread`. Check that you selected the intended edition. If several devices or readers
   write to those columns, keep manual review or use separate profiles and columns.
2. Allow the plugin to store the current position. Inspect the two values, eject the reader and
   close calibre before accessing this local library from the terminal. A disconnected device can
   have a newer position than the last one stored here. Check the displayed timestamp.
3. Use [calibredb list](https://manual.calibre-ebook.com/generated/en/calibredb.html#list) in a private
   terminal. Substitute the existing library directory and the selected calibre book number for
   `42`. Use a new, private output file. No title, notes, location string or full catalogue is needed.

```sh
umask 077
calibredb list --with-library "/path/to/your/library" --for-machine \
  --fields 'uuid,*koboreadpct,*kobolastread' --search 'id:42' --limit 2 > position.json
```

A single result looks like this example. The number belongs to the calibre library. The UUID
belongs to this book in that library. Neither identifies a REZICS edition by itself.

```json
[
  {
    "id": 42, "uuid": "a0167035-018c-4aa1-b153-7333afbf7065",
    "*koboreadpct": 57, "*kobolastread": "2026-12-20T20:40:00+00:00"
  }
]
```

In Web, open **Update progress → Use a reader file** for a session with a percent measure. Select
the file, check the book number and UUID against calibre, then confirm the edition and proposed
value. A value of 57 means 57%. It leaves elapsed seconds alone. The [reader](../../../packages/progress/src/calibre-position.ts)
requires one complete row with an integer from 0 to 100 and a dated instant with a time zone.
Missing values, extra fields, multiple books or extra rows require a fresh, narrower export.

For a continuing link, select `REZICS_READER_SOURCE=calibre` in the
[trusted host](#set-up-a-private-link). Set `REZICS_READER_UNIT=percent` and the following local
values. Use your own book number and UUID from the same row. Remove any Audiobookshelf credentials
from this host. Enroll only after checking the device profile, book and exact REZICS edition.

| Setting | Value in this example |
| --- | --- |
| `CALIBRE_LIBRARY_PATH` | Absolute path of the existing local library containing `metadata.db` |
| `CALIBRE_BOOK_ID`, `CALIBRE_BOOK_UUID` | `42` and `a0167035-018c-4aa1-b153-7333afbf7065` |
| `CALIBRE_PERCENT_FIELD`, `CALIBRE_UPDATED_FIELD` | Optional lookup names without the leading asterisk. The defaults match the file example. |

The [host](../../../examples/agents/calibre.ts) runs a fixed local read on request with a 30-second limit. The agent cannot
choose a command, path, search, edition or column. An ID reused by a different book, a different
path or a changed column pairing cannot silently replace a binding. Keep the checkpoint private.
It contains the library location and the two book identifiers. To update later, allow the plugin
to finish storing the new position, close calibre, then [request an update](#request-an-update).
Removing the link stops REZICS updates. Manage any plugin settings separately in calibre.

## Personal agents

Use the owner's existing authenticated [typed client](../../../packages/client/src/index.ts) with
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
another measure. See the [position fixtures](../../../packages/progress/tests/reader-position.test.ts).

## Ongoing sync

Use the [Bun host](../../../examples/agents/reader-sync.ts) to bring later positions from a single
approved source into one existing session. A personal agent can run one step whenever you ask.
There is no timer. The host never writes a position back to the source, marks a book finished
or creates another session.

For Audiobookshelf, the host checks the signed-in user with
[Get Your User](https://api.audiobookshelf.org/#get-your-user) and requests one audiobook with
[Get a Media Progress](https://api.audiobookshelf.org/#get-a-media-progress). The account profile
can contain a token, unrelated playback history and bookmarks. The host checks the user ID
locally and discards the profile. The position belongs to the whole Audiobookshelf account.
The device ID identifies the trusted sync host. The provider does not identify which physical
player last moved this position. Confirm the server, account, library item and edition yourself.
Matching a title alone can mix abridged editions or different recordings.

### Set up a private link

Start with an active session for the exact edition. Select one writable value, elapsed seconds
or percent. For a new session use the [listening setup](progress-measures.md#listening-and-percent).
Use the [agent host environment](../../../examples/agents/README.md#configure-access-in-the-host)
in a trusted checkout. Keep credentials in the host's secret store and development secrets in
the primary checkout's `.temp/.vault/`. Keep them out of agent prompts, shared configuration,
command arguments and checkpoints. Only give a model the four tool calls below, never a terminal,
the host environment or the checkpoint file.

| Host setting | What to supply |
| --- | --- |
| `REZICS_AGENT_TOPICS`, `REZICS_AGENT_ACCESS` | `library` alone and `draft` for enrollment, review or updates. Default `read` exposes only status and preview. |
| `REZICS_ORIGIN`, `REZICS_ACCOUNT_ID`, `REZICS_ACCESS_TOKEN` | Bare Kernel origin, owner UUID and that owner's current bearer access token with `progress_session:read` and, for writes, `progress_session:update`. Native gates apply. |
| `REZICS_READER_SOURCE` | `audiobookshelf` by default. For [Kobo through calibre](#kobo-through-calibre) use `calibre` and only its local settings. |
| `AUDIOBOOKSHELF_ORIGIN`, `AUDIOBOOKSHELF_USER_ID`, `AUDIOBOOKSHELF_ITEM_ID`, `AUDIOBOOKSHELF_ACCESS_TOKEN` | For Audiobookshelf only. A separate bare server origin, user ID, library item ID and that user's bearer token. Both servers require HTTPS except for loopback development. |
| `REZICS_READER_DEVICE_ID` | Assign a stable lowercase UUID to this host installation. Generate it once with `crypto.randomUUID()` and keep the setting separate from the checkpoint. |
| `REZICS_READER_EDITION_ID`, `REZICS_READER_SESSION_ID`, `REZICS_READER_UNIT` | Exact visible edition and session UUIDs, then `second` or `percent`. Only this measure can change. |
| `REZICS_READER_CHECKPOINT` | Absolute path to a new SQLite file in an existing private directory you own on a POSIX host. Set directory permissions to 0700. The host creates the file with 0600. Use a direct path without symlinks and one file per link. |

Run the owner commands in a private terminal. Verify all the IDs before typing `preview`.
Check the last update time, saved value and proposed value. Type `review` to require a decision
on every change, or `forward` to authorize later forward changes. Either choice allows your
selected agent to see the two positions. Press Enter to cancel. Enrollment writes only the local
link. Any initial difference, including an empty value, needs a separate review.

```sh
bun examples/agents/reader-sync.ts enroll
bun examples/agents/reader-sync.ts review
```

At review, `keep` leaves the saved amount in place and acknowledges the source position. `apply`
records that exact source value, including a backwards change. The host checks both snapshots
again before acting. If either changed, inspect the fresh comparison and decide again.

### Request an update

Run one command at a time or register `bun` with arguments
`["examples/agents/reader-sync.ts","mcp"]` in a trusted stdio host. Each tool takes only `{}`.
The agent cannot pick another link, grant consent, change policy or approve exceptions.

```sh
bun examples/agents/reader-sync.ts tools
echo '{}' | bun examples/agents/reader-sync.ts reader_sync_status
echo '{}' | bun examples/agents/reader-sync.ts reader_sync_preview
echo '{}' | bun examples/agents/reader-sync.ts reader_sync_step
```

Status reads the local policy and outstanding attempt. Preview reads both positions without saving.
A step compares the current session revision, saved amount, provider timestamp and selected value
with the last acknowledged pair. A timestamp change alone cannot undo `keep`. A changed session,
older or replaced snapshot, or backwards position pauses updates for owner review. Each comparison
uses one full session read and up to eight native measures. Audiobookshelf reads one account
response capped at 4 MiB and one item response capped at 64 KiB. A calibre read accepts one row
up to 16 KiB from a two-result query. Each step sends at most one native record command.

| Result | What happens next |
| --- | --- |
| `unchanged`, `recorded` | Stop. Ask for another step after the next listening session. |
| `review` | Compare the two positions in the owner terminal with `review`. No agent approval can replace this step. |
| `wait`, `pending` | Check status. Wait until `retryAt` in Unix milliseconds, then call `reader_sync_retry` once. |
| `observed` | The next revision has the proposed value. The host cannot determine who recorded it. Inspect any newer source separately. |
| Unavailable account, link, session or measure | Stop. Check the source, account, token expiry, visibility, unit support and duration. Never redirect a pending command to another session. |

```sh
echo '{}' | bun examples/agents/reader-sync.ts reader_sync_retry
```

The host saves the exact command and key before transport. A lost response survives process exit.
Retry checks both sides first. It can replay only the same key, revision, unit and value on the
same link. It stops after five attempts or if the source changes. The owner can review and
deliberately retry the **original** proposal in the terminal. A definite refusal can be discarded
with `keep`. A later conflicting revision needs a fresh review. A response indicating an applied
command permits only reconciliation. Never delete a checkpoint to retry an uncertain write.

### Stop or change a link

Press Ctrl+C to stop the running host. To withdraw consent for this link and prevent further
steps from other open hosts, run the following command with only the checkpoint setting.

```sh
bun examples/agents/reader-sync.ts revoke
```

Type `revoke` after checking the file. This works offline and replaces the local link with a
revocation marker. A command already sent may still apply. Inspect the session if the host
reports `outstanding`. Existing progress remains in Library. Withdraw provider credentials at
their issuer separately if necessary. Use a fresh checkpoint and explicit enrollment to change
the binding or policy. Never restore or copy an old checkpoint to another host.

### Embed the trusted host

The [typed SDK](../../../packages/client/src/agent/reader-sync.ts) uses the same operations as the CLI.
Supply the exact selection above and a [private store](../../../examples/agents/reader-store.ts)
whose conditional save advances the version once. Get permission to read the selected source and session **before**
calling `enroll`. Show the selection and returned reading to the owner. Only forward `host.agent`
to the model. Keep the owner callbacks, store and credential refresh in the trusted process.

```ts
import { createReaderSyncHost, revokeReaderSync } from '@rezics/client/reader-sync';

const host = createReaderSyncHost({
  selection, store, access: 'draft', token: currentKernelToken,
  audiobookshelfToken, signal: controller.signal,
});
const link = await host.enroll(askOwnerForPolicy); // Once, after permission to preview.
if (link.state === 'linked') {
  const comparison = await host.preview();
  // On a later request, the same selection and store resume this link.
  const outcome = await host.step();
}
```

For a local source supply `readCalibre` in place of `audiobookshelfToken`. Bind the callback to
the owner-confirmed query, honor its abort signal and return only the single-row JSON above.

Use `host.review(askOwnerForDecision)` for exceptions, `host.retry()` for outstanding commands,
`controller.abort()` to interrupt and `revokeReaderSync(store)` to revoke. The Kernel token may be
an async provider for the same account. Restart the CLI with fresh credentials after expiry.
See the [simulated journeys](../../../packages/client/tests/agent-reader-sync.test.ts) for owner
decisions, changed identities, interruptions and recovery without real credentials.
