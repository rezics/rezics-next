# Feed results

The [mixed Home consumer](home.md) owns default-path acceptance, conjunctive selections, exact Space lookup,
question receiving, one-page costs and the Home composition; this guide owns its shared result and card family.

Decision: Home loader regressions include both the native route catalogue and mixed-feed reads, keeping both
anonymous before the separate member read. Install Worker bindings before importing their production component graph.

Decision: Home omits conversation activity when the optional native summary field is absent; only an explicit
withheld result shows unavailable activity and its native retry destination. A current exact zero remains visible.

Decision: Home keeps the current feed generation eligible until its browser read settles. A client deadline only
changes a pending read into failure and cannot explain why the server-function request or mounted reader stayed
loading. The retained page-data run showed a busy Home region, but did not record browser request settlement or a
client mount notification; its separate native HTTP result does not establish either stage. Home exposes its client
mount notification and current result state, while page-data diagnostics record same-origin ServerFn start,
response, settlement, failure and pending counts separately from the selected reader DOM. A settled current read
updates the mounted window; replaced generations still retire and ignore late results.

Decision: A newer ready server seed replaces only the mounted anonymous default Home window, aborts its pending browser
read and rejects its late result; filtered, returned and signed-in windows keep their own reader ownership.

`FeedResults<T>` is the shared ordered list, availability, empty-state and recovery region. It renders one named
`section` and an `ol` or `ul` of `ContentItem` rows. It does not add a page landmark. The caller keeps its page
heading and selects `emptyHeadingLevel` (default 2) for the explained recovery frame.

The caller projects its existing owner result to `FeedResultsResult<T>`:

- `ready` carries the owner's readonly ordered `items`, `hasNext`, and explicit `availability`. Availability can
  include named `sources` using `ready`, `preparing`, `unavailable`, or `not_requested`. Owners without source lanes
  still state `complete`, `partial`, or `unavailable` explicitly.
- `loading` and each existing failure state keep their discriminator and optional owner code. Localized loading,
  failure, partial, empty, sparse, retry, and restart text comes from `messages`.
- `getItemKey` uses the owner's occurrence or entity identity. `itemPresentation` returns the existing
  `ContentItemProps` except `headingLevel`, which belongs to this region. Rows stay in the supplied order; the
  renderer does not fetch, merge, sort, filter, deduplicate, accumulate, or interpret them.

The owner keeps `busy`, retry/restart callbacks, and the actual Next control. `nextControl` is an existing button,
Router `Link`, or anchor, so its original cursor, scope, sort, disabled state, and browser navigation behaviour stay
with the owner. `emptyActions` is rendered only for a ready page with no returned items. A selector may set
`suppressResultMessage` only when it explains the current blocked result; ready rows, partial availability, and
unrelated failures remain visible.

## Empty feed and recovery

`FeedEmptyState` composes the optional shared `@rezics/ui/empty-state` frame with a decorative state icon,
semantic heading, concise explanation and separate recovery controls. Existing callers can keep their flat
`messages`; `messages.explanations` adds localized titles and descriptions without changing item/action ports.
The explanation alone is live, so controls are not repeatedly announced. Ordinary empty, sparse, partial,
loading, auth and closed states use status; a failed request, denied access, expired cursor, timeout or fully
unavailable result uses alert. No frame moves focus. Home retains its current-visit explicit Next focus owner;
background refresh never moves focus.

- A complete terminal empty result explains discovery, Following, an admitted filter, or the end of a continued
  window. Only the last case offers Start again. A sparse page offers its original cursor-bound Next control
  and never claims that the entire feed is empty.
- Preparing or unavailable sources take precedence over empty/sparse wording. A wholly unavailable result is
  explained as unreadable, not empty. With actual rows, only the source explanation is announced beneath the
  unchanged list; the rows, item actions, Next control and explicit retry remain intact.
- While a complete empty result is refreshing, loading replaces empty wording. Existing rows remain visible
  during refresh. Caller `emptyActions` survive sparse and partial pages and appear only without rows.
