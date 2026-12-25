# Subject gallery and video delivery

A gallery appearance belongs to the parent. Its caption, position, spoiler level, video purpose and
credit describe that occurrence. The selected statement ID identifies it on return, even when the
same video appears twice. A related Video work or Creative asset owns its own title, discussion and
collections. An ordinary attached image stays on the parent.

Only the current released property, a disclosed typed target and an admitted statement can supply a
destination. The gallery reads delivery for the selected target in the same Context and reader session.
It retires that request when selection changes. A missing source, a failed preview or a withdrawn
target read cannot redirect the reader to another work. Open the title to read the work independently.
The return link goes to the exact appearance on the overview or Gallery page.

On a Video work, cite each external viewing option as a separate `rezics:watchUrl` statement. The
player uses HTTPS links without credentials or a custom port. YouTube opens inline on request. Other
hosts open through explicit links. A homepage, a linked catalogue file and a gallery membership
provide no playback permission.

For video cleared for public delivery by REZICS, deploy the MP4 or WebM at
`apps/web/public/videos/<id>.<format>`. Map its lowercase Video work UUID to `mp4` or `webm` in
[`public-videos.json`](../public-videos.json) in the same build. An empty map publishes nothing.
Remove the file and map entry together when withdrawing it. Use a private delivery service for
restricted material. No catalogue access setting can protect a public static file.

A reader can choose a playable local file on the Video work. The browser plays it directly, using a
temporary object URL. It is never uploaded or saved in the catalogue. Removing the file restores the
public player if available. Leaving the visit stops playback and releases the object URL.
