# Read together

Start in **Lists**. Open a public curated Collection or paste the link to an entry.
Use **Reading dates** to find the next reading or change the starting day to revisit an
earlier one. Selecting the title opens that exact entry. Two meetings can use the same
book, chapter label and day. Check the entry ID when they look alike.

## Organize the readings

1. Create a curated Collection. Add a separate entry for every stopping point, including
   rereads. Use a specific chapter placement when the edition or language matters.
2. Open **Edit → Schedule** on each entry. Name the stopping point, choose the day and
   put any spoilers in the optional prompt. Paste a discussion link or a link to a specific
   reply. Give each stopping point its own Thread or Post. Reusing a link shares that
   discussion’s reactions. A Thread can have a different audience from the guide.
3. For a paragraph, open **Visible passage**. Paste the exact chapter link copied from
   Reader. Enter the passage number and total shown by Reader’s Find tool. This references
   the published chapter and the ordinal of a visible text block. Keep private bookmark
   names, text and positions out of the note. Check that the chapter you cited is the
   intended edition. Reader determines whether each visitor may open it.
4. To offer a challenge, select **Club challenge** on the entry you will share, choose
   other scheduled entries on this editor page and set **Read at least**. The entry itself
   counts. An existing choice outside this page retains its ID until explicitly removed.
   **Apply** changes the draft. Check the entry IDs and links, then save the Collection.
5. Link the public entry from a [Realm meeting](realm-clubs.md). Use the Realm to invite
   readers, manage members, choose the next book and reopen an earlier discussion. A
   reader who wants to find a partner can [opt in for a Book](reading-matches.md).

## Read and respond