- Auth uses the owner's localized sign-in link. Closed and denied results keep their gates without retry.
  Cursor failure keeps Start again; other retryable failures keep the original callback. An owner's
  `failureActions` slot can supply its existing gate. Private error codes and source payloads are never copy.

Decision: filtered empty recovery opens the existing filter controls. The filter surface and persistent summary
offer independent removal and clear-all through the same URL/history/reader retirement owner.
Home Search and sign-in destinations remain localized. No new Follow destination is invented: Following
can navigate through its existing Discover control. Source availability remains native authority.

`feedAvailability` makes one O(S) pass over the fixed supplied statuses; rendering remains O(N). No state
mount, transition, refresh explanation or recovery link introduces a read, source probe or automatic refill.
An explicit retry invokes the original bounded owner operation once. Home consumers retain their installed
request keys, cancellation, source/session retirement and unknown-write semantics.

Board326 can optionally import `EmptyState` and pass its own heading, explanation and controls. Its board
page-empty/end/pin meanings and existing continuation remain with that owner. Library, Search, Inbox and
moderator compositions remain independent.

`14-feed-empty-recovery` stories are visibly prepared presentation scenarios, not native acceptance. They
cover complete discovery/Following/filter/end, sparse continuation, partial rows and no rows, initial loading,
auth/closed/denied, cursor/deadline/request and unavailability at 390 and 1280, light/dark, long text and keyboard.
The focused tests cover all fixed source combinations with 0/10/20 rows, explicit callbacks, localized gates,
source explanation, retained row actions and focus during refresh. Existing Home lifetime tests retain
ownership of native request and session retirement.

Home's native `FeedItem` projection is `homeFeedItemPresentation(item, locale)`, typed from the generated Kernel
client. It retains the supplied title, canonical destination, cover/avatar, language, preview, source and occurrence
attributes, Continue progress, and separate resume link. Discovery Collections use the Commerce owner identity and
open `/collections/{id}`; reviews keep their Content thread identity and current admitted work/citation; replies keep
their exact post identity and may show a disclosed immediate parent; Spaces
keep the exact admitted identity and address, and link a supplied Realm carrier by its native id. Discovery Collection
curator, owner presentation, cover and preview come from the installed card; review ratings stay absent until a
public summary supplies them. The adapter performs no
reads, does not rank or apply public/private predicates, and omits missing descriptive fields. Following
Collections and Content thread/post summaries keep their existing native identities and actions.

Decision: On a Space card, missing Realm facts stay unavailable, explicit null says no Realm is attached, and a
supplied Realm identity remains linked when its title is null or empty; null and empty titles stay distinct.

Decision: a Collection card shows the installed curator (linked only through a same-application `/@handle`), its
owner presentation, its cover with the cover's own credit, and up to three preview members. Each member link carries
its occurrence in the return address. Empty, withheld and unavailable previews keep distinct copy. Following Collection
rows carry no card and keep only the unavailable curator line.

Home discussion and review cards also consume the selected thread's `conversationActivity` summary. A current
public cohort shows its admitted reply count and original last-contribution time; lower-bound counts retain a
visible `+` and an accessible lower-bound label. Withheld activity shows no count or time and keeps retry on the
exact conversation destination. The page adapter does not read replies or infer activity from loaded cards.
The Web activity parser reads the installed `conversationActivity` value as unknown and fails closed on missing or
malformed fields.

Decision: Home uses current native review target and question/vote revisions. Reply cards show only the exact
immediate parent and its disclosed author, language and spoiler fields. Absent, withheld or unavailable context does
not fall back to hidden bodies, citations or identities; spoiler reveal retires with page, target or account.

An embedded owner list can use the same body without claiming a native mixed-feed branch:

```tsx
<FeedResults<MyRealm>
  regionLabel={realmsHeading}
  itemHeadingLevel={2}
  listAs="ul"
  result={{ state: 'ready', items: page.realms, hasNext: page.next !== null, availability: { state: 'complete' } }}
  messages={messages}
  getItemKey={(realm) => realm.realmId}
  itemPresentation={(realm) => ({ title: realm.name, href: realmHref(realm.realmId) })}
  nextControl={
    page.next ? (
      <Link to="/realms" search={{ cursor: page.next }}>
        More Realms
      </Link>
    ) : undefined
  }
/>
```

Board and Realm public-discovery summaries absent from the installed native feed remain owner dependencies. Add a
native branch only after the source schema, disclosure, ordering, and generated-client receiving are delivered.

## Card actions

`FeedActionBar` from `action-bar.tsx` is the shared port for post, discussion, review and reply cards. The installed
Home renderer supplies it through `HomeFeedActions`. The general menu occupies the top-right corner beside the
card metadata. Reactions, replies, Share and action-specific controls follow the reading content. A Board moderator's panel
has its own trigger at the far end of that footer when pin-management advice permits it.
The original Continue link remains inside that slot. The action bar makes no mount reads, does not reorder rows,
and does not extend the native feed summary with assumed fields. Installed Realm/Space-scoped Home results use
the same adapter; unavailable Realm/Space and board carriers retain their owner state.

Pass the admitted localized `href`, `title`, `signedIn` and the supplied native reaction target, counts and viewer
slot. In the feed presentation, upvote and downvote flank the net score. The expressive picker uses the same
one-reaction slot and includes Like, Love, Laugh, Insightful and Sad. A complete count map may omit zero kinds.
A partial Board map supplies only its explicit operands. The score is a dash until both vote counts are known.
`reaction.reactionOrigin` and `origin` bind commands and browser feedback to the owner's current source visit.
Every compact reaction control exposes each exact admitted operand in its accessible name, including both vote inputs
and the signed score. When a compact count differs from its exact locale form, retain the compact label in the
accessible name and append the exact operand in parentheses. Do not pass a fabricated current predicate to retain an
old private snapshot.

`VoteControl` delegates to `ThreadReactions` and the shared `Reactions` queue. It does not implement another vote
engine. Fresh feed commands reconcile through the existing single-target point read; `settleWithRead: false` lets
an existing detail owner retain its existing refresh callback. Unknown writes retain only their immutable current
visit command and explicit retry. A refused change restores the last projection and announces the native failure.
No command runs on mount or on a session observation. Account/token replacement and away/back retire old callers.

`reply` accepts an existing reply-intent callback or an admitted link; missing reply destinations remain unavailable.
An optional safe native `replyCount` may be exact or a lower bound. Exact and compact operands retain locale formatting;
lower bounds append `+` to both visible and accessible counts. Zero remains visible as zero; absence, unsupported,
negative or unsafe values remain unavailable. The count does not replace or wrap the reply link.
`library` accepts the existing Library control or its owner destination. `overflow` accepts the installed author/report
menu so detail hosts keep edit, erasure and report ownership. Reporting is never a visible action button. Without a
delivered command/configuration the default menu labels report, mute and hide as unavailable. It never hides a row
or claims success locally. Signed-out participation returns to the admitted destination after sign-in. Share and Copy
use the public canonical address for visitors as well as members.

Decision: Work cards open their existing Subject Library slot (`?slot=collections`) for Add to Library; the slot keeps
its existing private reads, admission and mutation commands, and the feed introduces no private per-row hydration.
Share uses the native browser sheet when installed, then the clipboard when unsupported or refused. Cancellation
does not copy. Only a successful clipboard promise announces success. A blocked clipboard exposes the admitted URL
for manual copying and a Close action returning focus. Replacement action visits retire pending share/copy feedback,
menus and controls. The reading row and its primary link keep their DOM and focus while their destination stays current.

### Home Subject reactions

