# Find fic and review a year

[Find fic](find.tsx) searches the reader’s own Fic entries. [My year in fic](year.tsx) counts private finishes. Both take the host’s [current shelf](../shelf.ts) and open an exact entry for review or correction. Only the shelf owner handles saving. Neither view fetches a story, reads protected Post text, requests a group membership list or sends activity to anyone.

## Start from a work

[The catalogue link](../../../features/catalogue/fic-link.tsx) appears on Global works and fictional characters, including either eligible side of Compare and the story shortlist. [The address](entry.ts) carries the locale, `/collections?view=fic` and one public selector. It omits the referrer, other side, labels, criteria and return state.

- A `subject` matches the saved `fandomId` or `subjectId`. A `character` must occur in `characterIds`. A similar name, a translation or a redirected preview cannot establish the link.
- If the public label cannot be read, keep the exact identifier. Removing the selector broadens the current search. Keeping a new entry from this search suggests only the public work or character in the editable draft.
- An unscoped search starts from Lists. Text, conditions and cursors stay in the current visit. Changing the query starts over. Opening and closing an entry keeps the query. A new shelf from the same owner reloads the results. The host must remount on a change of reader.

## Conditions and missing evidence

Use [`initialFilter`, `validFilter` and `findFic`](match.ts) from the [public entry](index.tsx) on entries authorized by the reader. Validate the typed filter before matching. Give an assistant the reader’s chosen fields and the resulting decision and reasons. A search is never permission to disclose a full record.

1. Honor [the original story requirement](../model.ts) before matching. Keep an unmet or incomparable requirement out of both result sets. An unset boundary can appear under **Needs checking** if the reader requires confirmed progress.
2. **My reading status** uses the [last reading in the saved order](../model.ts), just like My shelf. No readings means **For later**. An earlier pause or a corrected date cannot override a later stop. **Publication status** uses the version’s saved completion field independently.
3. Free text looks for one substring in the saved label, author, version, fandom, characters, relationship, tags, language, warnings, source, reason, version note or any individual reading note. Check every reading even if the version also matches. Return the version once. For a reading match, explain the fields without quoting the query or notes.
4. Apply every condition. Up to 12 includes and excludes compare whole values after Unicode NFC normalization, lowercasing and collapsing whitespace. A relationship keeps its order and punctuation. Spaces around `/`, `&` or `×` do not distinguish terms. A character, trope or warning must match an individual list member. Word limits include both endpoints.
5. A contradiction drops the entry. A missing field leaves the condition unknown even for an exclusion. An explicit empty warning list means the reader recorded no warnings. It makes no claim about an external source. Uncertain results stay separate and can be hidden. Open an entry to check or correct its details.

### Return to a reading note

Keep up to 64 matching array positions with the item ID and revision in the current [visit](../panels.ts).
Never copy them to the address, history state, a request or an export. They have no independent
identity. [Open the current version](../record.tsx) through the owner's shelf. Only the same
uncovered revision can use those positions. After a change, search again.

In [My readings](../readings.tsx), show matches in the usual reverse order with the original
numbers and dates. A correction still addresses the original array index. Keep the full history
available. The [repeated notes story](../../../stories/lists/fic.stories.tsx) places the same cue
in two covered records and twice in an eligible version beyond the first page. The saved address
and chapter progress are independent of the search.

## Count dated finishes

Run [`startYear` and `addYearPage`](recap.ts) with the selected four-digit calendar year and each accepted page exactly once. Count only sessions explicitly marked finished with a `finishedAt` date in that year. Count a saved entry once, even across several finishes. Each dated finish after the first dated finish of that entry is a reread, including when the first finish was in a previous year. A translation saved separately stays separate. Undated finishes from all years have their own correction count.

Reader-entered finishes contribute even when an entry is waiting. Hide covered titles from recent finishes, rereads and correction links. A saved Post reference is a private link count per finished entry. It says nothing about the Post’s current availability, content or author. Keep the recap and these private links inside the authorized view.

Sharing starts only after the last page. Present the exact [`yearText` preview](recap.ts), initially just the year, a coverage line and finish count. Readers can change the selection among finishes, different entries and rereads. Selecting nothing disables copying. Only the reviewed text goes to the clipboard on request. Closing resets the selection. Publication is a separate user decision.

## Work and continuation

[`useScan`](scan.ts) reads one page at a time and follows the next cursor even after an empty page. A search stops at a page with results or an exhausted shelf. Next continues from that page. Previous uses the [bounded eight-cursor trail](../../../search/visited-pages.ts). A year continues to exhaustion. Both pause after 25 pages per activation and allow an earlier stop. Accept each page and its continuation together. Retry a transport failure from the last accepted cursor. Changed scope, invalid cursors and repeated cursors in one activation require a fresh start. Discard obsolete responses and partial reports.

Each page returns at most [20 entries of up to 32,768 draft bytes and 64 sessions each](../../../../../../packages/operations/src/fic.ts). An activation accepts at most 500 entries. A complete visit takes one sequential read per source page including empty pages, plus one optional public preview for a catalogue selector. Filter work grows with entry bytes and active conditions. Year work grows with the number of entries and sessions. Retain a page of results or twelve monthly totals, counters, three recent entries, three frequently reread entries and one possible correction. Never accumulate the shelf. A completed pass reflects the records read in order. Concurrent edits can change a later pass.

In the [paused serial stories](../../../stories/lists/fic.stories.tsx), search for “Patreon” with
**Paused** and **In progress**. The only eligible version is at position 27 or 527. Continue
after 500 in the longer visit. Choose **Stopped** to recover an earlier note after a later stop.

The [focused stories](../../../stories/lists/fic-discovery.stories.tsx) exercise opposite pairings, friendship, missing warnings, a covered work, a character selector beside names without a link, a sparse continuation, the pause after 500 entries and an interrupted year.
