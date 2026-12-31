# Web video player

[Watch a cut](../../../../../docs/capabilities/creation/video.md#watch-a-cut) in the gallery,
on a work or in a cited passage. Start with the [gallery story](../../stories/catalogue/presentation/subject-gallery.stories.tsx)
and the routed [video work](../../stories/subjects/games/game-showcase.stories.tsx).

- [VideoView](../view.tsx) owns admission, the current source, explicit provider startup and the return target.
  Keep the player import lazy. The same media element stays mounted while people compare sources or expand the gallery.
- [Stream](../stream.tsx) uses the forwarded [Video.js React video ref](https://videojs.org/docs/framework/react/reference/components/video).
  [The delivery adapter](../engine.ts) alone attaches the checked HLS manifest, enforces expiry and supplies
  the active and manual quality levels and available audio tracks. Device files use an object URL for the visit.
  A provider iframe retains its own controls.
- [PlayerFrame](frame.tsx) composes Video.js controls inside its fullscreen container.
  [Settings](settings.tsx) reads the current media and tracks. [The timeline](timeline.tsx) reads chapter
  cues and previews under the playback handle. Cited intervals have a bounded slider. Controls stay in
  the player, while the page owns source selection, private bookmarks, public links and editing.
  [WatchLayout](../watch-layout.tsx) widens just the player slot below the sticky header.
  A gallery supplies its own expansion action.
- With focus in the player, use Space or K for playback, M for mute, C for subtitles and the arrows for
  seeking and volume. On touch, double tap the left or right part of the picture to move ten seconds.
  The same button opens and closes each [settings panel](panel.tsx). Keep these menus non-modal so
  the other controls remain usable. Escape returns from a settings subpage.

## Views and reading

[Viewing modes](modes.ts) share one media element. T switches theater or gallery expansion. W uses
a manual popover in the document’s top layer and keeps the page’s place when the player fills the browser.
F asks Video.js for platform fullscreen. On return, keep the previous view. Exercise W → F → F → Escape
in a standalone canvas, since the browser view ends at an iframe boundary.

The chapter name and the watch tools open the same [reader](../watch-navigation.tsx).
The [layout](../watch-layout.tsx) keeps the picture and recommendations mounted. The reader moves
above the recommendations on desktop, alongside the title in theater or below the picture on
narrow screens. The activated transcript stays mounted while reading chapters. Keep search, scroll
and playback state on tab changes and resizes. Close the reader with × or Escape and return focus
to its control. The [description](../description.tsx) expands and folds independently.

The current watch binding supplies the admitted cut's clock to
[Post comments](../comments.tsx). Selecting a matching moment, chapter or transcript line changes
time while preserving pause. Source replacement retires the previous binding and the reader.
See [Watch a cut](../../../../../docs/capabilities/creation/video.md#watch-a-cut).

The [player panel](watch-panel.tsx) owns saved screenshots, gallery chapters and fullscreen reading.
Keep all controls inside fullscreen. Open captures from the preview or settings. Compare
[YouTube chapters](https://support.google.com/youtube/answer/12825599) and
[transcript navigation](https://support.google.com/youtube/answer/15930243).

- Only a full cut with an admitted track offers a [transcript](transcript.tsx).
  [Cue reading](transcript-cues.ts) reuses loaded cues or loads a disabled track separately, preserving
  the selected CC language. Search, jump and export operate locally. Scrolling detaches automatic following.
  Keep long transcripts windowed. Check Home, End and returning to the current cue.
- [Frame capture](capture-frame.ts) samples the decoded picture once, at its native size. Respect
  browser restrictions and leave provider iframes alone. The current source owns at most 20 PNGs
  or 64 MiB in memory. Remove individual frames to make room. Load ZIP support on demand.
  Check repeated captures, timestamp seeking and the blocked-frame message.

## Leaving the picture

The [application session](../session.tsx) owns a single hosted player for a full Video work.
An [outlet](../watch-player.tsx) moves the same surface between the page and a [miniplayer](mini.tsx)
on scroll or site navigation. Only the active work can publish tracks to its own description.
On return, resolve the current source before binding the surface. Keep the checked handle in memory.
Ending the visit, changing identity, expiry or a replacement retires it. A gallery, excerpt, local
file, review or provider never starts this session.

[Picture preferences](../pip.ts) independently control automatic docking and the browser Media Session
action. Leave manual entry available through the desktop context menu and native picture in picture
in settings. The browser decides whether a tab switch qualifies. Allow the action to arrive before
pausing hidden media. Exercise the [automatic transition](https://developer.chrome.com/blog/automatic-picture-in-picture-media-playback)
in a top-level HTTPS tab with audible media and site permission. Verify the paused and disabled cases
and return to the same page or miniplayer. The Storybook manager embeds its canvas in an iframe.

## Timed comments

Only the [Danmaku story](../../stories/catalogue/presentation/video-danmaku.stories.tsx) imports
[DanmakuProvider](../danmaku/index.tsx). The production [extension context](../extension.tsx) defaults
to empty. The provider binds its controls and canvas to the admitted timeline. Seeking, pausing and
speed changes follow the media clock. Reduced motion uses stationary comments. Local sends and display
preferences live only in the mounted example. There is no service or URL switch.
