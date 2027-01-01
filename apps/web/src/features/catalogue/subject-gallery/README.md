# Subject gallery and video delivery

A gallery appearance belongs to its parent. Its statement ID identifies the occurrence even when a
work appears twice. Position controls rail order. Preferred rank identifies the initial selection,
unless the reader chose a different entry or opened a specific appearance. Only released properties,
visible statements and disclosed typed targets contribute to the rail. See [projection](model.ts)
and [the shared Gallery](../../../../../../packages/ui/docs/media.md#gallery).

## Place a video

Choose **Add a video** in the Global gallery. On a video, open **More actions** beside the work title
for Studio, placement changes and additions. Empty galleries offer the action directly. The relation editor checks the
holder and released target type again. Select an existing Video work, enter the role, caption, credit
and position, then review the proposal. **Edit placement** reopens the exact target and optional
part key for comparison. A selected candidate can have normal or preferred rank. Keep a repeated
appearance distinct with its own part key. Follow the title to read the Video work independently.
A return from the work or editing keeps the appearance in `#media-<statement>`.
From a Zone overview or Gallery, following the work title also keeps one list in that Zone.
The Zone checks that the list is still in its navigation before offering the way back.

**Open in Studio** opens separate intake and review for the selected work. In a Global game
gallery, an eligible trailer or gameplay role also carries the holder and statement
IDs. Studio verifies the exact placement and invites the uploader to
[offer a public copy](../../../studio/video/README.md#offer-a-game-gallery-copy).
The link carries no storage choice. Releasing media and adding a placement are separate editorial choices.
A cover comes from the catalogue. After reveal the selected stream can show its own authorized
poster. A provider choice or local file never borrows another source’s image.

## Choose a source

An independent Video work puts the admitted cover and Play target first. Its title, credits and
current source follow the picture. The [description](../../../video/description.tsx) fits three lines
from the short text, selected readable synopsis and available cut facts. Open it for the formatted
passage and details. **Chapters** and **Transcript** share a reader above recommendations on
desktop or below the picture on narrow screens. Omit unavailable sections. See
[Watch a cut](../../../../../../docs/capabilities/creation/video.md#watch-a-cut).
Movie and Episode overviews keep their own lead. External destinations show their provider and explicit
action. Without poster access a hosted stream uses the same Play target on a neutral surface.

Open the source button for other releases, verified destinations and eligible device playback.
The [source picker](../../../video/source-picker.tsx) keeps its cursor and filters separate from playback.
Opening a work or moving the picker follows up to four admitted pages to reach an eligible source.
Empty pages keep their position out of Back. Stop at a failed read, a block or a repeated cursor.
Dismissal discards the preview. Choosing Play commits the new source and language preferences.
Use each source’s menu for additional actions such as copying its pinned URL or correcting a cited
destination. Quality and track changes stay in the player.

The [shared player](../../../video/view.tsx) serves Video works, Movie and Episode main features,
gallery appearances and document references. A linked Post sends its thread, post, revision
and node identity with each access check. Studio uses its exact review entry. The
[resolver](../../../video/resolve.ts) checks the requested cut, package, interval, source and languages
before ranking choices. One explicitly preferred external destination can lead. Otherwise an
eligible stream leads, followed by an official embed and other cited destinations.

Each external choice comes from a disclosed `rezics:watchUrl` statement with a cited public URL.
Language, status, edition and timeline claims stay with that statement. Conflicting edits on one
provider ID disable time transfer. The primary destination is checked automatically against its exact
statement, provider URL and cut. In the open picker one fresh source page supplies all links. A hidden
visit clears links, and a failed or changed check requires a new choice. Opening the external link
is explicit. Loading the YouTube player checks the same choice again. No provider request
precedes that action. An embedding failure leaves the separately checked destination available.

A selected local file uses a temporary browser object URL. Changing source or leaving the visit
stops the player and releases that URL. File bytes and device paths stay on the device. A
work-wide or placement-wide block retires every option. A failed read offers retry. A successful
empty read keeps the work and its return path available.

## Choose another work

On a Video work, [recommendations](recommendations.tsx) open an independent work in the current
reading Context. A shared gallery can supply other playable videos and a link to the gallery owner.
The placement supplies its own purpose and credit. The reader also samples a disclosed series,
creator and topic from the current work, and up to two directly related works. A match uses a
Subject ID. A shared name alone supplies no evidence. A Global visit keeps a separate, complete
[list of citing Posts](../../../video/post-appearances.tsx) with their exact revisions and blocks.

The first gallery can contain just the current work and a video without delivery. Continue automatically
through fully filtered windows, up to four steps per turn. Citing Posts use the same bound independently.
**More recommendations** continues after a visible sample or the limit. **First page** restarts the sample.
A failed source offers retry while other sources stay usable. Changing the reader, work, Context, language
or spoiler ceiling discards the previous reading.

Each [catalogue step](recommendation-read.ts) reads at most one inverse gallery placement, eight
siblings and six inverse video links for each of the three shared facts, using the existing
[relation windows](../../../../../../services/kernel/src/semantic/current-relations-cost.md).
An inner continuation rechecks the same holder. Each page suppresses repeats of the current work,
its own choices and the last 32 displayed IDs. Retain at most the remaining candidates of this step
and the four source positions. A [delivery step](../../../video/recommendation-delivery.ts) checks up
to eight hosted summaries together for a signed-in reader and at most two individual resolutions
for external or still undecided choices. A guest uses individual resolution only. The work page
checks delivery again on arrival. Browsing starts neither playback nor a provider request.

## Play and share

On a standalone Video work, [theater mode](../../../video/watch-layout.tsx) extends to the far edge
of the page and keeps the usual inset beside the desktop sidebar. The sidebar can open and close
while the same player stays mounted.
The shared chapter and transcript panel moves alongside the title when space allows.
Gallery expansion stays in the gallery viewer.

Play and Show transcript each require the server to authorize the current publication revision.
An active [Video work](../../../video/player/README.md#leaving-the-picture) can remain in a miniplayer
during site navigation. The
[media engine](../../../video/engine.ts) attaches the authorized HLS presentation and retires it on
expiry, selection, session or Context change. The delivery owner rechecks each resource request.
After a bounded decoder or transport repair, an automatic selection can try one untried hosted
equivalent with the same cut, duration and tracks. A provider change always needs a new action.

[Moment links](../../../video/links.ts) normally keep the timeline and integer millisecond position.
They survive a verified re-encode of the same cut. An explicit package pin retains that revision.
An interval has an exclusive end. A missing pin leaves a separate choice to see current versions.
A source link also selects the publication or cited statement. Scope returns use the selected Realm.
Following a song or scene from a linked passage preserves its public cut and interval on return.
The link takes no position from the player or Library.
Only Global visits offer public Cite. Standalone hosted visits outside excerpts can deliberately
save or resume through Library. Gallery, local, review and provider playback create no Library entry.

Use [the gallery stories](../../../stories/catalogue/presentation/subject-gallery.stories.tsx) for
external-only, mixed, unavailable, withdrawn and empty visits. The game, screen and software
showcases exercise the same reader with their own presentation and return links.
