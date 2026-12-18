# Story arc reader

The ordinary Subject overview offers this public reader for `wd:Q2620972` and for works whose current
composition discloses `rezics:storyArc` slots. It complements the existing narrative Summary and Details;
those components retain document language, partial precision, source association and spoiler controls.
The [Subject owner](../../../../../../docs/subject-pages.md#read-a-story-arc) owns composition;
[native relations](../../../../../../services/kernel/src/semantic/README.md#relations) own stream meaning,
ordered slots, qualifiers, disclosure, freshness and opaque continuation.

The current immutable Release admits each direction separately. Work → arc memberships, arc ← work memberships,
other directed containment and narrative sequence stay distinct streams. Native order is retained verbatim;
positions, first/last parts and sources stay with the exact holder and statement. No date/title chronology,
transitive membership, recursive graph expansion, replacement writer or character hydration is introduced.

An arc's disclosed inverse member-work row can open one bounded `schema:character` forward window on that work,
filtered by this arc only when released `wdt:P518` filtering is admitted. Unqualified appearances never substitute
for that window. Missing configuration offers an explicit unsupported state and the existing Details path.
Empty, withheld and unavailable readings remain distinct. A failed continuation retains the previous window
and retries the same address; concealment or invalidity removes it. A missing page never establishes an arc's end.
A repeated cursor, duplicate assertion or mismatched holder/statement/target/filter makes the window unavailable.
Rows without native assertions disclose no context because their spoiler qualification cannot be evaluated.

The entire assertion, title, navigation, qualifiers and sources stay behind its spoiler gate. Every successful
window replacement resets reveal consent. The narrative Summary remains the existing composition component.
All windows and controls retire on viewer/session/exposure, subject, Context, Realm, locale, settings replacement, source
observation, Query provider or lifetime replacement; late responses cannot restore them.

Decision: unresolved display preferences project the safe defaults without adopting them as prepared settings.
The first defined settings, including default-valued settings, are preparation of this same native reading.
Adopt them without replacing its lease, page, stream, cursor, eight-address Previous trail, failed exact-address
retry or pending request. Equal setting values remain the same observation. Once prepared, any different settings
(or a return to unresolved settings) retire the whole reading permanently, including A/B/A changes; only a fresh
source starts a new reading. Preparation never overrides another retirement reason.

Preparation immediately reprojects every retained row. Local reveal consent belongs to its spoiler level;
changing that level drops consent for assertions still above it. A newly concealed assertion loses its selection,
member window and link destination. Equal levels retain explicit reveal consent. Content which remains visible,
including a revealed member now admitted by preferences, keeps the same mounted child and native read.
Keyboard return uses the surviving visible link or current heading, and intervening focus/pointer activity
cancels that intent. Shared SpoilerBlur keeps the same visible child mounted when preferences lift the gate.
The arc checks its current reading on activation and retires the selected member on concealment.

Decision: public destinations open in a new tab, retaining the originating work or arc's exact mounted window;
keyboard return restores its still-meaningful link or the reader heading. Only one member appearance window is
open at a time, and its Back action restores the member control. Existing correction/classification owners retain
all edits, ballot state, unknown-command and review recovery. Current Character destinations retain their owners.

Decision: Previous reads the most recently admitted prior address again; Start clears the trail on success.
Fresh stream discovery deliberately drops a rejected stream/cursor and asks the current native Subject for its
released streams, preserving the exact arc filter for a member window. It never clears whole-reading retirement.

Each disclosed row shows the stated position and range. Inspection shows the named holder, direction,
remaining qualifiers and grouped references. Opening a member selects that same assertion. Each accepted replacement,
even an equal response, clears selection, reveal consent and child state. Changing stream closes the child at
once. Previous and Start remain deliberate recovery choices after unavailable continuation; the alert names the failed
action and marks the retained page. Retry reuses the exact address without exposing opaque cursors. Withheld/invalid results remove rows and
all row targets, leaving exact Retry, current-stream discovery and the current Subject loader.

Keyboard opening focuses the child only while the original opener still has focus; pointer opening and read
settlement do not move focus. Close checks the original child lease before changing selection or restoring its
current opener. Hiding its spoiler gate retires that child. Removed current content can fall back to the current
heading only while focus remains unclaimed. Tab-return intent is cancelled by intervening focus/pointer activity.
The installed browser observation/cache subscription and retiring address lease fence equal-success session,
exposure, source, prepared-settings, Context, Realm, locale and page-departure replacements. Retired readings offer a fresh
Subject load; they cannot be revived by Retry or a matching payload.

## Cost

Each deliberate first/next/previous/retry/restart/stream read costs one exact Subject read, the existing active-definition
and immutable Release pair, and at most one relations/links page. Opening a member's appearances repeats this plan
for that exact work and arc filter. There are no per-row reads, target hydration, polling, prefetch, writes or
session/exposure reads. Display preparation adds no native or preference requests, hydration or retained history/payload.
At most one request per window is pending. One outer and one optional member window are
retained, each with at most 20 rows, 128 KiB per native row and a 2,686,976-byte page cap; Subject input is capped
at 4 MiB. Definitions retain the existing 4 MiB/1,024-Type/4,096-property limits and at most 64 streams. Cursors
retain at most 4,096 UTF-16 units. Old windows replace rather than accumulate. Each window also retains at most eight prior bounded addresses,
evicting oldest first, plus one accepted and one pending address. Addresses carry only Subject/Context UUIDs,
an optional arc UUID, one stream key (at most 256 UTF-16 units) and one cursor (at most 4,096 UTF-16 units).
The two trails therefore retain at most 16 address records (about 142 KiB of UTF-16 string contents at the caps,
plus object overhead); no prior row bodies, source objects or reveal consent are cached. Admission temporarily serializes
input; normalized JS objects and transport overhead add to these serialized bounds. Projection and rendering
are O(admitted bytes + rows), independent of total arc size.

Authored stories exercise the disclosed journey, unsupported definitions and unavailable continuation. They are
source examples, not native publication or rendered passes. Focused tests use generated native client seams and
mounted keyboard/spoiler/retirement journeys. Wrapping shell components, theme tokens and all eight
existing locales support phone390/desktop1280. Native/browser acceptance remains deferred to integration.

Preparation regressions extend `story-arc-reader-view.test.tsx` (first default/non-default settings, equal observations,
visible child identity, concealment, keyboard return, pending continuation and later A/B/A retirement) and
`story-arc-reader-recovery.test.tsx` (eight-address Previous, exact failed Retry, retained selection and pending child).
Existing replacement, withheld/invalid, stream and departure assertions remain in place.
