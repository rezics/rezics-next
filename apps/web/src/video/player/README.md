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

[Chapters and Transcript](watch-panel.tsx) share a side panel with the [screenshot gallery](capture.tsx).
On phones the panel sits below the picture in portrait and alongside it in landscape. Keep settings
reachable and respect the reduced motion preference. The reading panel and controls stay in the fullscreen
container. Compare the [YouTube chapter interaction](https://support.google.com/youtube/answer/12825599)
and [Frametica’s viewing tools](https://github.com/rezics/frametica) when reviewing these placements.

- Only a full cut with an admitted track offers a [transcript](transcript.tsx).
  [Cue reading](transcript-cues.ts) reuses loaded cues or loads a disabled track separately, preserving
  the selected CC language. Search, jump and export operate locally. Scrolling detaches automatic following.
  Keep long transcripts windowed. Check Home, End and returning to the current cue.
- [Frame capture](capture-frame.ts) samples the decoded picture once, at its native size. Respect
  browser restrictions and leave provider iframes alone. The current source owns at most 20 PNGs
  or 64 MiB in memory. Remove individual frames to make room. Load ZIP support on demand.
  Check repeated captures, timestamp seeking and the blocked-frame message.

## Timed comments

Only the [Danmaku story](../../stories/catalogue/presentation/video-danmaku.stories.tsx) imports
[DanmakuProvider](../danmaku/index.tsx). The production [extension context](../extension.tsx) defaults
to empty. The provider binds its controls and canvas to the admitted timeline. Seeking, pausing and
speed changes follow the media clock. Reduced motion uses stationary comments. Local sends and display
preferences live only in the mounted example. There is no service or URL switch.
