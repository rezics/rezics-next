# Realm appearance caller lifetime

The appearance panel binds one read, save, selection and upload visit to its original Realm, QueryClient session
source and revision, signed-in account, CSRF credential, readiness, locale and adapter. A same-account cache update
retires the visit even when the visible session fields return to their prior values. The query key includes the
source generation and visit ID, so a new visit cannot read private data, drafts or uncertain intent from an older
cache entry.

The settings controller keeps the adapter it was created with. It checks caller and operation tickets before every
read, save, selection, upload or resume transport, before an upload's chained selection read, and after each await.
Retirement hides its draft and aborts the uploader signal. The uploader reads the existing browser session token for
each bounded reserve, byte upload and processing read; the session-cache subscription aborts that signal as soon as
the original session generation changes, preventing later transport legs from using a replacement credential.

Selection previews carry the opening visit, source ticket, exact slot and input and the current Realm head. Editing,
closing, reopening, changing the head or retiring the caller invalidates an older preview response. A current
uncertain save retains its original command, key and head for explicit retry. Use an admitted confirming read
when present. Otherwise the visible editor checks the exact settings once after conflict or an interrupted save.
Show current and draft together. A matching read alone cannot confirm the command. A conflict still needs a
choice to discard the draft or continue editing against the latest head before any new attempt. Ordinary rerenders preserve the active controller and
selection, while Strict Mode effect replay reconnects the same visit with a new connection ticket so old promises do
not become current again.

Keep the Realm and field together in the selection legend. Show the validated image source as a link beside
its preview and mark draft fields. Keep current and draft labels together in conflict review.

An available rules preview links to the exact localized post revision. Its optional address disclosure contains
the same path for copying. Opening the link in the current tab goes through the appearance departure guard.
Browser Back returns to the saved settings and never restores a discarded selection or grants edit access.

Decision: one file selection retains one reservation key with that file. The site forwards the caller's
`idempotency-key` unchanged to the mounted Realm media route and mints a key only when the caller supplies none. An
uncertain reservation retries the original file and key even without a known media ID, so the kernel returns the
reservation it already created instead of a second object. A known media ID resumes that reservation. A deliberate
new selection mints a new key.

Native readers, permission checks, media reservation, upload completion, derivative summaries and server commands
remain the authorities for visibility and persisted appearance. Focused checks pin key forwarding at the media
handler and the appearance retry; caller-lifetime checks type the delivered rules link rather than removed Post ID
fields. Keep those plus the existing session-cache, Board-image identity and native
attachment cases. Add no page stories for this source landing. The storybook site walk stays with the complete
Auth06 and Community07 acceptance.
