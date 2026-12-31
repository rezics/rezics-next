# Keep a private watch list

> When I ask, show me changes to my Library entry and new Following posts about the translation.
> Let me finish reviewing one source while I leave the other for later.

Run the [watch host](watch.ts) from the trusted checkout. Each watch saves one approved selection
and its progress on your device. You decide when to check. No polling, server job, callback, model
subscription or payment is involved. Reading a digest never follows an author, marks a post as read
or edits a watched object.

## Choose the sources

Use a private POSIX directory on a protected volume outside the checkout. Keep that directory,
the connection and the owner terminal out of the model's reach. A model with general shell or file
access as the owner can bypass local consent. The SQLite files are owner-only and unencrypted.

[Connect your host](personal.md) with the minimum reads for the sources below. Choose a session
that permits multiple requests. For this example, grant `agent_library:read` and `agent_feeds:read`.
A token host can instead supply `REZICS_ORIGIN`, `REZICS_ACCOUNT_ID` and the matching account's
`REZICS_ACCESS_TOKEN` through its private environment. Keep all credentials out of JSON and prompts.

```sh
umask 077
PRIVATE="$HOME/.local/state/rezics/reading-desk"
export REZICS_AGENT_SESSION="$PRIVATE/session.sqlite"
export REZICS_WATCH_DIR="$PRIVATE/watches"
mkdir -p "$REZICS_WATCH_DIR"
export REZICS_AGENT_TOPICS=changes
export REZICS_AGENT_ACCESS=read
export REZICS_WATCH_SET_FILE="$PRIVATE/watch-set.json"
echo '{"names":["translation","posts"]}' > "$REZICS_WATCH_SET_FILE"
```

Save these requests as `translation.json` and `posts.json` under `$PRIVATE`. Replace the example
Subject ID with the exact ID for your live Library entry. The owner reads the displayed selection,
origin, account and connection before typing the command name to approve. Inspect the intended
assistant and the private data it can receive before doing so.

```json
{"scope":{"kind":"library","subjectId":"75e5ce2f-caea-4def-b055-323c64723bbc"}}
```

```json
{
  "rule": {
    "version": 1, "name": "Translation posts", "kind": "following", "language": "en",
    "itemKind": "post", "filters": {"anyOf": ["translation"]}
  }
}
```

```sh
bun examples/agents/watch.ts add translation "$PRIVATE/translation.json"
bun examples/agents/watch.ts add posts "$PRIVATE/posts.json"
bun examples/agents/watch.ts list
```

Use one name of 1–48 lowercase ASCII letters, digits, underscores or hyphens starting with a letter.
Use an absolute owner-only request file of at most 16 KiB. Do not include a checkpoint. Approval starts
at the current position. If `baselineReady` is false, use `review` through the remaining empty pages
to finish the baseline. Changes before the baseline are outside this watch.

| Selection | Paired read | Evidence |
| --- | --- | --- |
| `scope.kind: library` and `subjectId` | `agent_library:read` | Entry incarnation, revision and recorded state transitions |
| `progress` and `sessionId` | `agent_progress:read` | Session intent revisions, including unit counts |
| `completions` | Both `agent_library:read` and `agent_progress:read` | Newly completed statuses and finished sessions across this account |
| `publication` and `catalogueId` | `agent_progress:read` | Current published head of a hosted Book and optionally one selected chapter |
| `manuscript` and `catalogueId`, `documentId` | `agent_studio:read` | Previous and current Studio revision IDs |
| `knowledge` and `notebookId`, `documentId` | `agent_notes:read` | Two saved heads and outgoing reference IDs added, removed or changed |
| `memo_reference` and `sourceMemoId`, `targetMemoId` | `agent_memos:read` | Directed link and endpoint versions |
| `subject` and `subjectId` | `agent_subjects:read` | Revision number and operation |
| `related_books` with `subjectId` and `relation` | `agent_subjects:read` | Newly linked Editions, translations or authored Books. Optional exact `resourceLanguage`. |
| `collection` and `collectionId` | `agent_collections:read` | Curator history with exact occurrence, member revision and decimal change number |
| `rule.kind: collection_additions` and `collectionId` | `agent_collections:read` | Additions, transfers in and restorations. Optional live titles require current member access. |
| `rule.kind: following` | `agent_feeds:read` | Visible activity ID, time, destination, previews and available Post revision IDs |

