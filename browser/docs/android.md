# REZICS Browser on Android

Use the browser build tooling from the monorepo root on a Linux host. The Android
configuration sets `is_desktop_android=true`, which enables Chromium's Android extension
backend. Run `python3 browser/tools/browser.py sync --android` and then
`python3 browser/tools/browser.py build --android`. Keep the checkout separate from a
desktop build. For an upstream update, follow the [Stable guide](updates.md).

## Launch and new tabs

The ARM64 development build targets `org.rezics.browser` with the launcher label
**REZICS Browser**. Chromium's build target still names the output `ChromePublic.apk`.
Look in `.temp/browser/android/src/out/Rezics/apks/` when using the default build directory.
The [round launcher](../patches/140-android-brand.patch) shares the adaptive
launcher’s white background and [Browser mark](../../packages/ui/brand/browser.svg).
The native renderer builds five density sets and a single-color themed vector.
The foreground uses 60% of a 108 dp canvas. Check circular and rounded masks with
themed icons both on and off, then compare Settings and a notification on the device.

The development APK uses the Browser release for `versionName`. Chromium still sets
`versionCode` for installation order and ABI selection. On this package, Chromium's
`ApkInfo` uses the checked-out `chrome/VERSION` for Java, native and isolated process
compatibility. This keeps the Browser release out of the engine's user agent.
In the browser, Settings → About displays both versions. The launcher check verifies
the product version against the receipt and the running engine through DevTools.

For an x86-64 Android emulator use `python3 browser/tools/browser.py build --android --android-cpu x64 --archive`.
This uses `out/RezicsX64`. Run the two builds sequentially because they share the generated
components. The archiver checks for the expected native library in each APK. The Android
Stable candidate job always uses ARM64. Exercise the ARM64 package on an ARM64 device before
release. A translated process on an x86-64 image can crash in GPU or renderer startup.

