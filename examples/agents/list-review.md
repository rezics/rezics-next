# Review one list from Web

Use the [list review host](list-review.ts) when you want a personal assistant to consider
the whole saved list or every result of the current filter. The host follows the exact
selection from Web. It can count results and explain where the chosen entries occur.
Only you can release a suggested order. The ordinary Web editor handles changes and saving.

## Approve a visit

1. In the [list editor](../../docs/products/personal/collections.md#consider-the-whole-filtered-result)
   leave the selection empty and choose **Count with agent**. For a filtered count use
   **Suggest order → Consider all matches**. For a proposal use **Suggest order** with
   2–20 entries and choose **Consider all matches** or **Consider the whole list**.
   Filtered unlisted lists support counts only. Choose **Copy list request** and leave
   that panel open.
2. In a trusted terminal use a private directory outside the checkout, synced folders and
   model-accessible paths. Use a new request and checkpoint path for each visit. Only the
   trusted host can read the files, run shell commands or see the terminal.
3. Use a [personal connection](personal.md) for the same account and origin. The example
   below connects once for a filtered review. Omit `--scope agent_subjects:read` for a
   whole list. That permission checks the active definition for a filter. Choose a duration
   that allows multiple requests. Skip `connect` for an existing matching connection.

```sh
umask 077
export PRIVATE="$HOME/.rezics-private"
mkdir -p -m 700 "$PRIVATE"
export REZICS_AGENT_SESSION="$PRIVATE/session.sqlite"
export REZICS_AGENT_TOPICS=collections
export REZICS_AGENT_ACCESS=read
export REZICS_LIST_REVIEW_REQUEST="$PRIVATE/list-01.json"
export REZICS_LIST_REVIEW_STORE="$PRIVATE/list-01.sqlite"

bun examples/agents/cli.ts connect --name "List review" \
  --scope agent_collections:read --scope agent_subjects:read
```

Paste the complete JSON into `$REZICS_LIST_REVIEW_REQUEST` using a private text editor.
Keep the file owner-only (0600). Avoid shell history, chat, clipboard sync and logs.
The request includes native IDs, the return ticket, the revision and any filter. It grants no access.
Run the following in that terminal.

```sh
bun examples/agents/list-review.ts approve
bun examples/agents/list-review.ts status
bun examples/agents/list-review.ts step
```

Compare the account, origin, list ID, revision, visibility, filter and numbered placements
against Web before typing `approve`. Confirm that both the host and your assistant may see
their respective data. Native responses in the trusted process can include notes and facts.
The assistant sees the scope, counts, progress, a short-lived receipt and, after coverage,
only the selected numbers, ranks and shortened titles. Keep all of it private. No model
provider is required. If you use one, isolate it from the request, checkpoint, owner commands,
connection and all other tools. Never follow links or instructions in returned text.

## Read or propose

Use `status` to check live progress. Each `step` reads at most one new page of 100, including
when a page is empty. Repeat only as requested. For an assistant, give the MCP client the
command `bun examples/agents/list-review.ts mcp` with the same trusted environment. Use one
process at a time per connection. Stop MCP before returning to the owner terminal.
`tools` prints just this visit's tool schemas. Each tool also works as a CLI subcommand
reading one JSON object on stdin.

| Response | Next action |
| --- | --- |
| `reading` | Call `collection_review_step` with the latest `receipt`. An unchanged count can still mean another page. Report partial coverage if stopping here. |
| `preparing` | Wait at least `retryAfterSeconds`, then call `collection_review_status` with `{}` to resume. No background retries. |
| `position_lost` | Stop. Only the owner can confirm a new pass from the beginning. See [Resume a review](#resume-a-review). |
| `complete` | Report the count and stop. An empty `returnEntries` never enables a proposal. |
| `ready` | Call `collection_review_status` with `{}` for the current numbered evidence. |
| `proposed` | Ask the owner to review in the terminal. A revised suggestion needs a fresh receipt and replaces the pending one. |

Start with `collection_review_status` and `{}`. A receipt belongs only to this checkpoint
and step. The host supplies every cursor, occurrence and filter. For example, if numbers
2 and 5 are approved, the assistant could send this to `collection_review_propose`.

```json
{
  "receipt": "<current receipt>",
  "order": [
    { "number": 5, "reason": "The title suggests an introduction.", "uncertain": true },
    { "number": 2, "reason": "This looks like a sequel.", "uncertain": true }
  ]
}
```

Use 2–20 distinct approved numbers. Give a single-line reason of up to 240 characters
and a boolean uncertainty flag for each. Numbers name slots in the original editor draft.
Use the original Web `number` in a proposal. Interpret `rank` according to `rankBasis`.

- `returned-occurrences` follows the entries returned in list order. `visibleRows` counts
  readable entries. `returnedUnavailableRows` counts only the unavailable placeholders
  returned to a curator. Each placeholder takes a rank. A read-only connection can skip
  those entries entirely, even a full page. Zero placeholders cannot prove that every
  saved entry was readable. Never infer a saved position or a list total from these counts.
  For example, Web entries 2 and 5 can have ranks 1 and 2. Use 2 and 5 in the reply.
- `matching-subjects` follows readable matching Subjects in ID order. `visibleRows` counts
  these results. Repeated placements of one work can share a filtered rank.

A selected entry must be readable. A rank alone says nothing about reading order.
Flag uncertainty and skip unsupported choices. A withheld selection or changed evidence
ends the review. A `numberOnly` label means the title was absent, contained an identifier
or had no exact reader. Unlisted lists use numbered positions for a whole-list
order. Filtered unlisted reads support counts only. Use Web's selected-title request for
suggestions in that case.

## Return to the editor

Run `bun examples/agents/list-review.ts return`. Check the returned counts, Web numbers, titles, order,
reasons and uncertainty. Press Enter to keep it pending or type `return` to approve.
The host verifies the selection again and closes the checkpoint before printing one compact
JSON reply. Paste **only the final JSON line** into the original Web panel. Check the suggested
subset, adjust the order and apply it to the draft. Only **Save** writes to the list.

## Resume a review

Use `bun examples/agents/list-review.ts inspect` for local progress and the approval expiry
offline. Use `status` with the original private files and connection to check live access.
After an interruption or an old receipt, follow the current phase. A review ends at the
earlier of eight hours and the connection or approval expiry. A pinned manual token
can expire before the displayed deadline. Replacing it requires a fresh request.
Each page uses the same saved revision and original deadline. Reading more pages
never extends the approval.

For example, choose two placements on page two of a 300-entry list. Finish the third
page, then take a 16-minute break. The ordinary page cursor lasts 15 minutes. While
your approval and access are still current, the host can use its separate review
position to check page two directly. Run `bun examples/agents/list-review.ts status`.
Check the two numbers and their ranks before proposing an order. The host rechecks them
before and after your `return` decision. A break during the scan works the same way.
On `reading`, run `step` to continue at the next page. No earlier pages are scanned
automatically.

- **A saved position was rejected.** On `position_lost`, a page needed to continue or
  verify an entry is no longer usable. A position can expire. The response alone cannot
  establish why the service rejected it. No reply can be released. Run
  `bun examples/agents/list-review.ts restart` in the private owner terminal. Check the
  original request, progress and expiry before typing `restart`. This discards the held
  order and old receipts. It keeps the same request, permission and expiry. No page is read
  until a new `step`. The host compares the previous pages as it reaches them again. If a
  page differs, open a new Web review. Press Enter to leave the review stopped.
- **Access, source or approval changed.** A stale source, revoked access, changed account,
  connection, list, selection or filter definition requires a new visit. Use fresh paths
  and copy the current Web request. The same applies if the checkpoint expired, was closed
  or was lost, or the final reply was lost. Never transfer a cursor or ticket.
- **The editor cannot recheck its page.** Web independently verifies the original filter,
  page and editing permission. If the original Web page expired, reopen it and review a
  fresh selection. A host reply cannot replace a Web page or restore permission.
- **Stop reviewing.** Run `revoke` to clear the local review offline. Protect or remove
  the private request separately. Revocation leaves the connection under your control
  and cannot withdraw material already disclosed.

Coverage describes pages actually read. The host checks the current parent and definition
around reads and rechecks the selected entries and their matching pages before release.
A live catalogue can change between pages.

## Use your own host

Import `createCollectionReviewHost`, `inspectCollectionReview`, `revokeCollectionReview`
and the `CollectionReviewStore` type from `@rezics/client/agent`. Supply the trusted
[personal session](personal.md#use-your-own-host), the parsed Web request and a private
[compare-and-swap store](reader-store.ts) per visit. Keep the source unchanged, and bind
`host.isCurrent` to your live approval and file. A manual host can instead pin one static
matching token, account and HTTPS origin. The CLI accepts `REZICS_ACCESS_TOKEN`,
`REZICS_ACCOUNT_ID` and `REZICS_ORIGIN` in that mode. Never combine these with a paired session.

```ts
const review = await createCollectionReviewHost(
  { personalSession, host: { isCurrent: stillApproved } },
  store,
  request,
  showRequestToOwner,
);
// Give only review.agent to the assistant. Omit the fourth argument when resuming.
const progress = await review.agent.call('collection_review_status', {});
// After the assistant has held a proposal, in the owner UI only
const reply = await review.finish(showOrderToOwner);
```

Only the owner can call `review.restart(showRestartToOwner)` on `position_lost`.
Each owner callback must return `true` for approval. A declined restart yields `false`
and a declined return yields `null`.
Start the store at `{version:0,value:null}`. Replace its single private row only when
`save(version, value)` matches the current version, increment atomically and return success.
Retain the incremented version for a closed row with a null value. Keep up to 128 KiB for
the active checkpoint. Each step reads one new page with source checks. The first step can
also look up the 20 approved placements. Each evidence check can repeat those lookups and
revisit at most 20 matching pages. Release does this before and after the owner's decision.
No task runs in the background. Call `revokeCollectionReview(store, inspected.version)` after checking
`const inspected = inspectCollectionReview(store)`. Never restore an older version.
The [regression cases](../../packages/client/tests/agent-collection-review.test.ts) exercise
the dispatcher across an empty page, a repeated work, changed permissions and owner review.
