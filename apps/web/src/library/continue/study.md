# Study from account bookmarks

From **Library → Continue → Account bookmarks**, open a name and choose **Create study card**.
Check the saved paragraph and write a question it answers. The same entry opens at
`/library/continue?section=bookmarks` after sign-in. The [bookmark directory](../activity/README.md#account-bookmarks)
and the [Reader](../../books/reader/progress.md#passage-bookmarks) still own finding and saving a passage.

Opening Study hides any [comparison](parallel-reading.md) and its notes so a question
can be answered from memory. Finish or cancel a question or file review before switching.
Choose **Compare passages** to pause Study and check the selected pair again. Reopen
**Study cards** to resume the question with its answer hidden.

## Choose an answer

The editor previews the first 1,200 visible characters of the bookmarked block.
Open **Choose answer** to pick a later section or show just one phrase.

1. Move with **Later text** or **Earlier text**. **Start at character** and **Go**
   put a section boundary where you need it. For a sentence that crosses two
   sections, start at or just before its first word. The numbers count Unicode
   code points from one. A combined symbol can occupy several positions.
2. Leave the search empty for this whole section. To narrow it, drag over the
   words with a mouse or enter the exact phrase with its original case and accents.
   Search runs in the displayed section in this browser. **Next match** and
   **Previous match** cycle through occurrences. Check the highlighted words
   against their surroundings.
3. **Use this answer** returns to the draft with the exact preview and position.
   **Cancel** inside the chooser keeps the previous answer. **Save card** commits
   the question and answer choice together. **Cancel** in the editor discards both.
4. Editing only the question keeps its history. Saving a different answer starts
   the card due now with zero counts and drops its logged grades. The same bookmark
   stays in its saved sets. **Undo last change** restores the previous choice,
   schedule, counts and log. Changing the bookmark itself follows the separate
   source replacement rules.
5. **Show passage** checks the bookmark, release, body and visible block again.
   A mismatch gives no answer or grade. Use **Edit question** and **Choose answer**
   to repair a stale choice if the source remains available. **Open saved passage**
   still goes to the original block in Reader.

[Answer selection](study-window-picker.tsx) keeps the search in the open editor.
Only the requested start accompanies the existing study read. Each seek requests
one checked chapter, scans one visible block and returns at most 1,200 code points.
The [locator](study-window.ts) holds a zero-based start, exclusive end and SHA-256
fingerprint of the pinned address and visible text. A leading default excerpt needs
no locator. No quotation enters storage unless the writer puts it in a question.
[Why check the position again?](../../../../../docs/research/product-visits/studywindow.md)

## Review and repair

- Open **Study cards** for the earliest due question across publications. Recall the answer,
  then **Show passage**. Compare the excerpt, chapter, language and publication. A book title
  describes the current catalogue entry. **Open saved passage** returns to the original block
  in Reader. Back resumes this card with the answer hidden.
- Grade only after revealing a due answer. **Again** adds a miss, resets the interval and
  retries in ten minutes. **Recalled** starts at one day and doubles the previous whole-day
  interval up to 180 days. **Easy** starts at three days and triples it up to 365 days.
  A day is 24 hours from grading on the device clock. The buttons preview the actual delays.
  The next card is the earliest due in the queue. If only future cards remain in the queue,
  the next review date stays visible.
  Use **Find a question** to jump to another card. Browsing early and skipping leave the
  schedule unchanged.
- **Edit question** keeps the record for the same answer. To use a different bookmark,
  choose **Change source**, inspect another unassigned bookmark on any directory page
  and choose **Use this passage**.
  Saving the new source restarts practice. A missing bookmark or unavailable passage offers
  retry, replacement and removal without giving credit. Removal requires confirmation and
  leaves the account bookmark intact. Undo restores the previous question, source, schedule
  and counts for the last edit, grade or removal in the current visit. A conflicting tab
  requires refreshing before another write.
- Cards belong to the signed-in reader. Clearing site data loses local changes
  that have yet to sync. Deleting a bookmark leaves a removable question with no answer.

## Sync the study deck

In **Account bookmarks**, **Study deck** shows sync status. Signed-in readers
sync by default and can pause or resume on each device. This includes existing
questions and schedules for that account. Saved sets, the optional
review log and an explicit practice pause travel with them. **Show passage** still
checks the original bookmark. No passage text, search query, open answer, temporary
selection, held card or Undo travels with the deck.

- Wait for **Synced** before switching devices. Already accepted local changes
  survive a connection loss. Reopen Account bookmarks when online to continue.
  An action that needs a fresh bookmark check can still require a connection.
- Different questions can change independently. If two versions disagree on one
  question, its grade or a saved set, open **Review changes**. Compare the questions,
  schedules and counts before choosing the **whole** deck to keep. Use
  [Transfer cards](#transfer-cards) to keep a private copy of local questions first.
  If an editor reports a newer version, copy your unsaved wording before reloading.
- Removals, replacing a card and clearing the review log also sync. **Stop on this device**
  keeps its local copy. Clearing the account copy leaves local copies on each browser.
  [Passage notes](../../../../../docs/capabilities/library/passage-notebook.md#passage-notes) and
  [comparison notes](parallel-reading.md) have their own switches.

The [deck adapter](study-sync.ts) shares one bounded revision for all 256 cards,
16 sets, 256 grades and one pause. Memberships refer to positions within this exact
revision. Merges use stable bookmark keys, never device clocks to choose a version.
A newer local write blocks replacement even during a download. [Design and limits](../../../../../docs/research/product-visits/syncstudy.md)

## Set aside for this visit

**Next card** steps through the queue. A grade takes you back to its earliest due
question, including any you skipped. To keep working past an unavailable or difficult
question, choose **Set aside for this visit** in regular review. This hides the answer
and takes that bookmark out of the queue. Other bookmarks on the same paragraph stay
in place. Nothing is graded and the card keeps its due date and review history.

- Study still counts every due card. **Due in queue** counts due cards you can step
  through, including those whose access you have yet to check. **Held cards** shows
  the questions you set aside, their references and original due times. Even when
  every card is held, you can return one or all of them or start ungraded practice.
- **Check bookmark** looks up the source without reading the passage. **Return to
  review** opens the chosen question with its answer hidden. **Show passage** checks
  access again. Retry, change the source or remove the card if it remains unavailable.
  Returning all resumes at the earliest question. Opening a held question from
  search or the log keeps it on hold until you explicitly return it.
- Collapse Study or come back from Reader to keep holds within this Account bookmarks
  visit. Newly due cards join the queue normally. Midnight never releases held cards.
  Closing Account bookmarks, reloading, refreshing a conflicting deck or changing
  readers ends the holds. Removing a question or replacing its source or file record
  drops its hold. Undo restores deck data without reapplying dropped holds.

The [held list](study-holds.tsx) uses only in-memory bookmark keys. Filtering the
schedule scans up to 256 cards. Each page displays six rows, each comparing the
reference with up to 255 peers. No additional passage requests run on hold or
return. [Why use a visit?](../../../../../docs/research/product-visits/studydefer.md)

## Review log

From the schedule, open **Review log**. Recording starts only when you turn it on
for this deck. The log starts empty even when a card has a hundred reviews.
Once enabled, the log follows the [deck's sync setting](#sync-the-study-deck).

- **Grades** counts each saved choice on a due question, including in **Grade due**.
  **Cards** counts distinct questions by source. **Missed** counts **Again** choices.
  A miss and a successful retry count as two grades, one card and one miss. Opening a
  question, revealing, setting aside or finishing ungraded practice records nothing.
- **Latest first** follows the order of decisions. **Today** and **Last 7 days** use
  the current device time zone and include today. A day starts at local midnight.
  Every filter starts from **All saved grades**, at most the last 256 recorded
  choices across the deck, including retries. Even today's first miss can fall
  outside that limit. **This question only** narrows the results to the open card.
- **Most missed** ranks cards with at least one miss in the filtered log by number of
  misses, then most recent review. Its counts and latest grade cover that range.
  Choose a row to return to the question with the answer hidden. **Practice these
  misses** rehearses each matching card once across all pages, in that order.
  Grades and dates stay unchanged. **Back to schedule** leaves the round.
- Card totals can include reviews from before recording, from a file or beyond
  the limit. A note beside the counts tells you when the log lacks dates for
  reviews or misses. You cannot tell which week they belong to. When **Most missed**
  leaves out a card with a miss, **Practice all missed cards** uses the
  [card totals](#practice-missed-cards) across dates. It respects **This question
  only**. You can also reach those extra cards from **Latest first** when
  misses lack dates, or practise from the whole deck with recording off.
- Entries contain the bookmark key, grade and device time. Questions show today's
  wording after edits. A withdrawn passage or deleted bookmark leaves a question
  you can repair or remove. Revealing checks access again. Removing a card,
  changing its answer or source, or replacing it from a file drops its entries.
  **Undo last change** restores the prior log alongside the cards, even at the limit.
- **Clear log and turn off** requires confirmation. This erases all entries for
  this reader, including from the available Undo. Clearing also syncs when enabled.
  The schedule and totals stay intact. Other open tabs may show an older copy
  until refreshed. A stale tab cannot save changes over the cleared log.

[The log](study-log.ts) compares each selected card's counters with all retained
grades for its key before filtering by date. A full log alone cannot establish
a gap. A view scans up to 256 cards and 256 entries, sorts missed cards in
O(n log n) and renders six rows per page. It requests no titles or passages.
[Comparison and limits](../../../../../docs/research/product-visits/studymemory.md)

## Choose cards

Open **Choose cards** in Study to build a temporary selection across the local deck.
Search questions or paste a publication ID. **Select matches** adds every match across
pages. **Select publication** adds every card in that catalogue and release, including
questions outside the search. Check individual cards to mix publications or leave out
a chapter. Use **Show selected** to inspect the whole selection before starting.

When two translations look alike, **Check bookmark** requests the chapter, language
and current book title where available. You can check again during recall. Each check
describes one bookmark. It cannot establish that the answer is still readable.
The publication reference stays visible even when the description is missing.

- **Grade due** starts with the selected questions due now outside the held list,
  earliest first. Each grade changes the original card. A miss stays scheduled for
  ten minutes later. Cards coming due during the round wait for the next one.
- **Practice all** includes early and held cards in schedule order. **Practice missed cards**
  uses selected cards with misses, including held cards, most misses first. Neither
  action records grades. The counts include questions with unavailable sources.
- **Revisit later** marks a card for another pass within the round. Its due time and
  visit hold stay unchanged. At the end, repeat just those cards in the same mode.
  A missing answer offers retry or repair as in scheduled review. Changing the source
  replaces the selection entry and resets that card. Removal also clears the entry.
- Collapse Study to pause or return from Reader with the same round and a hidden
  answer. **Choose cards** reopens the selection. Cancel to resume or start a new
  round with fresh counts. **Back to schedule** ends the selection. Grades already
  recorded stay in effect. Use [Pause practice](#pause-practice) to save an
  ungraded round across visits.

[Selection](study-selection.tsx) groups keys by catalogue and publication revision.
Opening compares references with up to 255 peers per card. Searching scans up to
256 local questions and references, renders eight rows per page and sorts the
selected misses in O(n log n). Even the last page needs no directory reads.
One explicit check uses one body-free inspection. Card keys, the optional set name,
mode and progress travel with the [round](study-practice.tsx) in memory on Reader
return. No study file changes.
[Why separate selection and grading?](../../../../../docs/research/product-visits/studyscope.md)

## Saved sets

In **Choose cards**, select questions across pages and publications and choose
**Save selection**. Give the set a distinct name. **Save set** keeps those exact
cards for this account. Closing Study, reloading and returning tomorrow keep the set.
Use [deck sync](#sync-the-study-deck) or a [separate file](#transfer-a-saved-set)
to carry a set to another browser.

- Open **Saved sets** and choose a name to replace the current picks. Review the
  selected questions and publication references. Today's due count includes
  held cards. **Grade due** omits them. **Practice all** can include held and
  early cards without grading. The same card can appear in several sets. Each
  has the same schedule and history wherever you grade it.
- Turn off **Show selected** to add other questions. Change the checkboxes and
  choose **Edit set** to review the additions and removals, rename the set or
  both. **Update set** keeps the new membership. **Save as new** makes another
  set. Starting a round alone leaves the saved set unchanged. **Delete set** asks
  for confirmation and keeps all cards, bookmarks and grades.
- A member keeps its place after a question edit. Removing a card, changing
  its source or replacing it from a file drops that member. The set reports
  how many were lost since saving, even if none remain. Select replacements
  yourself. Recreating a question at the same bookmark never adds it back
  automatically. Undoing the card change restores earlier membership unless
  you have since updated or deleted that set.
- A lost member differs from an unavailable passage. **Check bookmark** inspects
  one source. **Show passage** still checks access before any grade. If a
  different tab changed the deck, reload before saving or starting the new
  round. A local write failure leaves the last saved set intact.

The [deck](study-deck.ts) accepts 16 sets per reader with names up to 64 UTF-16
units. Comparison ignores compatibility variants, case and extra whitespace.
Each set stores a name, at most 256 unique member keys and a removed count.
Only current cards can be members. The [list](study-sets.tsx) checks at most
4,096 memberships against the current deck and holds without reading books.
Set changes share the versioned local transaction. A selected round checks
the stored version before starting. [Why keep explicit members?](../../../../../docs/research/product-visits/studyset.md)

## Practice missed cards

From the full schedule, choose **Practice missed cards** to rehearse every card you have marked **Again** at least
once in its current history. The most misses come first, with earlier due times breaking ties.
Check the publication when questions look alike. **Show passage** checks the original answer.
**Done for now** advances after reveal. **Revisit later** marks a card for another pass even when the
passage is unavailable. At the end, **Revisit marked cards** starts a new round of just those
questions. **Back to schedule** ends practice and hides the answer.

Practice leaves due times, intervals and counts alone, even on a card that becomes due during
a round. The same edit, source reset, removal and undo rules apply. A replacement stays in
the current round. A later session uses its new history. Collapse Study cards to pause.
Returning from Reader restores the round only for the same reader and deck version.
Opening Reader from the bookmark list or a comparison returns there with the round
paused. Reopen **Study cards** to resume with the answer hidden. If another tab changed
the deck, refresh to review the new schedule. Closing Account bookmarks, choosing a
different study card from the directory, reloading or changing readers ends the
in-memory round. A deliberate pause remains available to its owner.

The [round](study-practice.tsx) keeps its selection and progress in memory. Starting sorts
at most 256 matching cards in O(n log n). Each step scans or copies at most that many keys.
The first miss beyond the visible directory page costs no extra directory or chapter read
to include. Only an explicit reveal or repair requests an excerpt.
[Why use miss counts?](../../../../../docs/research/product-visits/relearn.md)

## Pause practice

Use **Pause practice** before leaving **Practice all** or **Practice missed
cards**. It saves one ungraded round for this deck for seven days
and returns to the schedule. A new round asks before replacing a saved
one. **Grade due** and ordinary review still use the schedule. Neither can
be paused this way.

1. Open **Study cards** again, including after reloading. Check how many cards
   remain, how many are marked, the next question, its publication reference
   and the expiry time. A bookmark reference distinguishes two cards in the
   same publication.
2. **Resume practice** returns to that position with the answer hidden. It
   keeps the original order even if you have graded a card elsewhere in Study.
   **Show passage** checks access again. A missing bookmark can be marked for
   later or repaired as usual. When only marked cards remain, use **Revisit
   marked cards** to start that pass in order.
3. Pause again to keep new progress. There is no automatic save. Leaving a
   resumed round early keeps the last explicit pause. **Back to schedule**
   warns before dropping progress. Closing the page or switching accounts
   without pausing loses unsaved steps.
4. Finish the resumed round including marked cards to clear the pause. You can
   also confirm **Discard paused practice**. Neither action deletes questions,
   grades or saved sets.

Changing a pending question, choosing a different answer range or removing the
card drops that key from the saved round. Study reports the skipped count. An
undo or a newly created card at the same bookmark cannot silently add the key
back. If no members remain, discard the pause or replace it. A saved set keeps
its own membership rules. Resume never reconstructs a selection from a name.

The [local deck](study-deck.ts) stores two ordered lists with at most 256 distinct
keys between them, the round size, skipped count and expiry. It adds no text,
finished keys, set name, source details, grades or holds to the pause. Neither
transfer file includes it. Use [deck sync](#sync-the-study-deck) to resume on
another trusted browser before expiry. Expiry uses the device clock.
The next deck access removes an expired pause when storage allows.

[Pause and resume](study-break.tsx) each require one fresh directory admission
and the same local deck version. A failed pause leaves the current round and
the previous save intact. Check site storage and retry before leaving. If a
different tab changed the deck, reload to see its version. Only **Show passage**
or an explicit edit or repair needs the source. [Why keep one position?](../../../../../docs/research/product-visits/studybreak.md)

## Transfer cards

In scheduled review or an empty deck, choose **Transfer cards**. Download the deck
before clearing site data. Keep the JSON file private. Anyone who can read the file
can see the account and bookmark IDs, questions and progress. Study never adds
publication text, titles, answers, credentials, holds, saved sets, the current
practice round or the review log.
Anything you type in a question travels with it.

1. In the other browser, sign in to the same account. Choose **Transfer cards**
   and select the file. A different account cannot preview the questions here.
   The account ID guards against mistakes. It cannot authenticate an edited file.
2. Compare the versions for each changed bookmark. New cards start selected.
   Leave a replacement unchecked to keep the local version. Select it to take
   the file’s question, answer range, exact due time, interval, reviews and misses together.
   A difference in position or source fingerprint also counts as a replacement.
   The version 1 file carries the optional range, never the preview text.
   Replacing a card clears its local log entries. Identical cards retain theirs.
   Everything else in the destination stays. A previously removed card can return
   as new. Deselect it to keep it out.
3. **Check bookmark** asks for current metadata on one source. A missing or
   withdrawn source can still have a useful question. Keep it for repair or skip
   it. Import never restores a bookmark or grants access. **Show passage** checks
   the original publication again before grading is possible.
4. Review the totals and choose **Import selected cards**. Study opens the first
   changed question with its answer hidden. **Undo last change** can restore the
   whole previous deck during this visit. If another tab changed the deck, reload
   and select the file again. After an interruption, reopen the same file. A
   completed import will show matches. A cancelled preview writes nothing.

[File handling](study-file.ts) accepts one UTF-8 JSON file of at most 1 MiB,
using the version 1 Study format and the same bounded card schema as local storage.
Duplicate bookmark identities invalidate the file. Selecting a 257th distinct
card blocks the whole commit until the selection fits. Comparing the two sets
uses a map and linear space. [Preview](study-transfer.tsx) compares abbreviated
identifiers once per file against up to 255 peers per row. Each selection
scans at most two sets of 256 cards. Download and preview
each recheck the stored version. Each also makes one first-page directory read
for current admission, as does commit. No file bytes are uploaded. Checking one
source uses the existing inspection path. [Transfer comparison](../../../../../docs/research/product-visits/deckmove.md)

## Transfer a saved set

From **Transfer cards**, choose **Transfer a saved set**. This moves one
selection between your own browsers. Later edits travel only with deck sync.

1. In the first browser, find the set by name and check the member count.
   **Download set** saves `rezics-study-set.json`. Keep it private. Anyone who
   opens it can read your account ID, set name, bookmark references and every
   word typed into the member questions. Removed members contribute only a count.
   A set with no remaining members has nothing to download.
2. In the other browser, sign in to the same account. If you need the underlying
   cards, [transfer cards](#transfer-cards) separately first. Then open
   **Transfer a saved set** and preview the set file.
3. Compare the references and questions. Matching requires the same catalogue,
   publication revision, bookmark ID and exact question text. Progress and answer positions may
   differ. A set uses the destination card’s answer. Recreating the same question
   at the same key also matches because cards have no separate creation ID.
4. A missing key or changed question cannot be selected. For a changed question,
   compare the file and local wording. To recover the original, use **Transfer
   cards** to review the card file, then reopen the set file. Replacing a card
   there also replaces progress and removes it from existing sets. Leave the
   replacement unchecked to keep your local card.
5. Check the members you want, give the copy an unused name and choose
   **Create set**. Only checked matches enter this new set. It starts with no
   removed members. Existing sets, cards, dates, holds and history stay intact.
   Study opens your selection with the usual **Grade due** and **Practice all**
   choices. A match says nothing about current access to the passage.

The [separate file](study-set-file.ts) is unencrypted UTF-8 JSON, up to 1 MiB.
Its closed format has `format` equal to `https://rezics.com/formats/study-set`,
`version` 1, `sourceAccountId`, `name`, `retired` and 1–256 unique `members`
with only `target` and `prompt`. Members plus removed count cannot exceed 256.
It carries no passages or schedules. The account check prevents mistakes with
intact files. It cannot authenticate the contents. Download, preview and save
each recheck directory admission and the deck version. A stale preview requires
a reload. The [preview](study-set-transfer.tsx) compares against at most 256
local cards and shows six rows per page, with differences first. Each visible
reference compares at most 512 bookmark keys across both lists. Saving uses
the [same limits and local transaction](#saved-sets) as a manual selection.
[Why transfer the grouping separately?](../../../../../docs/research/product-visits/settransfer.md)

## Boundaries and work

[Storage and scheduling](study-deck.ts) keep one IndexedDB value per reader. One card per
catalogue, release and private bookmark ID. A card stores only that key, a question of up to
360 UTF-16 units, optional answer range, due time, interval and counters.
A tab compares the version before replacing
the set in one transaction. Only a completed transaction advances the interface. A malformed
value is never replaced by an empty set. The 257th distinct card needs a removal first.
Read, validation, change and one in-memory undo copy touch at most 256 cards. Sorting by due
time costs O(n log n) on load and commit. Unrelated readers, chapters and directory pages
add no work. The limit bounds local storage work, without a throughput claim.

The [directory read](passage-directory-read.ts) checks the expected session and native private
bookmark permission. Listing and inspecting remain body-free. The fifth release uses the existing
directory cursor. Review of a card from that page needs no cursor replay. A preview or reveal
resolves its exact ID in one release of at most 32 bookmarks, checks current chapter metadata
and catalogue, then requests one pinned body. [Study passage](study-passage.ts) verifies the
publication, occurrence, language, revision and bytes with Reader. It takes visible text from the
saved prose block of one checked document (at most 2 MiB), up to 1,200 characters. A concealed,
unsupported or empty block supplies no answer. No excerpt, address or prompt goes in the URL.
Opening the source repeats admission and uses the existing one-visit position transfer.
Changing the reader observation retires the [study view](study-cards.tsx), pending work and undo.

## Reference decisions

The [Anki manual](https://docs.ankiweb.net/manual/studying#answer-buttons) describes recalling
before reveal, choosing a rating with an interval preview and returning from editing.
[Anki 25.09 review state](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/states/review.rs#L63-L96)
computes alternatives from the same current state and handles failure separately from passing
intervals. It also supports memory states and interval variation. These are documentation and
source observations. No upstream implementation is included.

[Readwise Mastery](https://docs.readwise.io/highlights/guides/mastery) offers question and answer
or cloze creation from a highlight, separate practice and independent deletion of the card.
We adopted deliberate conversion and independent removal. The REZICS answer is a fresh excerpt
because a saved address may lose access. Copying text into a permanent answer or generating
cloze prompts would outlive that check. Three deterministic delays make the cost of each
choice visible. The optional log is too limited to calibrate a predictive model. We make
no claim of equivalence to Anki scheduling or improved retention.
