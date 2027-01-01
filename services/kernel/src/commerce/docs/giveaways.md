# Free book giveaways in development

An operator vets the author or publisher, their right to distribute one exact file, the allowed terms
and the maximum number of readers. A host can then publish a single giveaway from that allocation.
The [asset shop](../../../../../docs/capabilities/economy/asset-shop.md) supplies file verification and private delivery
primitives. Economy promotions discount priced lines. Neither a discount, a catalogue credit, a paid
order nor a personal Library copy authorizes distribution. Giveaways create no offer, order, Wallet
movement, address, transferable asset, public file URL or automatic Library entry.

## Prepare a private example

Use a migrated development Kernel with `NODE_ENV=development`, a dedicated
`KERNEL_ECONOMY_BOOK_ID=test:giveaways`, its `KERNEL_ECONOMY_NODE` and an absolute private
`KERNEL_TEST_BOOK_GIVEAWAYS` directory. Keep it outside the public file tree. Omit that last
setting for the normal unmounted configuration. Production ignores it. Leave first-public stacks
unconfigured. Restart the development service and its Website scope composition after a stock change.

In that directory create a file containing exactly the nine bytes of `printf 'The Quay\n'`.
Use its lowercase SHA-256 as the filename. For this synthetic example replace the two sample UUIDs
in `giveaways.json` with the approved host's account ID and a real, readable `schema:Book` ID
from the development catalogue.

```json
[
  {
    "id": "quay-reading-copy",
    "hostId": "019b557a-f0e1-7000-a77c-000000000001",
    "host": "Quay Press",
    "subjectId": "019b557a-f0e1-7000-a77c-000000000002",
    "edition": "Reading copy · English",
    "terms": ["One personal test copy. Please do not redistribute."],
    "limit": 4,
    "file": {
      "name": "quay.txt",
      "size": 9,
      "sha256": "36dcb4705f5082f4ba28abba50663a44f1e263c9d591e96212363e98220f0aff"
    }
  }
]
```

The [inventory contract](../giveaways/contract.ts) accepts at most 32 unique allocations in
256 KiB. Each binds one PDF, EPUB or TXT up to 32 MiB, one to four approved terms of up to 1,024
characters each, and a limit of 1–100 readers. Use a fresh ID for each approval. Altering a published
record hides it and blocks new claims and delivery. Restoring the exact approval restores access to
its original state. Removing stock cannot recall a downloaded file. Keep the original record and file
for as long as downloads are promised.

## Host and reader journeys

Global and participating account homes must be active on the configured node. Both roles require
direct `gate:economy` admission. Hosts also need direct `gate:selling`. Readers need direct
`gate:purchases` for private distribution. No purchase, balance, publisher registration or fee is
needed to enter. Grant only the actions each caller needs. Ordinary scope, delegation, exposure,
account and Book disclosure decisions still apply. The server checks the host again before entry,
claim and each chunk. A host cannot enter their own giveaway.

Open **Book giveaways** from the signed-in account menu at `/{locale}/economy/giveaways`.

1. In **Host a giveaway** (`?view=host`), select an approved edition. Check its Book link,
   choose a future opening, a later close, the number of copies and one allowed license. Review
   before publishing. Web shows local times. Publishing fixes those choices and consumes the
   allocation even if some copies remain unused.
2. In **Browse giveaways**, check the edition, host, dates, file and terms. Accept the terms
   to enter once per account. Save the private ticket. You can withdraw during the open interval.
   A fresh entry after withdrawal receives a new ticket.
3. The open page checks its schedule at closing. The host chooses **Draw winners** once, including for an empty draw.
   Readers can compare their ticket with the final winning tickets. Hosts see counts and winning
   ticket IDs. The directory never lists readers or their contact details.
4. A selected reader confirms the terms to claim. Return to **Draw results** to download the
   claimed copy again while authority remains current. The original bytes and approval must still
   match. Losing, withdrawn, unclaimed and other accounts cannot download it.

## Direct use by personal agents