Desktop Android normally forces ANGLE over Vulkan and skips the Vulkan device
blocklist. REZICS [leaves those choices to Android's GPU checks](../patches/135-android-gpu-selection.patch)
so unsupported devices can fall back to OpenGL ES. Use a native ABI for renderer
checks. Keep both GPU and renderer process isolation enabled.

Two renderer exits can queue two requests for the same tab's crash page before
either request runs. The [recovery patch](../patches/145-android-tab-recovery.patch)
checks the observer and tab again when the UI task runs. Keep the assertion in
Chromium's SadTab and the reload behavior intact. The Android instrumentation case
`SadTabTest.testRendererExitsTwiceBeforeSadTabIsShown` exercises both notifications
in one UI turn. A visible crash page still counts as a startup failure.

The REZICS package has no mandatory Chrome onboarding steps. It follows the normal
startup intent without presenting Chrome account or metrics enrollment. The
[first-launch patch](../patches/130-android-first-launch.patch) keeps the Chrome
preference reconciliation path from inferring consent. It writes no agreement or
telemetry choice. Account sign-in and Vault setup remain optional.

A regular new tab uses `chrome://newtab/` even on the first launch before the extension
override cache is populated. Keep Chromium's `ChromeNativeUrlOverriding` feature enabled
as configured by the desktop Android build. Android hands this URL to Chromium, which
checks the managed new-tab location first, then user-installed overrides, then the
bundled Workspace. Incognito uses its own resolver.

This also applies when startup chooses a new tab. Explicit homepages, external links,
custom tabs and session restoration retain their own navigation paths. On a return that
opens or reuses the new-tab page, the override renders its own content. Android skips
the native last-tab module and the wait for a native page to finish drawing.

Android can omit the saved tab contents when a new tab has no back or forward
history. During [metadata-only restoration](../patches/155-android-new-tab-restore.patch)
an exact regular `chrome://newtab/` opens through the same browser handler as a fresh
tab. All other fallback addresses, including extension URLs and Incognito entries,
keep Android's opaque renderer initiator. Never make Workspace web-accessible to
support session restore.

## Browser commands

Open the three-dot menu in a regular tab. These commands are available in both the flat
and submenu versions of Chromium's tabbed menu on phones and tablets.

| Command | Bundled component destination |
| --- | --- |
| REZICS Workspace | `chrome-extension://ahdcelmknnjdmlmajacngngdgonjggde/index.html` |
| Ask REZICS | Workspace's `assistant.html` |
| REZICS Vault | `chrome-extension://kbgfahkodffaokdhlpbbdahnlpmdocog/index.html` |
| REZICS Account | Vault's `index.html#account` |

### Choose menu shortcuts

Open the three-dot menu on a website and scroll to **Edit REZICS shortcuts** just above
**Settings**. Check the actions to keep near the top, then choose **Save**. For example,
keep **Ask REZICS** and **REZICS Vault** checked and turn on **Use icons only**. The next
time you open the menu, the search and lock icons share one row. Touch and hold an icon
to read its name. Workspace and Account remain available by name above the editor.

All four commands start as labeled rows. Clear every check to move the whole group
down, or check all four and turn off **Use icons only** to restore the default.
**Cancel** and Back discard changes. The [menu layout](../patches/170-android-menu-shortcuts.patch)
belongs to this regular browser profile on this device. Other windows using that profile
pick it up the next time the menu opens. It leaves the address bar, navigation buttons
and extension pins unchanged.

### Open a destination

Each command returns to a live tab in the current regular window without reloading it.
The committed address must match the entire destination, including the fragment. A
Workspace new tab can match, while a different new-tab provider cannot. Account and
Authenticator stay separate from the password manager. Closing tabs and pending
navigations are skipped. If nothing matches, Chromium opens a new regular tab.
The destination comes from the selected native menu ID. The handler accepts no link,
referrer, page data or credentials. The commands are absent from custom tabs and
Incognito, and the handler checks the current model and forced Incognito policy again.
Keep the destinations aligned with the bundled component keys and routes.

To choose a login for the current HTTPS document, open **Extensions → REZICS Vault**
from the puzzle button or use its pinned action. This explicit extension action grants
temporary tab access and opens Vault's options page. [Review or choose a login](../../apps/vault/AUTOFILL.md#choose-between-matching-accounts) and confirm the fill.
Opening **REZICS Vault** directly from the three-dot menu opens the manager without
granting tab access. Choose **How to fill** next to **Logins** to find the website action.

For the [assistant](agents.md#ask-about-open-pages), choose **Ask REZICS** from the browser menu,
**Extensions → REZICS Workspace** or its pinned action. Each returns to the reader in
this window. Choose the source pages there. Opening the reader sends no page text.
The signed-out Gemini promotion defaults to off because Google browser sign-in is
unavailable. This leaves the user's search engine and web sign-in unchanged.
The Android component omits the desktop panel, keyboard shortcut and native messaging.
Inference needs a compatible local service on the same device.

**Servers** can organize destinations on a phone or tablet. Choose **Add server**,
enter the protocol, host and port, then save. Opening the link shows the address.
Use **Save snapshot to Vault** in the workspace switcher to select the link and
bring it to a [supported desktop](remote.md) through a paired Vault. External MCP
connections and desktop protocol clients are absent from the Android build.

The Android sign-in service reports browser sign-in through Google as unsupported.
The toolbar omits its Google sign-in and identity buttons. Vault replaces the Google
Password Manager entry in the app menu. The Autofill settings page and its search
index omit the Google password entry. Payments and address settings remain available.
These changes do not alter website sign-in or grant extensions access to Vault.

## Extensions on a phone

The Android activity can keep one toolbar while switching tab models. Its extension
actions, menu and shortcuts belong to the regular profile. The [profile filter](../patches/150-android-extension-profile.patch)
gives the toolbar a tab only while that profile is active. This hides all extension
actions in Incognito, including third-party pins. Returning to a regular tab restores
the toolbar without changing pin preferences. After a layout change, the
[window bridges](../patches/160-android-window-profiles.patch) register each existing
profile's window even if Incognito is currently selected. Extension APIs keep their
normal profile checks.

Chromium's existing extension toolbar owns the menu, site permissions, action state
and popup lifecycle. The phone layout gives a temporary action priority over the
puzzle button on narrow screens. Wider layouts have room for up to three extension
buttons in total. If the menu button is unpinned, open **Extensions** from the
three-dot menu. Pinning an action does not guarantee space in every orientation.

For phone popups, Android fits a requested 420 × 560 dp viewport to the space around
the anchor. The renderer follows that viewport. A fixed-width extension can still
need scrolling. Tablets retain Chromium's content-driven popup sizing. Keep both
sides of the Android JNI load call in sync when rebasing.

## Check a fresh launch

Use a dedicated Android emulator with a matching primary ABI, a clean user image,
English UI and no command-line overrides. Start the emulator and wait for boot.
Keep the Android source checkout and SDK used to compile the APK. On the builder,
put [adb](https://developer.android.com/tools/adb) on PATH. Use only an archive and
receipt you built from trusted sources. The checksum and [signature verification](https://developer.android.com/tools/apksigner)
check integrity. They do not authenticate the publisher.

```sh
python3 browser/tools/android_launch.py /path/to/build.json --emulator emulator-5554
```

The command checks the receipt, package, ABI, version and emulator before installing.
It leaves an existing installation alone. On a disposable English emulator it declines
the REZICS notification invitation and acknowledges the bottom toolbar explanation
when the native buttons can be identified. Handle any remaining prompts on the device
and leave the new tab selected. After confirming Workspace, the checker backgrounds
the disposable browser, stops only its package and requires a second launch that
Activity Manager identifies as cold. Each launch gets up to 90 seconds. The checker
looks for **Pin site** and **Add server** in the browser's
accessibility tree. When only a Web View and the REZICS menu are visible, the check
temporarily forwards the emulator's debugging socket to a local port. It reads the
package, version and list of tabs. Only the single new tab with Workspace's initial
title **New tab · Personal** qualifies. It closes the forward without attaching to a
page or saving tab metadata. The browser stays installed for inspection. Use another clean image
for the next fresh launch. Check upgrades and saved data separately.

On a trusted builder, add `--report` to send only the typed outcome and build identifiers
through the [native workflow](updates.md#dedicated-builders). An explicit launcher
timeout, first-tab crash or new main-process crash in Android's exit history opens or
updates a startup issue for this ABI and Chromium tag. A restored new tab can also
fail by showing the internal Workspace URL as its title. Only report that condition
after the full wait and three consecutive matching observations at the end.
Both launches must reach Workspace for a success report. Missing prerequisites,
translation, device errors and inconclusive screens fail locally without updating
GitHub. Check the other paths below separately.

### Check Vault site access

Add `--fill` to the fresh launch command on an English phone emulator. Install Node.js
and the Vault app's Playwright dependency first. Leave the emulator in the foreground
and let the checker operate the browser menu and **Extensions** menu. It uses a disposable local
profile, a random login secret and two intercepted HTTPS pages under `.invalid`.

During setup the checker leaves a new login unfinished and opens Authenticator.
The browser menu must return to the same Workspace and then to the original draft,
without replacing Authenticator, reloading the editor or adding tabs.

The checker opens the locked manager from the toolbar on a different origin, blocks
the matching site, then allows it and reloads. A second reload at the same address
must cancel an outstanding confirmation. **Return to tab** must select the original site
and leave both fields empty. A fresh action must fill both fields only
after confirmation and leave the form unsubmitted.

Move the fictional login to trash and close the manager. From a new site request,
unlock Vault and restore the login. The page must remain blank until the user
separately reviews the restored login and chooses **Fill login**.

On the initially unmatched origin, save a generated login, then review and fill a
sign-up form with password confirmation. A new request exercises a replacement
with different length and symbol rules. The form must stay empty until each
confirmation. After closing the manager, reopen and unlock it from the site.
Only the replacement must fill during ordinary sign-in. No form may submit.
The checker locks Vault and
returns to Workspace. The encrypted fixture remains in the disposable image.
Discard it after inspection. The optional GitHub report covers startup only.

### Check offline Vault transfer

Use two fresh English emulators, one phone and one tablet. Install the same trusted APK
with the fresh launch command on each. Use only synthetic credentials, keep the devices
offline and leave camera and microphone permissions unset. A first-use permission prompt
for either capability while choosing a backup is a failure. A previous denial can hide it.

1. Open **Vault passwords** from the phone Workspace. Create a local profile and a vault,
   keep the recovery code separately and save a fictional login. In **Settings → Backups**,
   choose **Export backup** and save the suggested JSON file to Downloads.
2. Choose **Check backup**. The system document picker must open directly. Choose the saved
   file and run **Check file**. Confirm that the copy belongs to this profile, then lock Vault.
3. Transfer the encrypted file and a separately named truncated copy to the tablet.
   Open **Vault passwords → Import backup** and choose the truncated copy first.
   Expect an incomplete file warning before any password or recovery field appears.
4. Select the intact file, choose **Use a recovery code** and set a different master password.
   Verify the saved login. Restart the tablet browser and unlock with the replacement password.
   Unlock the phone with its original password and verify the login there too.

Discard both disposable profiles and the temporary copies. Keep codes and login values
out of command lines, screenshots and logs.

### Check reader permissions

Add `--reader` to the fresh launch command to run the [reader check](agents.md#check-a-desktop-build)
after startup. Install Node.js and the Vault app's Playwright dependency first.
The checker attaches to the verified emulator and intercepts the test page and
model requests offline. Allow the first requests for `127.0.0.1` and `notes.example.invalid`.
After the two grants are revoked, the checker stops the app without backgrounding
it first. A cold restart must show no grants. Deny the new request for `127.0.0.1`.
The checker verifies that access stays revoked. This interactive result stays
local. The optional GitHub report covers startup only.

## Check an APK upgrade

Use the [same emulator prerequisites](#check-a-fresh-launch) with another clean image.
Install Node.js and the Vault workspace dependencies. Supply two trusted APK receipts
for the same architecture with compatible Android signatures. A newer product revision
can have the same Chromium version.

```sh
python3 browser/tools/android_upgrade.py --emulator emulator-5554 --upgrade-from /baseline/build.json /candidate/build.json
```

The checker binds to one ADB transport. It installs the baseline, pins a fictional
site and creates a local vault and login. After a cold restart it checks the pin,
opens REZICS Account and requires a new unlock to recover the original login.
The offline [account check](../tools/upgrade_account.mjs) requires an unavailable
service message first. Only after **Check again** receives a simulated HTTP 401
should the account page show the signed-out state. The checker verifies the
installed APK digest before replacing that same package
and repeats the checks on the candidate. A successful check locks Vault and leaves
the package installed. Discard this emulator image after inspection.

This check uses [Playwright over CDP](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-over-cdp)
through a temporary local ADB forward on each launch. It only starts automation after
verifying the package, browser version and single new tab. Generated credentials stay
in the controller's memory and the disposable test profile. Never use a personal device,
real accounts or a shared debugging port.

Add `--report` to publish a typed result through the [native workflow](updates.md#dedicated-builders).
Candidate failures in Workspace, Account or Vault have a separate tracker for each ABI,
baseline product revision and pair of Chromium tags. Only a successful upgrade from that
baseline can close it automatically. Installation, launch, transport, baseline and other
inconclusive errors stay local. Check fresh startup separately. This exercise does not
qualify store delivery, release signing or a hosted account.

## Device checks before release

- Check the launcher label and package. With a fresh regular profile, launch offline,
  open another new tab, then restore a session with Workspace selected. Check that the
  page renders without a blank launch screen. Repeat on a phone and tablet.
- Check that managed and user-installed new-tab overrides take precedence in that order.
  Confirm Incognito opens its own new tab and a custom tab keeps its requested URL.
- On an HTTPS test page, invoke the Vault extension action and confirm a fill with
  fictional data. Repeat after navigating away and check that the old target is rejected.
  Opening the manager directly must not authorize a fill.
- On a narrow phone, open a popup from an unpinned action. Close it with Back and
  by tapping outside. Confirm the menu button returns and the address bar still works.
- Pin several actions, rotate, reopen a popup and switch tabs. Check dismissal and
  the action order. Repeat on a tablet and in a right-to-left layout.
- On a 320 dp phone, check the four default labels and open **Edit REZICS shortcuts**.
  Change the choices and cancel. Reopen the menu and verify the original order.
  Save just Ask and Vault as icons. Expect one row with two named buttons, Workspace
  and Account above the editor, and each command exactly once. Check TalkBack,
  keyboard focus, long press, large text and scrolling in landscape. Repeat with all
  four icons, with no selections and with a tablet submenu layout in right-to-left mode.
- Verify the saved layout in another regular window and after a cold restart. Check
  that another profile retains its own choices. Switch to Incognito during editing
  and confirm that no editor, shortcuts or pending changes carry over. Repeat with
  forced Incognito and a custom tab.
- Open all four commands from a regular web page using both labels and icons. Check
  the component origins, Account fragment and the absence of page data in the destination.
  Return to a live draft in the same window. Opening Vault must still require its own
  unlock when locked and must never request a fill. Opening Ask must leave page
  selection to the reader.
- Switch from a regular tab with pinned actions to Incognito. Check that no puzzle
  button, pins, extension menu or extension shortcuts can invoke regular actions.
  Return to a regular tab and check that the pins and menu work again. Repeat with
  Incognito selected during activity recreation and under forced Incognito policy.
  In a mixed activity, switch between phone and tablet layouts while private. Return
  to a regular tab and check that Workspace lists only that window's regular tabs and
  the pinned assistant opens there.
  Check that settings search and Autofill omit Google Password Manager and that
  no browser Google sign-in prompt appears on the new tab page.
