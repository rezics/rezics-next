# Study from account bookmarks

From **Library → Continue → Account bookmarks**, open a name and choose **Create study card**.
Check the saved paragraph and write a question it answers. The same entry opens at
`/library/continue?section=bookmarks` after sign-in. The [bookmark directory](../activity/README.md#account-bookmarks)
and the [Reader](../../books/reader/progress.md#passage-bookmarks) still own finding and saving a passage.

## Review and repair

- Open **Study cards** for the earliest due question across publications. Recall the answer,
  then **Show passage**. Compare the excerpt, chapter, language and publication. A book title
  describes the current catalogue entry. **Open saved passage** returns to the original block
  in Reader. Back resumes this card with the answer hidden.
- Grade only after revealing a due answer. **Again** adds a miss, resets the interval and
  retries in ten minutes. **Recalled** starts at one day and doubles the previous whole-day
  interval up to 180 days. **Easy** starts at three days and triples it up to 365 days.
  A day is 24 hours from grading on the device clock. The buttons preview the actual delays.
  The next card is the earliest due. When none are due, the next review date stays visible.
  Use **Find a question** to jump to another card. Browsing early and skipping leave the
  schedule unchanged.
- **Edit question** keeps the record. To correct the answer, choose **Change source**,
  inspect another unassigned bookmark on any directory page and choose **Use this passage**.
  Saving the new source restarts practice. A missing bookmark or unavailable passage offers
  retry, replacement and removal without giving credit. Removal requires confirmation and
  leaves the account bookmark intact. Undo restores the previous question, source, schedule
  and counts for the last edit, grade or removal in the current visit. A conflicting tab
  requires refreshing before another write.
- Cards belong to the signed-in reader in this browser profile. They do not sync. Clearing
  site data loses them. Questions are local writing, so avoid shared browser profiles for
  sensitive work. Deleting the account bookmark leaves a removable question with no answer.

## Practice missed cards

Choose **Practice missed cards** to rehearse every card you have marked **Again** at least
once in its current history. The most misses come first, with earlier due times breaking ties.
Check the publication when questions look alike. **Show passage** checks the original answer.
**Done for now** advances after reveal. **Revisit later** sets the card aside even when the
passage is unavailable. At the end, **Revisit marked cards** starts a new round of just those
questions. **Back to schedule** ends practice and hides the answer.

Practice leaves due times, intervals and counts alone, even on a card that becomes due during
a round. The same edit, source reset, removal and undo rules apply. A replacement stays in
the current round. A later session uses its new history. Collapse Study cards to pause.
Opening the source in Reader and going back resumes the round if the deck version still
matches. If another tab changed it, refresh to review the new deck. Closing Account bookmarks,
opening a different card from the directory, reloading or changing readers ends the round.

The [round](study-practice.tsx) keeps only card keys and a count in memory. Starting sorts
at most 256 matching cards in O(n log n). Each step scans or copies at most that many keys.
The first miss beyond the visible directory page costs no extra directory or chapter read
to include. Only an explicit reveal or repair requests an excerpt.
[Why use miss counts?](../../../../../docs/research/product-visits/relearn.md)

## Boundaries and work

[Storage and scheduling](study-deck.ts) keep one IndexedDB value per reader. One card per
catalogue, release and private bookmark ID. A card stores only that key, a question of up to
360 UTF-16 units, due time, interval and counters. A tab compares the version before replacing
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
choice visible. We have no history to calibrate a predictive model and make no claim of
equivalence to Anki scheduling or improved retention.