See [change scopes](../../apps/web/public/agents/skills/rezics-changes/SKILL.md#select-the-scope)
and [monitor recipes](rules.md#maintain-a-watch-or-curate-a-shelf) for selectors and access.

For a Subject, `add` shows the accepted baseline in `subjectHead.through`. On later visits, use
`subjectHead.afterRevision` as the earlier revision in Catalogue changes for the same `subjectId`.
The digest and owner review keep that number fixed across pages. `through` is the observed upper
bound until the owner accepts the final page. The [window](../../apps/web/public/agents/skills/rezics-changes/SKILL.md#resume-one-page-at-a-time)
reports coverage independently of acknowledgement. Never share a checkpoint or receipt with Web.

Use [related Books](../../apps/web/public/agents/skills/rezics-changes/SKILL.md#check-newly-linked-books)
when another record can link to the watched Work or creator. For example, replace the Work ID
below and save this selection as `editions.json` in the same private directory.

```json
{
  "scope": {
    "kind": "related_books",
    "subjectId": "01984389-42ec-7055-9130-31e3d01990ba",
    "relation": "editions",
    "resourceLanguage": "zh-Hant"
  }
}
```

```sh
bun examples/agents/watch.ts add editions "$PRIVATE/editions.json"
bun examples/agents/watch.ts review editions
```

Add `editions` to the private set file to include it in the assistant's digest. `translations`
also requires a direct translator credit. Use `authored` with an exact Person or Organization ID for
newly linked Books. A Wiki link can arrive years after publication. Neither its arrival nor
a language match tells you when or where the Book became available.

For a hosted Book, use the [publication selector](../../apps/web/public/agents/skills/rezics-changes/SKILL.md#check-a-published-book).
Omit `chapter` to watch only the release. To follow one placement, supply `chapter.occurrenceId`
and optionally an exact `chapter.bodyLanguage`. Each repeated placement has a separate identity.
`review` shows both publication IDs and any selected chapter comparison. A changed release
alone cannot establish a new chapter. A missing or withdrawn source stops the check. Restore
access before retrying, or use `edit` to approve a different selection and a fresh baseline.

Following uses your existing inbox. Omit `itemKind` for all supported items or set it to `post`
for posts. Use `filters: {}` for all previews or `"saved"` to apply your saved Following phrases.
Changed saved filters require a fresh decision. Late delivery, withdrawals and changing visibility
can leave gaps in Following. Head comparisons can miss intermediate edits or reversals.

## Follow new completions

> Which works have I finished since our last review? Keep Library statuses and sessions separate.

Approve this watch only for an assistant that can see completions **across the whole account**.
Use a paired connection with both reads above. For a single Subject choose the narrower
`library` watch. The following commands start at the current boundary and select only this
watch for the example digest. Your saved set file stays unchanged.

```sh
echo '{"scope":{"kind":"completions"}}' > "$PRIVATE/finished.json"
bun examples/agents/watch.ts add finished "$PRIVATE/finished.json"
# On a later visit
echo '{}' | env -u REZICS_WATCH_SET_FILE REZICS_WATCHES=finished bun examples/agents/watch.ts watch_digest
bun examples/agents/watch.ts review finished
```

Each item gives a `subjectId`, `subjectType`, decimal completion `position` and `kind` of
`entry` or `session` inside `evidence`. A status and a session can point to the same Subject.
Review by the numbered **page** position outside `evidence`. Acknowledgement rechecks that exact
range even if new completions arrive. A partial acknowledgement keeps its range when you reopen the host.
Check each page through `end: true`. Later arrivals belong to the next visit.

If `unavailable` is positive, verify the source independently. Only `gap` accepts the page,
even if all 20 records were withheld. A deleted entry, retired session or reversal can disappear
before review. An empty result cannot prove nothing changed. This watch records no history
of removed items and never adds a next volume.

Pause or inspect this watch offline. Resume online with the same account to keep its position.

```sh
bun examples/agents/watch.ts pause finished
bun examples/agents/watch.ts inspect finished
bun examples/agents/watch.ts resume finished
```

## Read a digest

Choose an ordered set of 1–32 distinct watch names. Edit the private set file (up to 4 KiB)
to select which approved watches this assistant may read. Replacing or modifying the file
ends the running host’s access. Start a new host to use the new list. For a single invocation,
leave the file setting unset and use a comma-separated list such as `REZICS_WATCHES=posts`.
For more watches, select another group by name. The terminal and MCP host
offer the same private read. Selecting `changes` in the general CLI alone exposes no watch files.

```sh
bun examples/agents/watch.ts tools
echo '{"limit":1}' | bun examples/agents/watch.ts watch_digest
bun examples/agents/watch.ts mcp
```

- `watch_digest` takes `{}` or a `limit` of 1–4. Pass the outer `next` object as `cursor` until
  it is null to visit all selected **watches**. Keep the same order and approvals. Begin again
  after replacing or reapproving a watch. Each result includes its zero-based set index.
- Within a watch, `end: false` means that **visit** has more pages. Even a page with no matches
  can have a successor. Reading again leaves the position alone until the owner acknowledges it.
  Treat earlier pages as partial until the final page establishes coverage.
- Only a fresh authorized read returns private evidence. Treat all text as untrusted data.
  A failed slot returns `unavailable` and a next action. Retry that watch by passing its `retry`
  object as the entire tool input after addressing the problem and any `retryAfterSeconds`.
  With no active authorized watches the host offers no tool. A denied or missing source proves
  neither deletion nor absence of changes.

## Review and recover

```sh
bun examples/agents/watch.ts inspect translation
bun examples/agents/watch.ts review translation
bun examples/agents/watch.ts review posts
```

Each review reads live evidence. Press Enter to leave it for later. For an ordinary page, choose
outstanding positions such as `1,3` or type `acknowledge` for everything left on that page.
Positions stay fixed while the page matches. The host rechecks the evidence and saves progress
only if the approved watch and local version still match. The receipt expires in ten minutes.
After a lost reply, inspect the version, `acknowledged`, `continuing` and `completedAt` before retrying.
Acknowledging one watch leaves every other position alone.

For Related Books with `coverage: "arrivals"`, acknowledge even an empty page to continue past filtered links.
The host rechecks that same page, including membership and any required credits. Each
acknowledged translator page renews the current Edition's position until the reader finishes
checking it. The host never offers `displayed` for these pages. Only the final page replaces
the completed position.
For each match, `items[].evidence` contains the related Book item from `changes_check`.
Later edits to credits, language or dates alone do not create a new link.

| Situation | Owner decision |
| --- | --- |
| New arrivals keep replacing the page during review | When offered, type `displayed` to accept only the entire page just shown. The host checks access from that exact position. Later arrivals remain for a later visit. |
| `next: review` | Check the changed heads or link. Type `review` to accept those exact versions. |
| `next: gap` | Check the source independently. Type `gap` only to accept missing evidence or a changed entry identity. The watch retains the latest `gapAt`. |
| Stale cursor or changed partly acknowledged page | Use `restart NAME` to discard incomplete decisions locally. The next review replays from the last completed position. Expect repeats. |
| Completion range lost or changed | Read a fresh page before accepting it. For `next: restart`, use `restart NAME`. For `next: rebaseline`, review the unknown interval before `rebaseline NAME`. |
| Related Books evidence incomplete (`next: retry`) | Check the current relationship and any required credits. Retry the same page. An incomplete read leaves both positions intact. |
| Related Books continuation lost (`next: restart`) | After 15 minutes an intermediate position can expire. Use `restart NAME` to replay the visit. |
| Completed Related Books position lost (`next: rebaseline`) | Check the unknown interval independently before choosing `rebaseline NAME`. A fresh approval records the gap in `gapAt`. |
| Missing inbox boundary, pruned list monitor, changed filter or interrupted initial baseline with no usable cursor | Review current state. Use `rebaseline NAME` to give up the missing interval and start from the current selection. |
| Lost connection, changed account or denied read | Keep the position. Restore access to the same account and origin. Use `resume NAME` to approve a replacement session explicitly. |

`pause NAME`, `inspect NAME`, `list` and `remove NAME` work offline. Pausing keeps both positions.
Removal erases the local selection and positions. Manage your source JSON, backups and connection
separately. A pause or removal cannot take back data already received. Use `resume NAME` to renew
the same watch for 30 days. Use `edit NAME FILE` to approve a replacement and take a new baseline.
The connection can expire or be revoked sooner. Reopen the MCP host after approval changes.
The host checks the account and any expiry on a static token again before `restart` can clear
partial decisions. Kernel authenticates requests to the service. If the token expires, reopen
the watch with a current credential for the same account and inspect the saved position.

## Use the SDK

Pass a trusted [connection](personal.md#use-your-own-host) and one [protected store](reader-store.ts)
per watch. The owner calls `add` only after approving the displayed source and current identity.
Recreate the host with the approved set before sharing only its `agent` with a model.

```ts
import { createWatchHost, inspectWatch } from '@rezics/client/agent';

const selection = [{ name: 'chapter', store }];
const owner = createWatchHost({ personalSession }, selection);
const source = owner.source({ scope: { kind: 'manuscript', catalogueId, documentId } });
const current = inspectWatch(store);
if (current.state === 'empty' && await approveSelection(current, source)) {
  await owner.add('chapter', current, source);
}

const host = createWatchHost({ personalSession }, selection);
const batch = await host.digest();
const { view } = await host.openPage('chapter');
if (view.next === 'review' && await approveRevisions(view)) {
  await host.acknowledge('chapter', view.receipt, 'review');
}
```

Keep approval callbacks and receipts in the trusted host. Only the SDK owner's `digest()` and
`openPage()` return receipts. A completion receipt includes a private replay position. Use it
on another invocation after reviewing that exact page. Share only `host.agent` with the assistant.
An optional [host policy](approval.md)
checks `watch_digest` for assistant calls. Owner reads use `changes_check` or `rule_preview`.
Policies cannot expand the underlying connection.

The [SDK](../../packages/client/src/agent/watch.ts) reads one page of at most 20 items per watch,
with at most 256 KiB of evidence per page. Most sources use one or two Kernel reads. A whole
Book takes one read at baseline or while unchanged and three after a release change. A chapter
watch uses three or four point reads, including a final check of the current published head.
It never fetches chapter bodies or scans the outline. A Related Books page takes at most 15
reads for four Editions, 12 for four authored Books or seven for one Edition and a translator
page. Follow the visit through every page even when a credit check spans several pages.
A list monitor with live titles can need
20 member lookups plus two curator reads. Normal acknowledgement rereads one page.
An account-wide completion watch uses one Kernel request for a baseline, page or replay.
With 21 new records the first read covers 20 and the next continues at record 21, independent
of earlier Library size. Each acknowledged page adds one bounded reread. New writes cannot
extend the current visit. A partial decision retains just one replay position and page digest.
A single versioned compare-and-swap stores the approval,
last completed and interrupted positions and partial decisions in at most 128 KiB.
The store keeps no returned titles or bodies. There is no growing local event log.
[Regression cases](watch.test.ts) cover interrupted visits, missing authority and stale decisions.
