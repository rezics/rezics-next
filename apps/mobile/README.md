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
Back skips internal sign-in and error pages. If a hosted load fails, Try again reopens the validated
reader or shared address, or the Web home page when no supported address is available.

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

## System-browser sign-in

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