Use an authorized `KernelClient` from `@rezics/client`. Check current own-account viewer operations
with `bookGiveawayAccess(client, operations)` or inspect the authorized OpenAPI index for
`book_giveaways.*`. Request `subject:read` for every operation except withdrawal.
A caller with a retained ticket and review can still withdraw if the Book or stock disappears.
The [typed commands](../../../../../packages/client/src/book-giveaways.ts) and Web call the same owner.

| Native operation under `/v1/bookGiveaways` | Action under `book_giveaway:` | Input in addition to the common fields |
| --- | --- | --- |
| GET root | read | Optional `after` |
| GET `/stock` | host | Optional `after` |
| POST `/publish` | host | `startsAt`, `endsAt` as UTC ISO strings with milliseconds, `copies`, exact `terms` |
| POST `/draw` | host | None |
| POST `/enter` | participate | None |
| POST `/withdraw` | participate | Current `ticket` |
| POST `/claim` | participate | Selected `ticket` |
| POST `/download` | download | `id`, `review`, aligned byte `offset` only |

`book_giveaway:participate` covers the reader’s ticket from entry through withdrawal or claim.
Check each operation independently. Participation alone cannot download a file or run a giveaway.

For a change, obtain explicit approval for the displayed record and action. Retain the full command,
including `id`, `review`, `confirm: true` and a fresh `key`, before sending. The SDK encodes the
key as a structured `Idempotency-Key` header and selects the operation by `kind`. Reusing a committed
key with changed operands fails. Stop on denial. A stale review requires a new decision, including
after publication changes the stock review to a giveaway review.

Web checks the currently served window once after acceptance, a changed review or an interrupted
reply. Keep delivery uncertainty separate from the latest status, ticket and claim time. Only the user
may repeat the exact outstanding request. A failed check permits Refresh. On a rate limit or an explicit
wait, skip the immediate read. Under the same visit, visible schedule checks observe the next
opening or closing once. Neither a user decision to draw nor a download runs on a timer.
Each observation rechecks the account, credential, admission and the exact reader or host window.
No other page is scanned on this path. A missing or changed review cannot transfer an earlier selection.

```ts
import { sendBookGiveaway, verifiedShopFile, type BookGiveaway, type KernelClient } from '@rezics/client';

function enterAfterApproval(client: KernelClient, row: BookGiveaway, retainedKey: string) {
  if (row.own || row.publication?.state !== 'open' || row.publication.ticket) throw new Error('Refresh');
  return sendBookGiveaway(client, { kind: 'enter', id: row.id, review: row.review, confirm: true, key: retainedKey });
}

function receiveClaimedFile(client: KernelClient, row: BookGiveaway) {
  if (!row.publication?.claimedAt) throw new Error('No claim');
  return verifiedShopFile(row.file, async (offset) => {
    const { data, error } = await client.bookGiveaways.download.post({ id: row.id, review: row.review, offset });
    if (error || !data) throw new Error('Delivery unavailable');
    return data;
  });
}
```

## Bounds and outcomes

Read `client.bookGiveaways.get({ query: {} })` or `client.bookGiveaways.stock.get({ query: {} })`.
Follow `next` as `after` even after an empty page. Each page checks at most eight allocations and one
batch of distinct Book summaries. Unpublished, unavailable or invisible records may leave gaps.
Web follows empty windows up to four pages total under one ten-second deadline.
Cursors bind the portfolio, account and view. Restart on a changed portfolio. Disambiguate
namesakes by edition, host and allocation ID.

The [owner](../giveaways/service.ts) locks one giveaway, checks database time after acquiring it
and uses a unique account entry. Withdrawal fills the vacant slot with the last active entry.
The host cannot supply tickets or randomness. Floyd's algorithm samples distinct occupied slots
uniformly with at most 100 random integer draws and indexed lookups. The committed draw freezes
the result. Each selected ticket belongs to its original account and can be claimed once.
Downloads verify one aligned 256 KiB chunk per request and the client checks the complete digest.

See the [native fixtures](../../../test/commerce/book-giveaways.test.ts) for overlapping draws,
withdrawal, stale terms, altered files and revoked authority. [Web fixtures](../../../../../apps/web/src/stories/commerce/economy/giveaways.stories.tsx)
exercise the mounted route with synthetic responses, including a lost reply, later page and denial.
