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
| `publication` and `catalogueId` | `agent_progress:read` | Current published head of a hosted Book and optionally one selected chapter |
| `manuscript` and `catalogueId`, `documentId` | `agent_studio:read` | Previous and current Studio revision IDs |
| `knowledge` and `notebookId`, `documentId` | `agent_notes:read` | Two saved heads and outgoing reference IDs added, removed or changed |
| `memo_reference` and `sourceMemoId`, `targetMemoId` | `agent_memos:read` | Directed link and endpoint versions |
| `subject` and `subjectId` | `agent_subjects:read` | Revision number and operation |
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

| Situation | Owner decision |
| --- | --- |
| New arrivals keep replacing the page during review | When offered, type `displayed` to accept only the entire page just shown. The host checks access from that exact position. Later arrivals remain for a later visit. |
| `next: review` | Check the changed heads or link. Type `review` to accept those exact versions. |
| `next: gap` | Check the source independently. Type `gap` only to accept incomplete history or a changed entry identity. The watch retains the latest `gapAt`. |
| Stale cursor or changed partly acknowledged page | Use `restart NAME` to discard incomplete decisions locally. The next review replays from the last completed position. Expect repeats. |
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

Keep approval callbacks and receipts in the trusted host. An earlier digest receipt can be used
on another invocation after reviewing that exact page. An optional [host policy](approval.md)
checks `watch_digest` for assistant calls. Owner reads use `changes_check` or `rule_preview`.
Policies cannot expand the underlying connection.

The [SDK](../../packages/client/src/agent/watch.ts) reads one page of at most 20 items per watch,
with at most 256 KiB of evidence per page. Most sources use one or two Kernel reads. A whole
Book takes one read at baseline or while unchanged and three after a release change. A chapter
watch uses three or four point reads, including a final check of the current published head.
It never fetches chapter bodies or scans the outline. A list monitor with live titles can need
20 member lookups plus two curator reads. Normal acknowledgement rereads one page.
A single versioned compare-and-swap stores the approval,
last completed and interrupted positions and partial decisions in at most 128 KiB.
The store keeps no returned titles or bodies. There is no growing local event log.
[Regression cases](watch.test.ts) cover interrupted visits, missing authority and stale decisions.