Home consumes only the mounted feed-local `subjectReactions` field and binds it to the exact semantic key and
destination ID. A covered empty map means zero. A signed-in viewer can create, switch or clear their vote when
the native advice permits it and their own slot is current, even before relay counts cover that Subject. The
selection waits for the point read. The score stays unknown until counts are covered. Anonymous participation
uses the sign-in link for the admitted destination. Failed writes retain explicit recovery. Missing read coverage
shows a dash, with current-page retry in the general menu if the owner supplies it.

### Producer and board handoff

Feed arrows, picker, Share and the general menu use 32 px desktop targets and at least 44 px targets on phones
and coarse pointers. Desktop Share retains its label. A successful copy replaces the Share icon with a check.
Long labels wrap within the footer.

Kernel source defines optional `reactionTarget`, `reactions` and `viewerReaction` on eligible Content thread/post
summaries and optional `reactionsAsOf` on the page. Home receiving is wired to those response fields and passes the
exact target, count map, viewer slot and page watermark into the shared reaction engine. It does not add a browser
DTO or infer a thread target from `summary.id`. A post target is admitted only when its supplied post ID matches the
native destination. An empty count map means known zero, absent counts mean unavailable. Anonymous viewer-slot
omission differs from authenticated `null`, and a null watermark does not prove a later write converged. Following
projection failure withholds its rows and preserves its input frontier for retry. The committed client declarations
still need regeneration; Kernel generation currently stops on retained Kernel type errors.

Home also renders the generated current review target and citation, including the cited question identity and
revision, recorded units, and vote revision. A concealed target never falls back to the discovery label. Reply cards
show only the immediate disclosed parent, its current author and excerpt, plus exact post and revision destinations.
Spoiler-marked parent excerpts require a reveal tied to the current page origin; source or account replacement retires
the reveal.

`useHomeReactionCurrentness` binds one displayed page to its result, request/cursor, stream, filters, Space, source
states and existing session-cache observation. Beginning a replacement read, changing any binding or observing
session replacement retires the old action origin immediately, including equal session success. This observer
makes no reads and does not install a missing reaction baseline.

Decision: each exact `FeedPage` object admits Home reaction controls once; session or route retirement requires a
distinct page object before controls can return.

Decision: Home renders the disclosed review target and cited question/vote revision plus at most the exact immediate
parent preview. A withheld or unavailable context has no body, link or identity; reactions bind only the native
target, current viewer slot and source watermark.

The existing reaction engine accepts an optional native `sourceWatermark` operand. Its point-read settlement then
requires a supplied projection watermark at least as recent as that baseline; an absent/null or older point-read
watermark retains explicit recovery rather than claiming convergence. Known receipts retry only the point read.
Home can supply this operand when its generated page field is published; other callers keep their existing contract.

`home-native-reactions` stories connect prepared pages without reaction fields to Home at 390 and 1280, light/dark,
with anonymous/current-viewer admission, replacement and revocation. Counts remain unavailable. Exact-count and
target-mismatch receiving remain dependent on generated publication. These stories do not prove native or rendered
delivery, including anonymous Content discovery.

Home receives the existing public verification configuration with its page result and reuses `PostActions` for
reporting. The row's canonical destination also feeds that owner's copy/recovery flow. Missing verification
configuration keeps reporting explicitly unavailable. The board caller forwards only `threadActivity`'s admitted
safe-integer reply count to the shared bar; a prepared fixture proves the receiving and exact accessible label, not
native delivery. The board owner keeps board-feed, pin and slow-mode files, keeps its localized reply destination,
and passes its installed report/author menu as `overflow`. `feedFeedbackEntries(locale, signedIn, href)` supplies
honest mute/hide entries for that menu. Keep pin/slow-mode entries with their current owners. No extra board read is
required.
Presentation is O(NR) for the native page cap (20) and fixed installed kind set. One explicit vote owns one write
and at most its bounded readback; sharing owns no kernel reads. The focused action-bar scenarios cover 1, 10 and 20
mounted rows, session/source retirement, receipt settlement/refusal, exact unknown retry, Home Continue, sign-in and
browser sharing recovery. Story responses are visibly prepared; inspect the signed-in/out, voted, refused, phone,
dark, long-string and keyboard variants at 390 and 1280 through the normal verifier.

