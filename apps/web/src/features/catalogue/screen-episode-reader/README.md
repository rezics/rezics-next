# Screen reading, preparation and return

`ScreenProfileOverview` is the ordinary Movie, TVSeries, TVSeason and Episode caller. It owns one current
profile and its admitted episode ranges. `visit/owner.ts` owns bounded navigation and keyboard return. The native
`actions.ts` / `read.ts` operands are Subject, Type, locale, Context, opaque cursor and an optional exact parent window.
Display preferences do not authorize or parameterize a native read. An admitted membership can render the
cover supplied on its exact native summary. The reader's suitability setting applies to the cover and adds
no native read.
Episodes and seasons lead into the cast. Cast links open the corresponding actor or voice
credits for visible roles. Principal production rows also open their own Credits stream.
A window containing only seasons uses a poster grid. The [season carousel](range-carousel.tsx)
scrolls a single row of five-episode choices above a vertical list. Use the exact disclosed first
and last positions in each group. A return reveals the group containing the selected membership,
focuses its row and gives it a soft background without changing its alignment. Use the arrow keys
or Home and End to select another group. Choosing a group leaves the return address unchanged.

[Season ranges](ranges.ts) can join two verified consecutive reads at a five-entry boundary.
The second range keeps its own cursor. A return at the end can prepend the start only when its
next cursor is the incoming address. A duplicate membership, failed read or numbering gap keeps
the requested window intact. Further issued addresses use the carousel edge controls.
Specials, missing numbers, mixed membership and restricted entries retain native order and literal
positions. These lists initially show six entries and expand in place. An admitted Contents view
supplies the full-list link with the same Realm and return address.

[Parent navigation](nearby.tsx) projects one native window into the shared
[media sequence](../../../media/sequence.tsx). The same entries back the carousel and the list.
[The parent](parent.ts) must be a disclosed, active membership of the current subject, with the
same statement and target as any admitted route hint. Each choice carries the parent cursor and
Context. Use the exact summary cover and disclosure threshold. Evidence remains on the parent.
A direct visit can preview a parent’s first window when one placement is disclosed and no supplied
count contradicts it. Only preview neighbours when that exact occurrence is present. The panel
can still open the first page and follow an issued cursor.

[Sequence navigation](../../../media/sequence-navigation.ts) retains the shell for a primary click
to one exact destination. Modified clicks use the same native link. On arrival, check the new
Subject's membership before reusing summaries during the supplemental read. The episode owns
its discussion and media. The sequence belongs to the parent, reader, locale and release.
The [watch reader](../../../video/watch-reader.tsx) hosts the list next to the picture or the discussion.
Chapters use the cut clock. The [playlist picker](../../../music/playlist.tsx) selects a queue occurrence.
[Screen reading](../../../../../../docs/capabilities/catalogue/screen.md#watch-an-episode-and-choose-another)
covers the visible choices and the recovery path.

The ordinary Subject caller supplies the committed public address, including locale and fragment.
Screen cursor and selection changes keep one reading while a new Subject loader result arrives.
Only a page change for the same reading and publication revision preserves the bounded address trail.
Previous can revisit the same successor. A jump into a cycle still stops. Each address uses its opaque
cursor. The next page cannot be inferred from the last episode number.

The series and season actions open Work parts at inverse `schema:isPartOf`. Link an existing part or create
one. A series accepts seasons and episodes, while a season accepts episodes. The create form reads the parent
in the current context and locks the chosen child type. An explicit confirmation carries the parent and
optional published position into the create command. A separate membership proposal remains available for
a created but unlinked part. No delivery or progress state establishes membership.

Opening an episode retains one validated upstream series membership on the season return address.
Both links survive a fresh load. Browser Back uses separate series and season
openers bound to the history entry and reading. Both returns reveal the exact position when admitted.
Turn on **Sources** to inspect the supplied membership evidence for several seasons or episodes
at once. Each row opens and closes independently. Concealing a spoiler again removes its title,
link and evidence while other rows stay open. Changing ranges or turning off **Sources** closes
the expanded evidence. None of these actions changes the return position or reads another page.

Keep the first actual spoiler preference outside native query and visit identity. An absent setting,
including the Subject caller's shared `defaultReader` sentinel, renders at level zero. The first actual setting
binds once, including an actual zero; repeated equal settings preserve pending reads, current facts, selected
evidence, the native cursor and Previous addresses. Apply the setting to facts and episode evidence immediately.
The current window keeps its definition identity while a continuation is pending, retaining only that scalar,
never the old page body. A newly observed definition replaces the visit.

Exact occurrence return uses holder/property/statement; episode return uses the original native membership.
When an exact target is hidden only because settings remain unresolved, keep its keyboard intent until preparation
or interaction. After preparation, only disclosed current evidence can receive exact focus; missing or hidden
evidence uses the existing region fallback and consumes the intent. Explicit disclosure does not revive consumed
focus. Pointer, keyboard and competing focus activity retain their cancellation rules.

Later preference replacement or loss advances a monotonic revision, including returning to an earlier value.
Subject, Type, release, Context, Realm, viewer, session/credential observation, locale, source observation and
browser-address replacement retain their existing retirement. Retired rows, callbacks and focus never revive.
Normal Back/Previous, explicit Retry and stale-window restart remain native reads of their original addresses.

The [navigation owner](navigation.ts) owns cursor, selection and bounded episode return addresses;
[current visits](../screen-current-visit.ts) own correction/occurrence returns. The shared
[Subject address owner](../../pages/subject-visit-navigation.ts) validates return addresses, and the
[session owner](../../../session/README.md) owns browser observations and address leases.

The reader replaces its window on navigation. Each read uses `WORK_PARTS_PAGE_CAP` and a 1 MiB
retained-page ceiling. A numbered season can use one additional read for neighbouring choices
(40 native rows and 2 MiB total). Other readers load a single window. Each cursor is at most
8192 characters. Retain at most eight recent addresses including the current one.
Each address retains at most one [cycle checkpoint](../../../search/visited-pages.ts) of the same size.
The oldest address leaves as the list advances. Preparation adds no read, hydration,
prefetch, body copy or page scan. Current and episode regressions cover pending/ready preparation, native call
counts, exact return admission, disclosure, Previous and later replacement; integrated execution is separate.
