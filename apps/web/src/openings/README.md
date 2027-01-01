# Openings in Web

[Visit guide](../../../../docs/products/guides/openings.md) · [Kernel owner](../../../../services/kernel/src/openings/README.md)
· [Page stories](../stories/discover/openings.stories.tsx)

The [route](../routes/openings.tsx) owns private page policy, strict addresses, session
entry and authoring departure. The [workspace](workspace.tsx) uses the current reader,
a bounded trail of page keys and live operation admission. Read again on return. Never put
a bid, availability reply, roster, secret or command key in an address. Pages are private
and excluded from public caches. Directory, standing-match and notice pages can be
empty after eligibility and deadline checks. Follow up to three empty continuations while
the reader remains current, retaining the last visible page for Back. Cycles, expired
cursors and read failures stop the advance.

## Follow the reader

| Entry after the locale prefix | Result |
| --- | --- |
| `/openings` or `?subjectId=…` | Listed venues or a Subject-filtered directory |
| `?view=standing` | [Saved requests](standing/) and reviewed one-venue transfers |
| `?view=mine` or `?view=hosting` | Personal participation or the operator's venues |
| `?view=inbox` | Venues with an outstanding reply or a current booking |
| `?id=…` | Public terms inside the gate, the viewer's participation, and operator totals for an owner |
| `?id=…&edit=request` | Party size, alternatives, optional interval, notice, private ceiling and optional explicit bid |
| `?edit=create` or `?id=…&edit=revise` | Venue, availability, resources and optional automatic response periods |
| `?id=…&view=history` | Past rounds and booking actions. Add `roundId` to retrieve one original receipt. |
| `?edit=studio` | Local [scenario editor](../openings-studio/) and comparison |

[Inbox notices](notices/) are an independent panel on the existing Inbox visit. They read
`view=notices`, distinct from the venue list filtered by `view=inbox`. Return to the same
Inbox entry to recover its filter and keyboard position. Dismissing an update leaves the
underlying decision untouched. A replaced notice reopens its current page automatically.
If confirmation is lost, show that page and the uncertainty together. Retain the
original notice ID and key for **Try again** even after a refresh. A replacement must
never inherit the old dismissal.

Both forms use the [date preference](date-preference.tsx). A whole month starts at
local midnight and ends at the next month's local midnight, including across year
and daylight-saving changes. Read each limit separately in the selected zone.
Switching to **Any time** omits both bounds. A new request must leave time after
its minimum notice. A later confirmation keeps the poll's original notice clock.

The [server adapter](api.ts) prepares the existing session, checks the expected account
and sends the authenticated request to Kernel. On an uncertain result keep the original
command and idempotency key together. Recheck the currently admitted list or venue
without repeating the command. Only a deliberate retry resends the original operation.
On a version conflict the board refreshes the terms before another choice. A confirmed
booking opens its original round receipt. The server is authoritative for deadlines,
availability and seat ownership.

## Author the edge cases

- Follow a listing with no dates. Add the first window, then read it as a participant.
- Open a [saved target](../stories/discover/openings-standing.stories.tsx) with no compatible
  date. Compare it with a venue that has not posted dates. Review the bid and destination.
- In the [studio](../stories/discover/openings-studio.stories.tsx) compare the cost of opening
  together with the single-room options. Revisit the same shift after losing six confirmations.
  Review the supply-only handoff. Keep simulation groups out of the command.
- In [Inbox](../stories/discover/openings-notices.stories.tsx), open an older receipt with the
  keyboard, return, dismiss a replaced update and retry an uncertain result.
- Compare desktop and phone layouts with translated labels. Tab through the exact offer
  and its cancellation action. Check that a revoked reader cannot submit a previous form.