## Post images

Following threads and current Discovery reviews show photos from their opening post. Following replies show their
own photos. The native feed supplies optional `summary.photos` in visible document order followed by other declared attachments. Each entry includes the
authorized derivative presentation and any alt text supplied by its document. A single photo opens the post, and several
photos use the shared post gallery. The website makes no per-card media metadata requests.

## Reading a mixed Home card

Decision: the title is Home's only stretched primary link. Supplied visual, context and native action links remain
independent and usable above that link. Human kind/source labels describe only disclosed context. Text-only
discussions use the full reading width. Subjects and Collections use the shared Cover with their supplied
presentation and orientation. Without artwork, the same frame displays the generated typographic cover.
Covers are 88 px wide on phones, 112 px at the small breakpoint and 128 px from the medium breakpoint.
Account avatars use their round 64 px frame on phones and 80 px from the small breakpoint.
Home and Board separate adjacent rows with horizontal rules.

`homeFeedItemPresentation` composes `card-presentation` and `card-attribution` into the existing ContentItem slots.
Kind, author and available time precede the 20 px title, which grows to 24 px at the small breakpoint.
Source appears where it adds context beyond the section heading. Related context and a 16 px preview follow
the title. All card variants share a full-width action footer starting at the left inset, 12 px below the
reading content and any cover, avatar or gallery. Controls wrap within that footer on narrow screens.
Rows use 16 px vertical padding on phones and 20 px from the small breakpoint. Work covers, account avatars and secondary links stay
independent of the primary title link. Continue retains its progress state and separate progress-session destination.

Decision: Home shows only available review citations and admitted parent data; withheld context stays generic,
removed parents keep only their admitted post anchor, and spoiler excerpts wait for explicit reveal.

Show available feed-occurrence and creation times separately in locale-formatted UTC. Omit a missing or invalid
timestamp. Creation, progress and page timestamps never substitute for the occurrence time.

The installed destination discriminant selects work/Subject, discussion, reply, review, Collection, account or Space
presentation. A Subject is labelled Work only when `creativeWork` is supplied. Replies open their exact post query
and fragment, reviews open their thread rather than their reviewed Subject, and Spaces open their own admitted
address with a separate link to a supplied carrier Realm. An unreadable destination stays unlinked. Source copy names
only Discover,
Following or Continue; it does not invent a followed person, endorsement, publication event or recommendation cause.

Only current supplied data is projected. Missing Content authors use Unknown account, not a claim of deletion;
provided identity labels are preserved, including labels describing deleted identities. A missing title retains the
owner's localized fallback. Missing artwork and avatars retain the shared Cover placeholder. No missing preview, author, count,
rating or Collection rule is hydrated or guessed. Cover credit follows the title with its licence and
HTTP(S) provider link; a non-web URL stays text. A suitability-withheld cover owns its reveal control and is not
wrapped in another interactive control or accompanied by hidden image credit. Long text wraps and previews retain
line breaks with a four-line visual bound. Title language remains the supplied label language.

Projection is O(N) in admitted rows plus supplied image variants: one main image and at most one author avatar per
row, no client, cache, effect, point read or scan. Replacing a row with withheld/missing data immediately removes its
old identity, preview, image and destination. Reader/session/source retirement stays with the existing Home owner.

### Native handoffs

Decision: signed-in Home Thread/Post reactions require native per-row action advice; targets, counts and viewer selection do not grant permission, and Home does not read permissions per card. The installed `reactionAdvice` on thread, post and review rows supplies that advice with the page; the receiver's type fails if a republication drops it.

- Content supplies author and excerpt on its installed thread/post summary. The current FeedAuthor has no deletion
  discriminator: web cannot distinguish deleted from unknown when no identity is delivered.
