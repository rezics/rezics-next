# Interactive Books

A Gamebook is a hosted Book. Authors add [decisions in Studio](../studio/book-structure.md#interactive-chapter-choices)
and select a [starting chapter at publication](../../../../services/kernel/src/content/hosted-publication.md#gamebook-releases).
The [interpreter](../../../../packages/narrata/README.md) runs in the reader. No separate program build,
publication registry, external narrative service or per-book Worker configuration is required.

## Compare two paths in one draft

In Studio, [play the draft](../studio/manuscript-workspace.md#play-an-unpublished-chapter)
from its opening. In the [signal desk trial](../stories/content/studio/narrata-trial.stories.tsx),
lend the lamp and walk to the quay. Choose **Try another choice** twice, or open **Story state**
on a phone and choose **Rewind here** by the first decision. The previous answer is marked.
Keep the lamp and take the stairs. Both paths take two decisions. Only the first includes a
return to the desk. **Compare paths** shows the first different answers and the counters
that differ at the two stops. **Return to original** puts you back on the quay with the same
return, reply and decisions.

[Inky’s tutorial](https://www.inklestudios.com/ink/web-tutorial/) separates rewinding one answer
from restarting a preview. [Running ink](https://github.com/inkle/ink/blob/master/Documentation/RunningYourInk.md)
distinguishes loading story state from jumping to a named section. In the runtime,
[Story.ChooseChoiceIndex](https://github.com/inkle/ink/blob/master/ink-engine-runtime/Story.cs)
resumes the chosen thread, while a direct path jump resets the call stack by default.
[StoryState](https://github.com/inkle/ink/blob/master/ink-engine-runtime/StoryState.cs)
restores variables, choices and execution stacks together.

Studio therefore retains the actual stop on the first rewind. Reopening just the destination
would lose the detour and replaying the inputs after an edit could reach a different ending.
**Try another choice** follows the last decision with alternatives, skipping forced steps.
Further rewinds share the original stop. Until the paths diverge,
[TrialPlay](../studio/narrata-trial-session.ts) compares each new answer’s ordered option IDs
with the original answer at the same step in the same frozen book. Comparing two
stops reads at most two sets of 128 counters. Returning rechecks the active and destination
placements and reuses the original visits without rerunning their effects. The extra stop lives
only in the [paused trial](../studio/book-structure.md#draft-trials-and-route-inspection).
Starting a new trial or replay replaces it. Recorded inputs remain available in the inspector.

## Reading and returning

The current or explicitly selected release advertises its own entry. At the root, Contents opens on
**Story route**. Switch to **Chapters** to browse the ordinary book, including unvisited chapters and
later endings. Following a specific chapter, part or continuation opens the native outline at that
position. Opening a chapter never chooses an option or moves the interactive cursor. Choose
**Interactive reading** by the chapter title to return to the story. Both modes share display settings.

A guest can try publicly readable chapters in one tab. When tab storage is unavailable, leaving
the page ends the trial. Signing in offers a choice to add the trial to the account and continue it
or keep the account route. The play URL contains only public reader coordinates. The release selects
the program. Chapter, language, catalogue and work return information restores the original reader
destination through sign-in. When a reader enters play from a specific chapter, the back link names
that chapter using the admitted placement, body and language. The title stays out of the URL and
disappears on an account change. If the placement no longer resolves, the link retains the original
address and play can still admit the edition. **Read full chapter** opens the currently displayed chapter at its exact
native body. It returns to the original Contents window only for the same placement. A different
chapter or edition retains the work and catalogue returns independently.
A language change or sign-in replaces a later Contents cursor with a seek to the pinned
chapter. The native reader resolves that placement again and obtains a fresh window for
the current viewer and language. An unavailable chapter keeps the ordinary reader recovery links.
The interactive save and the Library chapter checkpoint are independent. Ordinary reading displays the
default passage and a [disclosure for alternative text](free-passage.tsx). Expanding the alternatives
does not apply a rule. A passage bookmark retains the authored block. A device quotation also
distinguishes matching words in different alternatives. Open the alternatives before searching them.
When a saved quotation belongs to a closed alternative, the bookmark focuses its disclosure.
Opening it selects the exact passage after verifying the text. Moving focus away cancels the
request. A hidden match never falls back to the default text.
In play, changing the [chapter language](language.tsx) replaces the language in
the reading address. Refresh preserves it without appending a visit.

Each decision shows the applicable options. A disabled option may explain what is missing. Multiple
answers are confirmed together. **Keep reading** replaces the active controls with the confirmed
answer and places its consequence below. **Return to this decision** reopens the original visit.
The [reading window](reading-window.ts) holds at most four passages. A detour resumes at the paragraph
after its caller. A jump opens the destination at its heading, even when it restarts the same chapter.
Earlier passages load on request. Scrolling or paging through them leaves the saved visit alone.

The [device position](reading-position.ts) records the current block and fractional offset, scoped by
reader, release, save generation, visit and reading language. Up to 24 recent positions stay on that
device. A tab trial uses session storage. The position contains no story text and never issues a save.
After a restart, a late scroll or deletion receipt for a previous generation cannot replace the
[new device positions](reading-anchors.ts).
Changing language opens the corresponding passage. A stored block ID missing from the selected text
falls back to the start of that passage. The interface language stays unchanged.

**My visits** appears after a choice or bookmark. Contents and play share a [paged list](visit-list.tsx)
of exact visits grouped by the last decision with more than one possible answer. Filters show bookmarks
and the last 128 reached endings. Earlier visits remain in the full list. Readers can add optional
names to bookmarks and endings. **Previous step** goes to the parent of
the current visit. At an ending, the reader can also go back to the last meaningful decision or choose
**Start again**. Choosing another answer preserves the earlier paths.

**Chosen last time** identifies the answer when a reader returns to the most recent decision with
alternatives. The current session keeps that visit number and the confirmed option IDs through any
required steps. Only the same visit can show the hint, beside an option that is still available.
The reader chooses again from scratch. A new visit to the same question or a new session starts
without a hint.

If a saved chapter becomes unavailable, the reader can retry or explicitly return to its parent or
the opening. The reader needs current access to the destination and a writable save. Losing access
does not move the cursor, erase visits or reveal the missing chapter's title.

## Find a past choice

In **My visits** in play or Contents, choose **Find choices**. Enter words from an answer,
its reply or a chapter title. Results cover all recorded paths in this edition, newest first.
The two visit numbers identify the decision and the arrival. Open a result to read the
confirmed answers and replies leading to that arrival, including up to three earlier transitions.
**Back to results** returns to the match. Closing the history leaves progress unchanged.
[Two visits to the same desk](../../../../docs/research/product-visits/pathfind.md)

[findDecisions](visit-search.ts) takes the current session, its reading, a phrase, the last
child step to include (initially the save count) and an abort signal. Each request examines
up to 32 visits in windows of eight and stops at eight hits. With no match or withheld
choice, search can inspect another 32 visits within the same caches. That continuation
stops at the first hit or unresolved choice and can fetch at most four more progress pages
and two programs. Reads wait for visibility and connectivity. **Stop searching** keeps
the last complete window. A positive `next` starts at the first unchecked child, even
after a partial failure. Zero means the beginning. A decision can require a separate
parent page and two admitted programs. A complete scan is linear in recorded visits for fixed
program and page limits.

`reviewDecision` takes the same session, reading, a result step and a signal. Both operations
check the save again, validate the selected options at the parent in the reading language
and omit inaccessible transitions. A changed save requires a fresh reading. Queries and results
stay in the open view. Neither operation loads prose, explores other options or writes the save.

## Route and spoilers

[Local route](route-model.ts) loads up to six recent visits along a parent chain. The diagram initially
shows three and lets the reader expand earlier visits or additional choices. **Show on story route**
in My visits centres the diagram on the selected visit without moving the save. **Current route**
returns to the active path. Choosing a visit explicitly reopens it for play. Unexplored
destinations remain unnamed until the reader switches on spoilers. Opening spoilers requests at most
the first visible pair at the current visit. Deeper branches require an explicit action. A preview
can open the corresponding chapter without changing a save. Retry a delayed preview at its own
branch. Hiding spoilers discards those results. Showing them again rechecks access before displaying
the destination or its link. This is a presentation preference.
Every chapter still needs its own native read. A publication need not fit in a single graph.

## Session and delivery

[Browser sessions](browser-session.tsx) isolate the account, credential lifetime, requested language and
exact edition. The [Website handler](reader.server.ts) requires the matching session subject for private
reads and checks origin and CSRF evidence for writes. Requests for play reopen the exact publication.
[Chapter delivery](native-content.server.ts) checks occurrence, selected language, native source,
revision, SHA-256 and canonical document. Both manuscript and reused Post chapters use the existing
Book reader addresses. Route windows, prior replies and visit lists request the chapter's decision
program without its prose. The save carries no chapter prose or translated captions.

The [session](session.ts) confirms an admitted destination before writing. If that read times out,
the reader can retry the same options at the same visit or make a different choice. Retry describes
the attempted options from the current passage even after the reader changes the checked set. A refused
destination leaves the current visit intact. If a return from a detour has been saved, a delayed reply leaves the destination
readable. Reloading checks the previous choice again without resending the decision. A withdrawn
detour supplies neither its label nor its reply. Loss of the reader's session retires its private
view. A lost save response retains its operation ID and exact payload for retry. The signed-in
reader checks the private progress counters once. Another device can advance the same save,
so this comparison never confirms the operation. The bookmark dialog keeps the draft and
offers recovery beside it. If the request could still advance the save, the reader rechecks
access to its destination before retrying.
The Website uses
the same Kernel client to read the saved page after acknowledgment, including on retry. It returns
the page only if it still matches that receipt. When the account and device still show the
same visit, a newer revision refreshes that visit automatically. A changed bookmark index
that could displace a draft still requires a decision. Different readable positions stay
side by side. Reload follows the current save. Returning to this device's visit requires
another deliberate choice against the newly observed revision.
The [account store](../../../../services/kernel/src/application-data/README.md#gamebook-progress)
retains independent histories for different releases. When the last played release differs, the
reader can reopen it explicitly. Saved IDs never authorize reading its contents.

### Trial and Library

A [public trial](trial.ts) keeps up to 128 visits and 160 KiB in this tab. It never requests
account progress. Signing in binds an offer to the first reader who returns to this edition in
the tab. Each trial reserves space for the account and retry receipt inside the same storage item.
The claim and the receipt can each replace that space in one write even at the tab quota.
Only the matching reader can accept or discard an offer. A transfer appends the trial as
another path from the opening. A bookmark on the opening alone also transfers. If both
copies have an opening bookmark, the account keeps its existing name. The trial stores its
operation key and original counters before submission so reloading can verify a lost response.
An additional trial waits behind an unconfirmed one. In both Contents and play,
discarding a trial immediately shows the next offer or returns focus to the story. Both commands
identify the offer displayed when the reader chose the action. A delayed action cannot transfer
or discard a later offer. Try discarding the first of [two queued trials](storm-ledger-pilot.stories.tsx). Neither the offer nor the play URL contains
a copy of the account history. Closing the tab can lose untransferred visits.

[Continue](../library/activity/README.md#interactive-reading) lists the last language saved with each edition.
The reader can manage space there even after a source is withdrawn. Deleting progress moves the
selected edition's paths, names and reached endings to Trash. Starting again keeps them.
After an interrupted deletion the reader checks the account's saved generation, revision and
write access. This read exposes no publication, visit, bookmark or chapter content. Only
**Retry deletion** resends the exact request when those counters still match.

## Atlas blocks in a passage

Keep the next story decision beside the text. A passage shows the atlas title and up to two labeled
markers from enabled layers whose choices the current path confirms. **Expand map** opens the full
[atlas reader](../atlas/reader.md) and closing it returns to the passage. A manual reveal inside the
map cannot add a choice to the path. Free reading keeps the full map inline.

The [Atlas disclosure adapter](atlas-choices.tsx) supplies the option IDs on the confirmed parent path
only when an admitted Atlas has a choice hint it can use. The timeline checks the current page
first. It batches outstanding keys in groups of 24 against the same saved generation and revision.
Only a tab trial walks its small in-memory route. Leaving the map cancels outstanding reads.
An abandoned sibling, a destination preview or an unconfirmed
operation cannot reveal an Atlas choice. Each Atlas checks its own sources and spoiler preferences.
[World atlases](../../../../docs/capabilities/places/atlas.md)

## Interactive previews

The [full pilot](storm-ledger-pilot.stories.tsx) uses a bilingual manuscript and three endings.
Compare the text, choices and map at the signal desk after lending or keeping the lamp.
The smaller [reader fixtures](storm-ledger-reader.stories.tsx) isolate a detour and recovery cases.
Both use the real interpreter with in-memory sources. Sign the reused register at departure,
at landing or both. Rewind, then verify that only the current signatures affect the wording.
[Revise the signal](continuous-reading.stories.tsx) keeps the earlier branch in My visits.
[Saved editions](saved-stories.stories.tsx) cover repeated titles, read-only access and a lost
deletion response. The large Harbor Lights canvases explore map navigation.

- [Play the first edition](https://storybook.rezics.dev/?path=/story/book-reader-the-storm-ledger--first-edition)
- [Review two histories after signing in](https://storybook.rezics.dev/?path=/story/book-reader-the-storm-ledger--signed-in-with-two-paths)
- [Manage saved editions](https://storybook.rezics.dev/?path=/story/library-interactive-reading--manage)
- [Start from Contents](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--story-contents)
- [Play the story](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--storm-ledger)
- [Browse an ending without moving the save](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--independent-reading)
- [Revisit either ending](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--return-to-ending)
- [Retry a choice before saving](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--delayed-choice)
- [Retry a preview and reopen it after withdrawal](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--changing-preview)
- [Leave a withdrawn chapter](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--withdrawn-chapter)
- [Recover a lost acknowledgment](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--lost-confirmation)
- [Reload a changed save](https://storybook.rezics.dev/?path=/story/book-reader-interactive-reading--progress-changed)
- [Thousand-chapter map](https://storybook.rezics.dev/?path=/story/book-reader-interactive-map-harbor-lights--thousand-chapter-atlas)
