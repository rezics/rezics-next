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
  Add `data-video-theater` to a resizable page wrapper and remove its width cap while it contains
  `[data-theater]`. A gallery supplies its own expansion action.
- With focus in the player, use Space or K for playback, M for mute, C for subtitles, the arrows for
  seeking and volume, T for theater or gallery expansion and F for fullscreen. On touch, double tap the
  left or right part of the picture to move ten seconds. Escape returns from a settings subpage.

## Timed comments

Only the [Danmaku story](../../stories/catalogue/presentation/video-danmaku.stories.tsx) imports
[DanmakuProvider](../danmaku/index.tsx). The production [extension context](../extension.tsx) defaults
to empty. The provider binds its controls and canvas to the admitted timeline. Seeking, pausing and
speed changes follow the media clock. Reduced motion uses stationary comments. Local sends and display
preferences live only in the mounted example. There is no service or URL switch.