- Semantic summaries supply kind, selected label and cover, but no work credits, publication time, excerpt, ratings
  or endorsement counts. Those remain unavailable until supplied by the native feed contract.
- Search's current Review summary supplies author name/handle, excerpt and optional reviewed Subject. It supplies no
  avatar or rating; Home does not infer either fact or fetch the Subject separately.

Home consumes [Content's mixed Home contract](../../../../../services/kernel/src/content/README.md#mixed-home-summaries)
through the existing Home port. Web adds no second renderer or private Library merge.

The [Home work Library receiver](home-work-library/README.md) defines the single-page boundary, exact association,
reader retirement and remaining native composition and command integration. Do not mount per-card Subject reads.

- Home receives public Collection, Review and Space cards through the generated Feed response. Search owns its
  public summaries and eligibility; Community owns the current Space/Realm tuple. Feed does not infer readiness from
  missing fields or empty pages.
- For Content review and reply cards, the current native `reviewContext` and `parentContext` control their related
  display. Missing, absent, withheld or unavailable review context never falls back to discovery metadata, and a reply
  shows only its exact immediate parent with the supplied identity, language, spoiler state and native links.

`10-feed-card-reading` stories use visibly prepared native-shaped examples, not native source evidence.
They exercise the same shared FeedResults projection at 390 and 1280, in light/dark, long text and keyboard states.
The focused reading tests pin all installed branches, occurrence/creation meaning, independent destinations, missing
metadata and 1/10/20-row read cost; existing Home lifetime tests retain ownership of request and session retirement.

## Home selection context

Home and Following keep one selection owner for type, one exact-address Space and one rating question. The
`HomeFeedControls` surface consumes typed `HomeFeedFilterSummary` slots with localized labels, supplied metadata,
state and removal callbacks. It never inspects React labels, copies query state, fetches on open/close, or applies
an intermediate draft. Closing simply returns to the results. Search retains its independent interface.

Decision: use one mounted selector tree in a compact anchored desktop dialog and a bottom sheet below 640px;
selection is immediate and clear-all retains the stream, removes the cursor and issues at most one feed read.
The sheet contains a heading, localized close action and a persistent selected-context footer. Page actions use the default [shared control size](../../../../../packages/ui/README.md#control-sizes). Repeated row actions and removable selection chips may use the compact sizes. Long labels wrap. Opening focuses the first selector; Tab/Shift+Tab stay inside the surface, Escape/outside dismissal
returns focus to the opener, and phone modality makes sibling content inert and locks body scrolling. Individual
chip removal moves focus to the next surviving chip or its surface control. No second Apply step exists.

The narrow Home adapter synchronously retires every selection before bulk clear and suppresses only intermediate
store callbacks, then replaces the feed once through the existing window. In-flight metadata cannot restore a
cleared selection. Back/Forward still restores the exact native history descriptor and revalidates Space/question
metadata; account replacement retains the route's current-viewer remount boundary. FeedResults, card projection,
row actions and explicit next-page focus keep their existing ports. Local presentation does not add subscriptions.

Type choices use only the supplied bounded page; question choices use only the current question page plus the
retained selection. Page actions are explicit, replace the old page and do not enumerate other pages. The selected
Space remains one exact lookup plus its installed point validation. Projection is O(K+Q), plus one Space, and no
panel action creates discovery or Following sources. Missing native labels, Space directories, default questions
or additional choice methods remain unavailable producer features; Content/Community must supply those before
Home can offer them. Space context uses its supplied title/address only. Question context retains its actual
label, revision, grain, scale and review meaning. Failed restored metadata has an independently removable summary
and the existing retry, never an invented readable choice or a successful unfiltered feed.

`16-home-filter-context` uses visibly prepared responses for phone 390, desktop 1280, light/dark, long strings,
keyboard interaction, retained unavailable selections, delayed choices and account replacement. Its focused tests
pin clear/removal/history/pagination retirement and 1/10/100 supplied-choice growth without automatic reads.
