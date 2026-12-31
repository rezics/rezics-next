# REZICS Browser interface

[Build the browser](../../browser/README.md) · [Workspace](../../browser/docs/workspace.md) ·
[Agents](../../browser/docs/agents.md) · [Remote tabs](../../browser/docs/remote.md)

The new tab page, side panel and resource tabs use the same [shared UI](../../packages/ui/README.md)
as the other REZICS tools. Web and Browser use the same [header, search placement and navigation
styles](../../packages/ui/src/components/platform-bar.tsx). Supply local actions in those slots.
Use the shared account companion for identity and sync. Keep cookies and server code out of feature components. Use the shared menu,
responsive dialog, form controls and lists for new actions. Limit local styles to layout and content
such as the file viewer, excerpts and terminal.

Start with the [interactive research workspace](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--research-desk).
The [Browser catalogue](../browser-extension/README.md#storybook) mounts these components inside an offline
window with sample files, sites and connections. [Reference decisions](../../ref/browser/workspace.md)
map each journey to its sources and remaining platform checks.

The [worker](src/agent/worker.js) handles browser events without the page UI. Vault runs in its own
[component](../vault/development.md#rezics-browser). They exchange approved destinations through the
[workspace contract](../../packages/browser-contract/src/workspace.ts). Native bridges, packaging
and Chromium patches live in [browser](../../browser). Keep permissions and identity separate
when sharing interface code.

Run these commands from the repository root to work on the interface alone.

```sh
bun install --frozen-lockfile --filter @rezics/browser-workspace
bun run --cwd apps/browser typecheck
bun run --cwd apps/browser build
```

Inspect the bundled component in a disposable profile. At desktop and phone widths, select a tab
under **More**, choose **Ask about this tab** and check the displayed address before previewing.
Check that a draft survives switching between a dialog and a bottom sheet. Review the shared header
in Web with and without a compact Zone header when changing its slots.

## Compact workspace controls

On a fresh workspace, pin a site or open a file from Home. Once there is work to resume, open
**Add** by **Saved resources** for those actions. The narrow view puts recent notes directly
after the open tabs. Open [a hundred tabs](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--hundred-tabs),
choose **All 100** and filter for *Bridge count*. Two tabs share a title and visible path.
Their numbers are positions in the window. Choose tab 95, return and check that the same
filter remains. **Save tabs** opens a separate review across the workspace, starting with
nothing selected.

Keep query strings and fragments out of these labels. Search, the side panel and the tab list
use the same [tab labels](src/workspace/Tabs.tsx) and [return check](src/workspace/tabMembership.ts).
If the tab moves to another window or workspace, closes or navigates, choose again. Keyboard
selection follows the tab through a reorder. A number on screen never identifies the target.

When two tabs share a title, the address can be the only way to choose one. Below 34rem,
put **Last active** or **Sleeping** under the address. Keeping the desktop status column
at 320 CSS pixels can leave just 109 pixels for both title and address. Keep the pin and
menu separate so choosing a tab never requires opening its menu.

[Base UI Button](https://base-ui.com/react/components/button#usage-guidelines) supplies command
semantics and keyboard interaction. [shadcn Button](https://ui.shadcn.com/docs/components/base/button)
offers compact text and icon sizes. Pair those sizes with the [shared target classes](../../packages/ui/README.md#control-sizes)
through search, selection, paging and review. This keeps the desktop density and reserves space
for each touch action without extending it over a neighbor.

At the first and last page of the tab picker, disabling the button that just moved the page
can send keyboard focus to the document. Follow [Local Editor](../local-editor/src/passage-navigation.tsx)
and keep the disabled button focusable. Repeating Enter should leave both the range and selection intact.

## Account notes and site sets

[WorkspaceAccount](src/workspace/WorkspaceAccount.tsx) binds the shared companion to
`workspace-library`. A verified subject owns its own [library](src/workspace/account-library.ts).
An account note opens at `#research=<uuid>`. It never resolves through local `#note` IDs.
An unfinished edit stays with its original account in memory. Local notes and imports
enter the account only through [reviewed copy](src/workspace/CopyAccountNote.tsx).

[Vivaldi Notes](https://help.vivaldi.com/desktop/panels/notes/) keeps a source with selected text.
[Vivaldi Sync](https://help.vivaldi.com/desktop/tools/sync/) can merge local data on sign-in.
A shared research profile could have a second reader’s files beside two equally named tide tables.
Show both exact public addresses, start with neither checked and keep device resources local.
Account site sets use the same eligibility rules. Restoring a set explicitly creates a local
layout and pins. The usual opening review still controls which sites see the profile’s sign-ins.

[Joplin’s conflict guide](https://joplinapp.org/help/apps/conflict/) and its
[3.3.13 synchronizer](https://github.com/laurent22/joplin/blob/v3.3.13/packages/lib/Synchronizer.ts#L663-L673)
distinguish concurrent edits from an ordinary upload. A newer date alone cannot decide
between two corrected counts. Compare the exact serialized revision before saving or deleting.
Use the editor’s text and reference review for an unfinished draft. For conflicting saved
copies, the account dialog shows both complete versions, including source order or deletion.

## Saving a research layout

[Save open tabs for later](../../docs/products/applications/browser.md#save-open-tabs-for-later)
uses the existing [layout](src/workspace/pairing.ts) and [workspace tab membership](src/workspace/tabMembership.ts).
Home shows five recent tabs, sometimes in a different order. The picker takes the full window list for
the active workspace, orders by tab index, collapses identical addresses and offers 16 choices per page.
Filtering and paging keep the selection. Each layout references saved item IDs in its workspace. Two sites named
*Survey* can differ only in the final path segment. Two *Field notes* can differ only in the text. Show
the complete address or a saved note excerpt through confirmation. Identical excerpts can still require
opening the notes and renaming one.

### Reference decisions

- [Vivaldi Saved Sessions](https://help.vivaldi.com/desktop/tabs/session-management/) and the
  [Sessions Panel](https://help.vivaldi.com/desktop/panels/sessions-panel/) support naming a selection
  and reopening it later. The [desktop UI is proprietary](https://vivaldi.com/blog/technology/why-isnt-vivaldi-browser-open-source/).
  In the [official 8.3.4191 source archive](https://source.vivaldi.com/vivaldi-source_8.3.4191.tar.xz),
  `extensions/api/vivaldi_sessions/vivaldi_sessions_api.cc` passes window and tab choices through
  `SessionsPrivateAddFunction::Run` and `SessionsPrivateOpenFunction::Run`.
  `browser/sessions/vivaldi_session_utils.cc` checks the window and selected IDs in `WriteSessionFile`.
  In `browser/sessions/vivaldi_session_service.cc`, `ShouldTrackWindow` excludes off-the-record windows
  from regular capture and `CollectTabs` maps selected IDs to positions. These are internal interfaces.
  Workspace adopts explicit selection and one-window scope. It never needs their thumbnail data.
- [Firefox session restore](https://support.mozilla.org/en-US/kb/restore-previous-session) explains manual
  recovery, private windows and sign-in exposure. In Mozilla’s `FIREFOX_140_0_RELEASE`,
  [SessionSaver](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_140_0_RELEASE/browser/components/sessionstore/SessionSaver.sys.mjs#L232-L245)
  bypasses collection in permanent private browsing and calls
  [PrivacyFilter](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_140_0_RELEASE/toolkit/modules/sessionstore/PrivacyFilter.sys.mjs#L95-L113)
  to remove open and closed private windows.
  [SessionStore.restoreLastSession](https://github.com/mozilla-firefox/firefox/blob/FIREFOX_140_0_RELEASE/browser/components/sessionstore/SessionStore.sys.mjs#L5004-L5051)
  checks eligibility and can restore session cookies. Workspace borrows the private exclusion and
  explicit return. It saves no cookies, history, page titles, drafts or live tab IDs in layouts.

### Storage and limits

The [Chromium Tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs) supplies tab
metadata. The picker never reads page contents. A completed navigation can still show a DNS error or
HTTP 404. A query can be the only difference between editions, so the picker skips the address instead
of stripping it as **Save tabs** does. Users must check paths for private details themselves.

Saving rechecks the regular window, membership, selected order, exact destinations and saved items
under the library lock. The [profile store](src/workspace/store.ts) writes new pins and the layout in one
operation. No cross-device transfer is added. Restoring follows the current saved IDs, so an edited pin
can change the destination. Review it every time. Only the first pair can split. Groups, browser pins,
other windows, scroll positions and unsaved edits are outside the layout. Check the reported creation
count after a partial open. It says nothing about successful page loads.

### Reviewing an existing layout

Both Home and Find pass the entire scoped tab list to the [review](src/workspace/Layouts.tsx).
Use [reviewLayout](src/workspace/pairing.ts) with that list, then choose one operation.

- `missing` contains one saved ID per absent destination. `all` includes repeated pins.
  `selectedLayout` orders a set of IDs by original position and resolves split support.
  `openLayout` creates the chosen items through the existing workspace tab action.
- `focusLayoutTab` accepts one matched tab ID. A pending destination counts as opening.
  It cannot receive focus from the review until navigation settles and the user reviews again.
  Sleeping pages can reload on an explicit wake.

Compare the exact URL used by creation, including the note ID or the gated local file review route.
During a batch recheck the saved layout, items, window, membership and matching tabs before each
creation. Ignore only tabs created by this batch when comparing matches. An interrupted operation
reports how many tabs were created. A new review can see their current destinations. Redirects,
failed assignments and later navigation can change those matches. No tab list is stored with the layout.

See [the user guide](../../browser/docs/layouts.md#review-what-to-open) and the
[research comparison](../../docs/research/product-visits/savedtabs.md).

### Find saved tabs

On Home under **Layouts**, or below the text of a research note in the active workspace,
choose **Find saved tabs**. In the note editor press Ctrl+Shift+F or Command+Shift+F.
The editor stays mounted with your draft. Search covers saved versions only.

1. Combine words from a layout name and one saved item. Try a path suffix when titles repeat.
   Each result shows its original position. Look for the matching note excerpt or full site URL.
   **Already open** gives a tab number in the current window. Use the tab strip to switch to it.
2. From search, Down or Enter moves to the first available result. Use arrows to move, Space to
   check, and Up from the first choice to search again. Choices survive filtering and paging.
   Each destination can be chosen once across layouts. Review up to 16 at a time.
3. Choose **Review** or press Ctrl+Enter or Command+Enter. Uncheck any unwanted rows.
   Escape cancels before opening. **Open** creates only the reviewed tabs, in layout and position
   order, in the background. For splits, opening copies or focusing a live tab use the individual
   layout review above.
4. Read the creation count. **Check tabs** refreshes the reported positions and flags changed
   addresses. Inspect each tab yourself for load errors. After an interruption, **Review remaining**
   checks the uncreated choices again. Confirm a new opening separately. **Done** returns focus to
   the editor or button that opened the finder.

Callers use [savedTabSearch](src/workspace/savedTabSearch.ts) in the extension page. Pass the
active workspace to `readSavedTabs` and retain the returned index for one visit. `savedTabsPage`
returns 16 positions at most and the next offset. Pass chosen entries from that index to
`openSavedTabs` only after confirmation. It rechecks the current regular window, workspace, layouts,
destinations and matching tabs before starting, then checks each later item again. Exact matches
use the pending destination first, including query and fragment. The normal workspace tab action
records session membership. The finder stores no query, selection, page content or retry queue.

Use `checkSavedTabs` with the receipt to inspect only created tab IDs still in scope. A failed
assignment counts as a creation. Call `remainingSavedTabs` on a fresh index to exclude changed,
removed or now-open choices from a second review. Reopening the finder starts a new visit.
See the [research comparison](../../docs/research/product-visits/tabsresume.md).

### Distinguish note references

For local notes, use [noteReferences](src/workspace/note-references.ts) for the note's workspace before filtering,
including when a different workspace is active. The map reuses the saved folder trail and the
public link description. The [picker and attached rows](src/workspace/NoteReferences.tsx) share
that label with the open and detach commands. Only records with identical displayed facts need
a distinguishing code. Never compare by row number or use private address fields to break a tie.

The picker keeps a checked record through filtering. Before adding, opening or detaching, compare
the record and displayed location with the latest library. Replacing a file gives it a new key.
Keep the old key unavailable until the user detaches it. Ordinary note saves still store the IDs
alone. See [Collect references](../../browser/docs/notes.md#collect-references) and the
[comparison of two local indexes](../../docs/research/product-visits/referencefolder.md).

### Resume a new note

Keep [new note drafts](src/workspace/NewNote.tsx) above the keyed workspace view. The mounted
document owns one local draft per workspace and one private draft per linked account. Expose only the current
entry, drop it when the workspace disappears and leave it out of storage and tab addresses.

On local creation, [saveNote](src/workspace/note-library.ts) checks the originating view's
abort signal and the current workspace under the library lock. A failed write keeps the draft.
A failed tab opening leaves the saved note in the list. Existing [note tabs](src/workspace/NoteTab.tsx)
check the original owner and revision before updating. See
[Resume a new note](../../browser/docs/notes.md#resume-a-new-note) and the
[comparison with version recovery](../../docs/research/product-visits/localdraft.md).

### Retry opening a saved note

[NewNote](src/workspace/NewNote.tsx) consumes the ID returned by the write. A rejected tab
request leaves **Open saved note** in the creation dialog. Before each attempt, read the
latest library and check the selected workspace and exact note ID. A change of workspace
unmounts the dialog. If the tab opens but its workspace assignment fails,
[TabAlreadyOpened](src/workspace/tabMembership.ts) ends the retry path.

[Notes](src/workspace/Notes.tsx) keeps the filter and sort. Compare displayed titles across
the workspace before filtering. Carry the distinguishing code and the original note through
deletion review, where the reader can inspect the full text of a same-title note. See the
[user guide](../../browser/docs/notes.md#open-a-saved-note-after-a-tab-failure) and the
[comparison with Joplin Web Clipper](../../docs/research/product-visits/opensaved.md).

### Review concurrent note edits

[NoteTab](src/workspace/NoteTab.tsx) keeps the first saved version and the working draft in
the original workspace. [Review changes](src/workspace/NoteReview.tsx) reads the same ID again
and keeps its choices in this tab. A storage notification may still describe the previous
version. Compare only later notifications against the fresh read. Stop if the note, workspace
or a displayed reference changes or disappears.

[Compare text](src/workspace/note-review.ts) against the common version. Show separate choices
for disjoint spans, keeping original separators. Give the whole text to the reader for overlap,
ambiguous boundaries or more than 4,096 lines. Start with the saved reference order and append
draft-only IDs. At confirmation pass the reviewed revision and the selected reference records
to [saveNote](src/workspace/note-library.ts). It checks them under the library lock. This keeps
the import receipt, note address and existing layouts intact.
See [Recover an edit](../../browser/docs/notes.md#recover-an-edit) and the
[comparison with Joplin and VS Code](../../docs/research/product-visits/notereview.md).
