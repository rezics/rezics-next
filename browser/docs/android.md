# REZICS Browser on Android

Use the browser build tooling from the monorepo root on a Linux host. The Android
configuration sets `is_desktop_android=true`, which enables Chromium's Android extension
backend. Run `python3 browser/tools/browser.py sync --android` and then
`python3 browser/tools/browser.py build --android`. Keep the checkout separate from a
desktop build. For an upstream update, follow the [Stable guide](updates.md).

## Browser commands

Open the three-dot menu in a regular tab. These commands are available in both the flat
and submenu versions of Chromium's tabbed menu on phones and tablets.

| Command | Bundled component destination |
| --- | --- |
| REZICS Workspace | `chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/index.html` |
| REZICS Vault | `chrome-extension://kbgfahkodffaokdhlpbbdahnlpmdocog/index.html` |
| REZICS Account | Vault's `index.html#account` |

Each command opens an independent regular tab using Chromium's own UI navigation.
The destination comes from the selected native menu ID. The handler accepts no link,
referrer, page data or credentials. The commands are absent from custom tabs and
Incognito, and the handler checks the current model and forced Incognito policy again.
Keep the destinations aligned with the bundled component keys and routes.

The Android sign-in service reports browser sign-in through Google as unsupported.
The toolbar omits its Google sign-in and identity buttons. Vault replaces the Google
Password Manager entry in the app menu. The Autofill settings page and its search
index omit the Google password entry. Payments and address settings remain available.
These changes do not alter website sign-in or grant extensions access to Vault.

## Extensions on a phone

Chromium's existing extension toolbar owns the menu, site permissions, action state
and popup lifecycle. The phone layout gives a temporary action priority over the
puzzle button on narrow screens. Wider layouts have room for up to three extension
buttons in total. If the menu button is unpinned, open **Extensions** from the
three-dot menu. Pinning an action does not guarantee space in every orientation.

For phone popups, Android fits a requested 420 × 560 dp viewport to the space around
the anchor. The renderer follows that viewport. A fixed-width extension can still
need scrolling. Tablets retain Chromium's content-driven popup sizing. Keep both
sides of the Android JNI load call in sync when rebasing.

## Device checks before release

- On a narrow phone, open a popup from an unpinned action. Close it with Back and
  by tapping outside. Confirm the menu button returns and the address bar still works.
- Pin several actions, rotate, reopen a popup and switch tabs. Check dismissal and
  the action order. Repeat on a tablet and in a right-to-left layout.
- Open all three commands from a normal web page. Check the component origins,
  Account fragment and the absence of page data in the destination. Confirm that
  opening Vault still requires its own unlock when locked.
- In Incognito and under forced Incognito policy, verify the commands are absent.
  Check that settings search and Autofill omit Google Password Manager and that
  no browser Google sign-in prompt appears on the new tab page.
