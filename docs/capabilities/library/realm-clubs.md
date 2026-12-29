# Run a reading club in a Realm

Start at the Realm’s **About → Reading club schedule**. A manager can add the first meeting,
edit dates and assignments, and open [Members](../../../services/kernel/src/community/docs/members.md).
The roster requires current `realm:manage` rights. A participating member sees the readings,
with no roster. Joining and leaving use [Realm membership](../../../services/kernel/src/community/docs/membership.md).
Following a Realm, opening a guide, voting and saving a challenge leave membership unchanged.

## Invite a reader

Open **Invite readers → Copy link** and send the invitation yourself. It contains the Realm ID
and schedule heading. The recipient opens the Realm with their own permissions, chooses whether
to join and can return to the link after joining. The invitation carries no meeting details, member
list or grant. REZICS sends no message.

## Connect a guide

1. In a [public Collection](collections.md#reading-club-schedules), copy the link to **one entry**.
   Two meetings about the same Edition can use different entries and different discussion prompts.
2. In **Edit reading club schedule**, choose the meeting date and exact Edition. Add the stopping
   point and paste the public entry link. Members see the links you save. Leave private invitations
   and personal notes out. Save the schedule and return to About.
3. Open the reading guide from the meeting. The [public entry](collections.md#share-a-public-occurrence)
   rechecks disclosure. Withdrawal, unlisting or a missing entry can make the link unavailable.
   The meeting remains in place. Repeating a meeting starts with blank links.

Use **Start a discussion about this meeting** for a chapter conversation. Review the intended
audience before copying anything from the [private preview](../../../apps/web/src/community/realm-page-lifetime.md).
After publishing, a manager can paste the Thread URL into **Meeting discussion link** and save.
**Open meeting discussion** reopens the earlier conversation. The Realm link in a discussion
in this Realm returns to its meeting. Link the Thread or a specific reply from the corresponding
Collection entry. Keep a separate conversation for each stopping point. The Realm schedule
has no copy of anyone’s progress.

## Take meetings to a calendar

Select **Include in agenda** for each date. Inspect the preview, optionally check **Ask my calendar
to remind me one day before**, then download the calendar and import it into a personal calendar.
The private all-day events contain the Edition title and assignment. The optional display alarm
uses a generic label. Calendar apps decide how to import and show alarms. A download is a snapshot.
Recheck the schedule after changes and replace outdated events. REZICS sends no reminders.

## Choose the next book

**Start a next-book poll** opens the Realm’s [discussion composer](../../../apps/web/src/threads/authoring.md#community-polls).
The composer reads Home again to confirm current participation and schedule access. Each distinct,
disclosed Edition appears once, in schedule order. An empty picker lets you add another book. Search
the catalogue or paste an exact Subject link. Replace any candidates, add a title, check the audience
and section, and optionally set a closing time. Publishing creates one Thread with the poll.
Dates, assignments, guide addresses and participants stay out of the proposal.

Copy the Thread link. A manager can attach it to a meeting in **Poll discussion link**. Members use
**Vote or see results** to open the discussion. The Realm link returns to the same meeting when
the Thread belongs to that Realm. The destination checks which choices, counts and actions are
available. A reader can change or withdraw a vote until close. The separate **Polls** directory
requires its own grant and only lists public discussions. Closing a vote never edits a schedule.
The manager chooses and saves the next Edition.

## Personal agents

Use the caller’s authenticated [Kernel client](../../../packages/client/src/index.ts). Confirm the
exact audience and requested change with the reader. Never infer permission to publish a proposal,
vote, join, leave or disclose a roster from a request to read.

| Task | Typed operation and result |
| --- | --- |
| Inspect the club | Set `realm = client.realms({ realmId })` and read `home = await realm.home.get()`. An absent `presentation.readingSchedule` gives no schedule. A null value means unavailable. Use only meetings disclosed by that response. `realm.members.me.get()` reads the caller’s membership. |
| Manage members | `realm.members.get({ query: { cursor } })` is manager-only. Continue with the returned cursor, even after an empty page. Join through `realm.membership.post(undefined, options)` or leave through `realm.membership.delete()` only on request. A 202 accepts work. Recheck membership. |
| Invite or export | Share only `/{locale}/realms/{realmId}#realm-reading-schedule` on request. Pass selected disclosed dates to [calendarSelection](../../../apps/web/src/community/reading-schedule-copy-calendar.ts). When valid, `readingAgendaFile(selection, reminder?)` returns the local calendar text. Omit the optional generic reminder label unless requested. |
| Save the schedule | `realm.patch({ readingSchedule }, options)` replaces up to 12 meetings. Use the quoted current `home.data.realm.headRevisionId` in `if-match`. Each meeting has `id`, `date`, `editionId` and `reading`. Preserve `guide: { collectionId, memberId }`, `discussionThreadId` and `pollThreadId` when keeping existing links. Avoid overwriting a meeting whose Edition was withheld. |
| Publish a poll | Use `client.threads.post` with the approved discussion opening, `placeId: realmId` and `poll: { question, options, closesAt? }`. Choose 2–16 distinct `{ kind: 'subject', subjectId }` options. Keep the returned Thread ID for the manager. |
| Vote and return | Set `poll = client.threads({ id: pollThreadId }).poll`. Read `poll.get()` and check `actions.vote` and `own`. Use `poll.ballot.put({ optionId, expectedRevision: own.revision }, options)`. Supply the option’s ID for a vote or null for withdrawal. Only an authorized author or moderator can use `poll.$close.post(undefined, options)`. Read again after the change. |

For keyed commands, `options.headers['idempotency-key']` is a quoted fresh key. Repeat the exact
operands and key after an uncertain result. Refresh the observation after a conflict.
[Community poll authority](../../../services/kernel/src/content/reactions-contract.md#community-polls)
also applies to personal agents.

## Bounds and disclosure

The [meeting schema](../../../services/kernel/src/community/reading-schedule.ts) allows three optional
addresses per meeting. It stores only native IDs on the existing Realm revision. The editor
discards title slugs, cursor and return parameters. A link describes where the manager wants
readers to go and supplies no evidence of availability, shared ownership or matching content.
The [schedule](../../../apps/web/src/community/reading-schedule-view.tsx) renders at most 12 guide
links and 24 Thread links without reading their destinations. A poll draft uses the same single
Home observation, with at most 12 Edition choices and no search across the club’s catalogue.
The [route examples](../../../apps/web/src/stories/realms/readers-across-languages/reading-club.stories.tsx)
include two meetings on one Edition with distinct guide entries.
