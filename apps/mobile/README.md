# REZICS Mobile

The Android debug app hosts the existing `apps/web` TanStack Start application. The Web app owns route
validation, publication disclosure, reading and account sessions. Capacitor packages the hosted WebView and supplies
Android intent handling, history, and transport for the Web session handoff. Capacitor's hosted mode is a development
configuration, so this project only exposes a debug build. iOS requires separate native setup and acceptance on macOS.

## Android debug

Install the workspace dependencies. Use Node 24 or newer for the Capacitor CLI, an Android SDK with
`platforms;android-37.0`, and a compatible JDK. Use Temurin 25 and the Gradle 9.9.4 wrapper.

```sh
cd apps/mobile
export REZICS_MOBILE_WEB_ORIGIN=https://the-admitted-web-host.example
bun run android:sync:offline
cd android
./gradlew testDebugUnitTest assembleDebug
adb -s SERIAL install -r app/build/outputs/apk/debug/app-debug.apk
```

Use the exact origin that serves the existing Web app. For an Android emulator with a loopback development server,
use `http://127.0.0.1:PORT` at sync and forward the same port with `adb -s SERIAL reverse tcp:PORT tcp:PORT`.
Production Website configuration and account credentials stay with their hosts.

Both sync commands render [the REZICS mark](../../packages/ui/brand/rezics.svg) into the app's ignored
`.temp/` directory. Gradle reads the adaptive launcher and splash layers from `.temp/android-res`.
Android 13 and later can tint the foreground silhouette for themed icons. Capacitor copies a failure
page with the original SVG embedded so the mark remains visible without a connection. Repeat sync
after changing the mark or the failure page template.

## Reader links and Back

