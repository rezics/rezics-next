# Working across browser tabs and resources

Reviewed 2026-12-26 for BROWSER-C. This batch uses public source, product manuals and release notes
with a signed-out reader. These are structural observations. We did not install the other browsers or
measure their native layouts. The mounted REZICS review used a local Storybook frame at 1280, 390
and 320 CSS pixels. [Workspace](../../browser/docs/workspace.md) owns the behavior.

## Reference structures

| Product and evidence | Relevant sequence | REZICS decision |
| --- | --- | --- |
| [Stedding](https://github.com/ysalitrynskyi/stedding-browser/blob/main/docs/PRODUCT.md) | Choose a space, browse live tabs and nested pins, drag a resource to its destination. A separate session is another choice. | Keep a live tab list and a persistent tree for mixed links. Separate organizing a tab from switching browser profiles. |
| [Floorp](https://docs.floorp.app/docs/features/workspaces/) | A toolbar or sidebar selector leads to workspace tabs, management and archived collections. A profile can share workspaces across windows. | Share the selected workspace across the profile. Show live tabs in the invoking window, preserving membership on window moves. |
| [Sidebery](https://github.com/mbnuqw/sidebery) | A sidebar groups tabs and bookmarks in panels. Snapshots record windows, panels and tabs for later use. | Keep tabs, notes and resources beside a site. Give named layouts a review step and save resource IDs only. Automatic history capture would retain signed-in destinations. |
| [Zen](https://docs.zen-browser.app/user-manual/split-view) | Start a split from a tab or link. Rearrange panes or separate them while keeping the pages. | Use Chromium’s two-pane operation and a keyboard-accessible picker. Keep the native strip and existing browsing contexts. Four-pane tiling needs a different host. |
| [BrowserOS](https://github.com/browseros-ai/BrowserOS) | Browser activity and task controls let the user inspect and take over ongoing work. | Give concurrent requests independent actions and event histories. Resume with a fresh review. Retain the two existing bridge operations. |
| [Aerium](https://github.com/aerium-browser/aerium-browser-core) and [EinkBro](https://github.com/plateaukao/einkbro/wiki/Toolbar-actions-and-customization) | A phone menu exposes frequent actions and the controls for choosing them. | Edit the visibility and presentation of four existing Android commands. Preserve native command routing, profile restrictions and site permission prompts. |
| [WebLibre](https://github.com/FaFre/WebLibre/releases) and [Titanium](https://github.com/jqssun/android-titanium-browser) | Mobile feature choices and extension access sit alongside ordinary navigation. | Keep extension installation and grants in the native browser. New stores, gestures and custom extension distribution need independent platform work. |
| [Cromite](https://github.com/uazo/cromite) | Chromium patches carry browser-wide privacy choices. | Preserve the existing engine and permission model here. Tracking protection and network policy need their own release evidence. |

## REZICS structure and review

The prior new tab presented the full window after every workspace switch. Stacking resources under
layouts and notes put the first saved link below the first phone screen. The selected desktop layout
puts live tabs, layouts and recent notes next to the saved tree. On phones the tree follows the tabs.
The shared platform bar owns workspace selection, search and Vault destinations. The panel uses
the same destination list with a local filter. Grouping, sleeping and split actions remain on the
tab that owns them. An agent answer passes through an editable review before it becomes a local note.

| Mounted scenario | What to inspect |
| --- | --- |
| [Research desk](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--research-desk) | Switch workspaces, move a tab back, collapse a mixed folder, open the field journal beside the survey or edit a note beside a page. |
| [One hundred tabs](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--hundred-tabs) and [side panel](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--side-panel) | Find one station by keyboard and a server by folder. The selector changes both lists. |
| [After a restart](https://storybook.rezics.dev/browser/?path=/story/workspace-new-tab--after-restart) | A saved layout survives with no live tab IDs. Review three destinations, then choose whether to connect. |
| [Concurrent requests](https://storybook.rezics.dev/browser/?path=/story/workspace-agents--concurrent-requests) and [answer review](https://storybook.rezics.dev/browser/?path=/story/workspace-agents--answer-to-note) | Review one request while another waits, return control, check a new excerpt and save a chosen answer. |
| [Research notes](https://storybook.rezics.dev/browser/?path=/story/workspace-knowledge--research-notes) | Attach saved destinations, handle removed references, preserve conflicting drafts and return to **Notes**. |

The preview uses the product components with fictional pages, file data, transport, model, permissions
and window events. Desktop extension observations used disposable profiles. They covered split positioning
on Chromium 159 and tab replacement during discard on Chromium 157. Android patch replay checked the pinned
source. Native Android interaction, signed packages, real accounts, live servers and recovery after an actual
host restart still require platform qualification.