Open the assigned entry. A cited passage shows its number and total. **Open in Reader**
checks the pinned chapter and access. A signed-in same-tab visit can jump directly to the
passage after Reader checks the release, body, language and visible block count. Use
**Schedule** to return. In another tab or as a guest, use **Find → Visible passage** and check
the total yourself. A [calendar download](collections.md#reading-club-schedules) can ask
your calendar app for a reminder. It contains the guide entry link, never the prompt or passage.

In **My progress and question**, check **Finished this reading** and save. Your private
mark applies to the guide entry, typed target, stopping point, placement and any passage.
Moving the deadline preserves it. A later meeting on the same book starts separately.
The date, printed chapter number, whole-book status and a mark on another edition cannot
release the discussion.

The prompt and the discussion each have their own reveal. To read the reactions as soon as
you finish, choose **Show reactions here when I finish this reading** in **Chapter discussion**.
The guide waits for an exact saved mark on this shelf, including a matching mark that arrives by sync.
An unsaved checkmark cannot reveal a reply. Clear the choice to cancel. It applies once on this
visit. A different account, assignment, guide revision or linked discussion starts concealed.
The prompt remains closed. Without this choice, select **Read reactions** after saving.

**I read another edition** offers only finished chapters saved under
a different edition or directly under the same book. The catalogue must link both placements
to one book. A reprint in a different book does not qualify, even if the chapter is identical.
Open both chapter links and confirm only if you reached the same stopping point.
The guide checks both placements again. Confirmation lasts for one reveal and leaves
both your completion and your challenges unchanged. Hiding the reactions restores the warning.

A reading in progress, a reread of the same placement or a passage cannot stand in for this
chapter. Missing, conflicting or uncertain work links leave **Reveal reactions anyway**
available with the warning. If a saved reading has no work link, open it and save it again
after the catalogue establishes the link.

The guide reads the linked discussion only after the requested reveal. A missing reply
stays unavailable. **Open discussion** opens the link in another tab for the full conversation
and replies. Voting and replying use that destination’s permissions and visibility.
The spoiler controls guide reading order. Anyone admitted to a note or discussion can still
read it directly. Keep sensitive material out of the title and stopping point.

## Choose a challenge

- For the group’s rule, open **Club challenge** on the shared entry. Check the required
  count, entries and current progress, then choose **Save challenge**.
- For your own rule, check up to 12 readings in **Reading dates**, including later pages.
  Choose **Review plan → Set a challenge**, set the minimum and save. Calendar download
  is optional. You can replace your personal challenge for that guide.
- Return through **Lists → My challenges** or **Reading dates → My challenges**. Open a
  reading, save or clear your finished mark, then **Check progress**. Each exact entry
  contributes at most one, even on a reread. The fraction shows finished readings out of
  all choices. Reaching the minimum completes the challenge. Clearing a mark can reopen it.
  A missing reading or a mix of revisions leaves completion unconfirmed. Review a changed
  group rule at its shared entry before replacing the saved rule.
- **Remove challenge** asks for confirmation and leaves your readings in place.
  Each shelf holds up to 12 challenges, one personal choice per guide and one group
  choice per shared entry. The [12 reading saves](collections.md#preparing-for-one-reading)
  are shared across guides. Removing a finished reading also removes its credit.

Anyone using this browser can see guest saves. Signed-in saves follow **Lists → Club readings**
[sync controls](collections.md#sync-selected-club-readings). The club sees no list of participants,
marks, questions or challenge results. Saving never joins a Realm or makes a partner request.

## Personal agents

Use the [typed Kernel client](../../../packages/client/README.md) and the same [schedule
operations](../../../packages/operations/src/resource.ts) as Web. Inspect the installed operations
with the caller’s credentials. The host owns the reader’s approved shelf, presentation and
side effects. Keep guest and account data separate.

| Task | Operation |
| --- | --- |
| Find entries | With a credential-free client, call `client.collections({collectionId}).members.get({query:{readingFrom, cursor}})`. Omit the cursor initially. Follow the returned cursor even after an empty page. Read one public occurrence with `.members({memberId}).get()`. A missing or denied point has no substitute. |
| Edit a schedule | Use `readingTarget(note)` and `readingNote(assignment)` from `@rezics/operations/resource`. On the approved curator client call `.members({memberId}).patch({note},{headers})` with the quoted Collection revision in `if-match` and a fresh quoted `idempotency-key`. Replay an uncertain write with the same key and operands. Recheck the entry before a new change. |
| Manage the private shelf | The Web host reads `savedSessions(owner)` and `readChallenges(owner)`. [saveReading and saveChallenge](../../../apps/web/src/library/collections/reader/collection-public-reading/reading-shelf.ts) compare the previously reviewed value. Pass a null replacement for confirmed removal. Another host can supply its own private marks and choices to the same pure operations. Never publish them to a Collection. |
| Export dates | [readingCalendarFile](../../../apps/web/src/library/collections/reader/collection-public-reading/reading-calendar-file.ts) takes up to 12 checked entries, the site origin and an optional generic alarm label. Omit the label by default. [Realm operations](realm-clubs.md#personal-agents) cover the separate meeting agenda, invitations, membership, polls and return links. |
| Match or withdraw | Use the three [personal match operations](reading-matches.md#personal-agent-operations). Ask before disclosing the account on any Book. Contacting another reader requires its own decision. |

A [schedule](collections.md#reading-club-schedules) can add two optional fields before the
closing bracket, after any discussion address. `challenge=2/ID1,ID2,ID3` uses distinct
occurrence IDs from this guide and must include the shared entry. `passage=7/22@PATH`
uses Reader’s canonical pinned chapter path. Keep that order and the total note within
1,000 characters. Share only reviewed public addresses.

For a challenge, pass the selected guide ID, ordered member IDs, minimum and the shared
entry ID as `anchor` for a club rule. Supply only the approved reader’s marks. A host can
reuse the [bounded check](../../../packages/operations/src/reading-challenge.ts) directly.

```ts
import { checkReadingChallenge, readingStop, readingTarget } from '@rezics/operations/resource';

const report = await checkReadingChallenge(selection, marks, async (collectionId, memberId, signal) => {
  const result = await anonymous.collections({ collectionId }).members({ memberId }).get({ fetch: { signal } });
  if (result.status === 404) return;
  if (result.error || !result.data) throw new Error('Reading could not be checked');
  const { collection, member } = result.data;
  const assignment = readingTarget(member.note);
  if (!assignment) return;
  const stop = readingStop(collection.id, member, assignment);
  if (stop) return { stop, revision: collection.revision, ...assignment };
}, signal);
```

Use `report.state` for completion. The checker takes at most 12 public point reads, three
at a time, compares revisions and checks the live anchor rule. It never follows the
entire guide or uploads the private marks. An unavailable point cannot lower the threshold.

For reactions, apply `spoilerReadiness({kind:'stop',current,saved})`. Fic uses the same
decision function with its own sequence and version coordinates. Never translate between
these representations.

For edition comparison, read the anonymous exact point and call
`readingStop(collection.id, member, assignment, result.data.readingWorkId)`. The optional
`readingWorkId` comes from the [public chapter reader](../../../services/kernel/src/library/reading-work.ts).
Within Global, the holder must be a Book itself or an Edition with exactly one disclosed
`schema:exampleOfWork` target of type Book. The reader checks one holder, at most two
subject summaries and their current observations. Missing, ambiguous or withdrawn evidence
gives no comparison. Never infer the work from series membership, a title or chapter number.

Pass the private marks to `canCompareReadingEditions(current, mark)` one at a time.
Use the work ID as a filter for finished marks on distinct holders. Keep it separate from
the exact completion decision. For the selected mark, [checkReadingCorrespondence](../../../packages/operations/src/reading-correspondence.ts)
takes `{kind:'review',current,revision,counterpart}`, a public point reader returning the
stop with its live work ID, revision and available destination, a private mark lookup and
a signal. After the reader approves both exact stops, pass `{kind:'confirm',reviewed}` to
check again. Each call checks two public points against the original work ID, even when
the collection revision has stayed the same. Discard confirmation on a change of viewer,
marks, assignment, discussion or after one reveal.

Wait for explicit reveal before requesting `client.threads({id})['reading-page'].get()`.
For a named reply, resolve `.posts({postId}).location.get()` first and include its cursor.
Verify the exact post, viewer and current action advice. The opening uses
`client.threads({id}).reaction`. A reply uses `client.posts({id:postId}).reaction`.
Only submit an approved `.put({kind},{headers})` or `.delete(undefined,{headers})` with a
fresh quoted idempotency key. Read back the result. A revealed passage supplies no voting
or posting rights.

## Evidence behind the schedule

- [Bookclubs meeting setup](https://help.bookclubs.com/support/solutions/articles/39000026565-how-to-create-a-book-club-meet)
  pairs material with a meeting date. Its [discussion guide](https://bookclubs.com/blog/how-to-run-an-online-book-club-discussion)
  recommends identifying chapters before opening a thread. Use the date and section together.
  Leave venues, invitations and the group's attendance outside a public guide.
- [The StoryGraph readalongs](https://roadmap.thestorygraph.com/changelog/readalongs-)
  separate forum target dates from progress locks. [One host](https://app.thestorygraph.com/readalongs/143bac0d-9d79-4a29-8a1e-73e34283f1f6)
  explicitly avoids those locks for different editions, audio and rereads. We chose reader-controlled
  disclosure because a finished book cannot identify which scheduled reading someone has reached.
- [BookWyrm's List and ListItem source](https://github.com/bookwyrm-social/bookwyrm/blob/99ffe50c970826ea2398139cfecfe9658477e847/bookwyrm/models/list.py)
  orders approved entries, derives their audience from the list and makes each edition unique
  within it. Keep audience and order with the guide. Edition uniqueness would collapse two
  meetings on the same text. Its group editing rules would also assume a separate membership model.