The hosted WebView uses the [Book reader](../web/src/books/reader/reading.md#presentation) without site
tabs, search or a global header in chapters and openings. Keep the Android system controls available.
The reader arrow returns to the work, publication chooser or Books. Contents restores the browsing shell.
Online chapters expose Downloaded chapters in Tools. The packaged reader opens its local list directly.

Use a localized Web Book address with its explicit published release, and an occurrence and body pin for an exact
chapter. Android forwards the path and search to the existing Web router. A warm link enters WebView history. Android
Back returns to the prior Web history entry, or backgrounds the app when no earlier entry exists.
Back skips internal sign-in and error pages. If a hosted load fails, [retry](#recover-a-failed-chapter-load)
reopens the validated reader or shared address, or the Web home page when no supported address is available.

An exact chapter pins its release and occurrence with either `bodyDocument` for an original chapter
in the path catalogue or `bodyPost` for a reused Post. The pin includes `bodyRevision`, `bodySha256`
and any selected `bodyLanguage`. Android validates the same pin on Web re-entry, including returns
from playback and sign-in. Online, reopening the same link requests a fresh read. Offline, Android
extracts the exact download address from the Web link, leaving out navigation context. Recreating
the activity restores the chapter the reader reached after following the initial link.

For private testing, the app also accepts `com.rezics.mobile://open/<locale>/books/<id>/read?release=…`. An
unverified canonical HTTPS link can be sent directly to the test app with a package-qualified Android intent. An
ordinary HTTPS link needs the `rezics.com` Digital Asset Links association for the installed signing certificate.
Verify that association separately with `adb shell pm get-app-links com.rezics.mobile`.

## Retry a packaged chapter

Returning to the foreground or regaining connectivity leaves the current packaged
chapter and any removal review open. Choose **More actions → Retry this reading**
to request the Website. This applies to the [packaged entry](../web/src/books/reader/mobile-offline-entry.tsx).
The hosted route still revalidates its viewer and source when connectivity changes.

The [plugin](android/app/src/main/java/com/rezics/mobile/RezicsOfflineBookPlugin.java)
accepts `retryPackagedChapter({ href })` from the modern origin-scoped main frame.
The address is an equality check against the canonical document currently served by
[the bootstrap](android/app/src/main/java/com/rezics/mobile/OfflineReaderBootstrap.java).
The resumed [activity](android/app/src/main/java/com/rezics/mobile/MainActivity.java)
owns navigation. A different active document, a pending sign-in completion or an
invalid selection cannot supply a retry. No caller provides a return destination.

- `offline` keeps the reader open. Retry after Android validates the network.
- `unavailable` or rejection leaves the current document alone.
- `opening` starts a fresh Website request. The activity retires local interception
  first. [MobileLinks](android/app/src/main/java/com/rezics/mobile/MobileLinks.java)
  keeps the original validated Web path, including `returnParent` and `returnCursor`,
  only while its download key matches. Choosing another chapter or translation
  starts a separate return path. The Website checks current access and Contents.

A restored document still needs revalidation. No new position or return history is
stored. [Why reconnect leaves a reader in place](../../docs/research/product-visits/pocketplace.md)

## Recover a failed chapter load

The [local page](native-assets/index.html) embeds its mark, typeface and
[shared styles](../../packages/ui/README.md#pages-outside-the-app) so it can load without a network request.
Leave space for the system insets and keep the primary action in reach with large text.

A hosted request can start online and fail after the network drops. For an exact chapter while
offline, Android checks the packaged reader and looks for that specific download. The local page
receives the route locale, exact availability and an optional localized action label. Chapter
addresses, text, titles and positions stay out of that document. If the packaged reader is
unavailable, the ordinary error page still works.

A network failure on a hosted chapter GET opens the verified copy immediately while the same visit
is still in the foreground and offline. Interception rechecks the pin, the retained file and connectivity.
A changed condition returns to the local retry page. Recovery cannot issue a new Website request,
follow an HTTP refusal, retry a failed package or choose a different chapter.

For manual recovery **Open chapter** and **Try again** both recheck connectivity. Offline,
the packaged reader admits the exact copy through its ordinary request interception. Online, Android
retries the full Web address with its return coordinates. The canonical download address can stand in
for that address only until the reader moves to another target. Never substitute the most recently
updated download for an explicit request. Sign-in completion keeps its own navigation.

On an exact miss, offer **Downloaded chapters** only when another intact copy exists. A main-frame
gesture on the local page opens the [Android chooser](android/app/src/main/java/com/rezics/mobile/DownloadPicker.java).
It shows the chapter and publication, selected language when present and distinguishing pin fields
for matching labels. Cancel or Android Back dismisses it without adding Web history or changing retry.
Selecting a valid row begins a separate exact visit. Regular Back skips the internal failure page.
[Why Android needs its own choice before opening Reader](../../docs/research/product-visits/mobilebooks.md)

The lookup checks up to eight existing slots for the site in one pass off the UI thread. A missing
or invalid slot cannot supply a choice. The chooser holds metadata and copy revisions only. A changed
copy invalidates the selection. Opening still checks connectivity and the ordinary reader validates
retained bytes again offline. Neither lookup nor selection writes a position.

To exercise the boundary, save two chapters with matching titles. Start a hosted load with a return
cursor and disconnect before it completes. Check the exact copy opens without another tap.
Repeat with the app in the background and with an HTTP refusal. Both keep manual recovery.
Cold-start a different release with no download. Open the list and press Back, then reconnect
and retry the original address with its cursor. Repeat offline and choose the second copy.
Check its release and verify that Back skips the error page. Repeat without any intact
downloads and check that only retry remains.

### Reference decisions

The [product visit](../../docs/research/index/product-visits.md) asks what happens to a cited passage
when a release changes. These reader behaviors informed the recovery design.

- [Readest sync](https://readest.com/docs/sync) distinguishes a shelf entry from a file on this
  device. Tapping a cloud-only book can fetch it. We show whether the requested version can open
  offline and leave retention to the explicit download action.
- [Librera’s recent reads](https://librera.mobi/faq/sort-library-by-last-read-date/) puts the current
  book first and leaves unopened books out. [KOReader’s previous document gesture](https://koreader.rocks/user_guide/#tip-switchdocuments)
  lets the reader switch between documents. Both support returning by recency. Here a download’s
  update time can reflect another reader’s position, so it cannot identify a failed link.
- [KOReader’s history selection](https://github.com/koreader/koreader/blob/master/frontend/apps/filemanager/filemanagerhistory.lua)
  reports a missing file when the selected entry is unavailable. We keep the requested version in
  place and offer retry after reconnection. A matching title alone cannot establish that the saved
  text, language and release match.

## Shared Subject and Collection links

Build the Android debug package with `-PrezicsSharedLinks=true` to register these routes on the existing activity.
The Website deployment also sets `NATIVE_SHARED_LINKS_ENABLED=true` to allow their system-browser sign-in.
The ordinary HTTPS App Link requires Digital Asset Links verification for the installed signing certificate.
The debug scheme can exercise Android routing against an isolated Website.

The supported links are localized Subject detail URLs with an exact ID and an optional slug, and localized
Collection detail URLs with an exact ID. Subject links can carry an exact `realm` selector. Collection links can
carry `layout=grid` or `layout=list`. Android forwards the accepted address to the existing Web Router. A warm
reopen of the current address rereads it so the Web route applies current access. Android Back follows WebView
history and skips the internal sign-in documents. Signed-out and revoked access use the shared Web route states.
External Web navigation with a user gesture opens outside the WebView. If Android delivers a supported Website's
Subject or Collection link whose route details are outside the native profile, Android opens the original URL in an
external HTTPS handler.

If Android recreates the activity and repeats the launch link, the app restores the selected layout when the
saved address is a supported link to the same Collection in the same language. A new link keeps its own layout.

## System-browser sign-in

In **Interactive reading**, try a choice as a guest and select **Sign in to save** at visit 2.
Cancel once, then sign in. The online `/play` return uses the original WebView so the player can
add that trial once or keep the account route. Check both routes in **My visits** on a second
device after transfer. A play address cannot open a downloaded chapter. Losing the original
WebView can still end an unsaved trial.

The existing Web sign-in link for a frozen Book opens in a system-browser Custom Tab. The app sends the current safe reader
path, a random attempt and an S256 challenge. Android Keystore protects the pending verifier across an app restart.
The Website's existing confidential OAuth client remains in charge of authentication. The handoff needs the matching Web BFF, which redirects the system browser to the configured HTTPS
`/auth/mobile/return` App Link. Android accepts its most recent unexpired attempt and submits the opaque grant and
local verifier through a same-origin form. Book uses the exact hosted reader document. Shared detail links use a
fixed same-origin preparation document. The Website sets its own HttpOnly session cookie and redirects to the stored
exact address. Returning without the callback cancels the pending attempt.

If Android recreates the activity on cancellation and repeats the original chapter intent, the saved chapter
still takes precedence. A new supported link or a valid sign-in callback retains its own destination.

In Web Storybook, open **Book → Reader → Installed Reader → Mobile Sign In** and choose **Sign in**.
Cancel to keep reading, complete the simulated sign-in to reread the earlier French chapter, or simulate
withdrawal to check that the passage disappears. This exercises the Web link and reader with local fixtures.
It does not exercise Android activity recreation, the Custom Tab, App Link, verifier or session cookie.

An isolated HTTPS callback witness requires a matching Web BFF origin and an Android App Link association.

## Downloaded chapters

The Web reader can explicitly retain a complete CC0 chapter at its exact reading URL through `RezicsOfflineBook`.
The Android library holds up to eight chapters in app-private storage, scoped to the serving Web origin.
Each download can be reopened or removed independently. Saving another chapter at capacity requires removing a
download first. Saving the same exact chapter updates its existing entry.

Before saving or reopening a copy, Android checks the retention permission, language, licence and
SHA-256 of the decoded bytes. The manifest must name the same catalogue and chapter document
or the corresponding thread and Post. Mixed targets and catalogue openings are ineligible.
The source kind, release, revision and selected language distinguish downloads even when body IDs coincide.
Each viewer can save a separate position in the same download. Saving or clearing one viewer’s position
leaves the others intact. Removing the chapter removes all its device positions.

`android:sync:offline` packages the existing Web reader and its assets in the debug APK. When Android starts offline,
the app opens a retained chapter and the reader can navigate to another exact downloaded chapter through its library.
The regular `android:sync` command prepares the hosted WebView without generating that reader bundle.

### Preview and export one download

Use the installed [`RezicsOfflineBook` plugin](android/app/src/main/java/com/rezics/mobile/RezicsOfflineBookPlugin.java)
through `window.Capacitor.Plugins` in the trusted reader. The origin-scoped main frame must be
showing the selected chapter in the resumed Android app. The host keeps the bridge and preview ID
private. Offer an assistant only the selected result after the reader approves that disclosure.
Never give it the inventory, native plugin or a viewer ID.

1. Call `previewExactChapter({ href })` with the selected [canonical chapter address](../web/src/books/reader/offline.md#one-exact-chapter-on-a-native-host).
   Use the relative download link without return coordinates. A successful preview returns
   `{ state: 'ready', previewId, chapter }`. Compare the exact link and titles with the selection.
2. To stop, call `cancelExactChapterPreview({ previewId })`. The result is `{ cancelled: boolean }`.
   A cancellation processed before delivery prevents that export. It cannot recall a delivered result.
3. To finish, call `exportExactChapterInfo({ previewId })`. Only `{ state: 'exported', chapter }`
   confirms that the same download was present at delivery. Both replies use
   `chapter: { href, publicationTitle, chapterTitle }`. All three fields are strings. The link pins
   the edition, occurrence, source, revision, digest and language. Export returns metadata only,
   with no storage write, network request, file path, chapter body or reading position.

Each call that supplies metadata checks up to eight slots through the existing download validator.
The host rechecks the active visit and copy before replying. Replacing a copy or removing and
downloading it again invalidates the preview even at the same address. Saving a position leaves
the copy intact. Downloads are shared by origin on Android. Viewer-specific positions stay private.

| Result | Recovery |
| --- | --- |
| `{ state: 'unavailable' }` or bridge rejection | Check the admitted reader, current exact link and local download. Restore a missing copy through the regular online download offer. |
| `{ state: 'changed' }` | The selection or retained copy changed. Select and review the current version again. |
| `{ state: 'expired' }` | Start a new preview. One preview lasts up to 60 seconds. Another valid preview, cancellation, successful export, page or history navigation, pause or recreation ends it. |

After a lost reply, preview again. To resume reading, open the returned `href` in the admitted
reader at the same site. Its existing [local read](../web/src/books/reader/offline-visit.ts)
calls `readExactChapter({ href })`. Offline it validates the local manifest again. Online it
requests a fresh Website read. A metadata export grants no right to the text and cannot override
a refusal or restore a removed copy.
