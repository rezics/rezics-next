# REZICS browser SDK

[REZICS Scripts](../../apps/browser-scripts/README.md) supplies the SDK to one reviewed user script at
a time. It has no remote loader. Start with **New script** in the manager or a
[working example](../../apps/browser-scripts/examples). Open **SDK** there to read the guide offline.

A script with a `RZ.ui` label or button places its controls above the page content.
Scroll back to the top to change a setting. Press Escape within an open menu to close it.
Menu-only tools stay in the corner so you can act on a selection while reading.

```js
// ==UserScript==
// @name Subject lookup
// @namespace author.example
// @version 1.0.0
// @description Look up a selected title.
// @match https://example.org/*
// @grant RZ.extract
// @grant RZ.subjects.search
// @grant GM_registerMenuCommand
// @grant GM_notification
// ==/UserScript==

GM_registerMenuCommand('Look up title', async () => {
  const title = RZ.extract.selection().trim();
  if (!title) return GM_notification('Select a title first.');
  await RZ.subjects.search(title);
  GM_notification('Review the search in REZICS Scripts.');
});
```

Use one UTF-8 JavaScript file up to 64 KiB. Keep `@name` and the lowercase `@namespace` stable.
Increase the three-part numeric version when the code changes. Optional metadata includes `@author`,
`@license` and `@description`. Include one to sixteen exact HTTPS `@match` hosts ending in `/*`.
Unknown directives, wildcard hosts and REZICS domains are rejected. Use `@grant none` for plain
JavaScript or a separate `@grant` for each helper. The host always chooses the sites.

## Functions

Grant the exact names below. Every GM function also supports an underscore in the header and code.
For instance, `await GM_getValue('pace', 230)` and `await GM.getValue('pace', 230)` give the same result.
Storage is asynchronous in both styles.

| Grant                    | Call and result                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GM.getValue`            | `await GM.getValue(key, fallback)` returns the stored JSON value or fallback.                                                                                                             |
| `GM.setValue`            | `await GM.setValue(key, value)` stores a JSON value under a nonempty key up to 100 characters.                                                                                            |
| `GM.deleteValue`         | `await GM.deleteValue(key)` removes the key.                                                                                                                                              |
| `GM.listValues`          | `await GM.listValues()` returns the keys.                                                                                                                                                 |
| `GM.addStyle`            | `GM.addStyle(css)` adds a page style element and returns it.                                                                                                                              |
| `GM.registerMenuCommand` | `GM.registerMenuCommand(label, callback)` returns a function to remove this command from the on-page menu.                                                                                |
| `GM.notification`        | `GM.notification(message)` shows a five-second page notice.                                                                                                                               |
| `RZ.ui`                  | `RZ.ui.button(label, callback)` and `RZ.ui.label(text)` return page elements in the script panel.                                                                                         |
| `RZ.i18n`                | `RZ.i18n.language` and `RZ.i18n.languages` give the browser language and preferences.                                                                                                     |
| `RZ.extract`             | `RZ.extract.selection()` returns selected text. `RZ.extract.headings()` returns up to 100 level and text pairs from the first 5,000 elements with 256 characters per heading.             |
| `RZ.document`            | `await RZ.document(text)` creates a [Text snapshot](../document/README.md).                                                                                                               |
| `RZ.convert`             | `await RZ.convert(markdown)` returns plain text using the shared Markdown reader.                                                                                                         |
| `RZ.conversation`        | `await RZ.conversation(text)` returns a validated native conversation and import warnings from [speaker Markdown or a single exported JSON chat](../document/src/conversation-import.ts). |
| `RZ.export`              | `await RZ.export(text)` proposes a plain text download.                                                                                                                                   |
| `RZ.subjects.search`     | `await RZ.subjects.search(query)` proposes a Subject search.                                                                                                                              |
| `RZ.library`             | `await RZ.library(title)` proposes finding a work to save on Web.                                                                                                                         |
| `RZ.notes`               | `await RZ.notes(text)` proposes copying text and opening Knowledge.                                                                                                                       |

The last four promises acknowledge a queued request. They return no account data or decision.
The reader can dismiss each one. Only approved search and Library terms enter a URL. Notes use the
clipboard after approval. Keep search and Library terms within 200 characters. Other text sent
to the worker has a 16,384 character limit. Catch rejected promises for invalid input, lost access
or full queues. Storage is limited to 16 KiB per installation, shared across its selected sites.
A version change or uninstall clears that storage. Never put credentials there.

Page controls are convenience helpers inside a shared DOM. Sites can move or remove them.
Menu callbacks originate on the page and cannot approve manager requests. The SDK supplies no
credentials, direct account writes, Vault access, privileged HTTP client or main-world bridge.

## Panel controls

The checked-in shadcn/ui [Button](../ui/src/shadcn/button.tsx) distinguishes direct actions from
outlined controls. Its [menu items](../ui/src/shadcn/dropdown-menu.tsx) highlight the focused row.
In the [panel](src/panel.ts), a filled button runs a command. The outlined disclosure opens a list
of commands. The chevron shows whether the list is open. A focused command implies no stored choice,
so a native select would misrepresent it.

Keep [REZICS control sizes and neutral colors](../ui/src/styles.css) inside the shadow root with
system fonts. The panel cannot depend on the surrounding page to provide the app stylesheet.
On short screens the corner menu scrolls so the first and last commands remain reachable.
