# REZICS Browser interface

[Build the browser](../../browser/README.md) · [Workspace](../../browser/docs/workspace.md) ·
[Agents](../../browser/docs/agents.md) · [Remote tabs](../../browser/docs/remote.md)

The new tab page, side panel and resource tabs use the same [shared UI](../../packages/ui/README.md)
as the other REZICS tools. Web and Browser use the same [header, search placement and navigation
styles](../../packages/ui/src/components/platform-bar.tsx). Supply local actions in those slots.
Keep Web routes, account cookies and server dependencies out of the component. Use the shared menu,
responsive dialog, form controls and lists for new actions. Limit local styles to layout and content
such as the file viewer, excerpts and terminal.

Start with the [interactive research workspace](https://storybook.rezics.com/browser/?path=/story/workspace-new-tab--research-desk).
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
