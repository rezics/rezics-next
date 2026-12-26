# Feed results

The [mixed Home consumer](home.md) owns default-path acceptance, conjunctive selections, exact Space lookup,
question receiving, continuous reading costs and the Home composition; this guide owns its shared result and card family.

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
`section` and `FeedRows` with `ContentItem` rows. `FeedRows` supplies an `ol` or `ul`, row dividers and the
explicit list role that preserves semantics when markers are hidden. Board and Subject reuse that list with
their native pinned and ordinary windows, review citation and author presentation, and signed navigation.
Board and Realm Home share `CommunityFeedLayout` for the discussion column and About rail. Discussion
actions use `ContentItem` below the preview at phone and desktop widths. The caller keeps its page heading
and selects `emptyHeadingLevel` (default 2) for the explained recovery frame.

The caller projects its existing owner result to `FeedResultsResult<T>`:

- `ready` carries the owner's readonly ordered `items`, `hasNext`, and explicit `availability`. Availability can
  include named `sources` using `ready`, `preparing`, `unavailable`, or `not_requested`. Owners without source lanes
  still state `complete`, `partial`, or `unavailable` explicitly.
- `loading` and each existing failure state keep their discriminator and optional owner code. Localized loading,
  failure, partial, empty, sparse, retry, and restart text comes from `messages`.
- `getItemKey` uses the owner's occurrence or entity identity. `itemPresentation` returns the existing
  `ContentItemProps` except `headingLevel`, which belongs to this region. Rows stay in the supplied order; the
  renderer does not fetch, merge, sort, filter, deduplicate, accumulate, or interpret them.

A continuous stream can pass `rows` with the same `ContentItem` elements grouped under their original
response providers. [Home](home.md#feed-browsing) owns that grouping and its lifetime.

The owner keeps `busy`, retry/restart callbacks, and the actual continuation control. `nextControl` is an existing button,
Router `Link`, or anchor, so its original cursor, scope, sort, disabled state, and browser navigation behaviour stay
with the owner. `emptyActions` is rendered only for a ready page with no returned items. A selector may set
`suppressResultMessage` only when it explains the current blocked result; ready rows, partial availability, and
unrelated failures remain visible.

## Empty feed and recovery

`FeedEmptyState` composes the optional shared `@rezics/ui/empty-state` frame with a decorative state icon,
a short heading and separate recovery controls. A partial page can add the affected sources below the heading.
When the page already has rows, only those statuses appear, with the partial heading as a fallback.
The explanation alone is live, so controls are not repeatedly announced. Ordinary empty, sparse, partial,
loading, auth and closed states use status; a failed request, denied access, expired cursor, timeout or fully
unavailable result uses alert. No frame moves focus. Home owns explicit continuation focus. Automatic loading and background refresh leave focus in place.

- A complete terminal empty result explains discovery, Following, an admitted filter, or the end of a continued
  window. Only the last case offers Start again. A sparse page offers its continuation control
  and never claims that the entire feed is empty.
- Preparing or unavailable sources take precedence over empty/sparse wording. A wholly unavailable result is
  explained as unreadable, not empty. With actual rows, only the source explanation is announced beneath the
  unchanged list; the rows, item actions, continuation control and explicit retry remain intact.
- While a complete empty result is refreshing, loading replaces empty wording. Existing rows remain visible
  during refresh. Caller `emptyActions` survive sparse and partial pages and appear only without rows.
- Auth uses the owner's localized sign-in link. Closed and denied results keep their gates without retry.
  Cursor failure keeps Start again; other retryable failures keep the original callback. An owner's
  `failureActions` slot can supply its existing gate. Private error codes and source payloads are never copy.

Filtered empty recovery opens the existing controls. Selected filters appear inside the open panel or
below the closed toolbar. Both placements share the same removal, clear-all and focus behavior.
Home Search and sign-in destinations remain localized. No new Follow destination is invented: Following
can navigate through its existing Discover control. Source availability remains native authority.

`feedAvailability` makes one O(S) pass over the fixed supplied statuses; rendering remains O(N). No state
mount, transition, refresh explanation or recovery link introduces a read, source probe or automatic refill.
An explicit retry invokes the original bounded owner operation once. Home consumers retain their installed
request keys, cancellation, source/session retirement and unknown-write semantics.

Board supplies its page-empty, end and pin states and continuation under the labelled Board region.

`14-feed-empty-recovery` stories are visibly prepared presentation scenarios, not native acceptance. They
cover complete discovery/Following/filter/end, sparse continuation, partial rows and no rows, initial loading,
auth/closed/denied, cursor/deadline/request and unavailability at 390 and 1280, light/dark, long text and keyboard.
Tests cover source precedence, explicit callbacks, localized gates,
retained row actions and focus during refresh. Existing Home lifetime tests retain
ownership of native request and session retirement.

Home projects each native `FeedItem` into the existing card slots without additional reads. [Page sorting](home.md#card-and-filter-composition) precedes rendering.
The supplied occurrence, language and owner identity determine the title and destination. Replies open the
exact post, reviews open the thread and Realm addresses open the admitted Realm. A review may also identify its
work and cite a rating. The [information placement rule](../../../../../docs/development/feature-design.md#information-placement)
applies to every kind.

Discovery Collections use the installed card for the curator, presentation, cover and up to three preview
members. Member links carry their occurrence in the return address. Only a local `/@handle` links a curator.
Following Collections use their supplied curator and cover. Both omit missing details and empty descriptions.
Realm cards show the address and a useful summary when available. The primary link opens the Realm or
Collection once. An independent follow control appears when there is an action, a current follow or recovery. The result of a membership action belongs to the membership control.

Home discussion and review cards also consume the selected thread's `conversationActivity` summary. A current
public cohort shows its admitted reply count. On a thread card the count appears
in the reply action. On a reply card the count describes the whole conversation and stays in the activity metadata.
Lower-bound counts retain a visible `+` and the exact accessible operand. Withheld activity leaves conversation
navigation intact and omits the count. The page adapter performs no additional reply reads.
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

`FeedActionBar` is the shared Reaction Bar for Home, Realm and Space, Board, Subject conversations, and thread
detail. Its Storybook entry is `Feeds/Items/Reaction Bar` with the existing `patterns-feed-action-bar` IDs. The
feed supplies it in `ContentItem.actions`. Direct contribution votes reuse the same `ThreadReactions` controls.

Replies in a thread use a flat, compact row with a labelled Reply action below the text.
Feed cards use 32 px pills, 16 px icons and 12 px gaps. Detail groups actions with 4 px gaps. Upvote, score, and downvote share one pill. The comments
pill shows a bubble and the available numeric count. Save uses the bookmark icon. The book icon opens Library controls for a work.
Vote, comments and Save extend their hit areas for coarse pointers. Library, watch, moderation and the composer
retain their own controls and destinations.

Let the engagement bar fill its row. Only detail needs inline size containment to adapt its labels.
Forcing a content-sized bar under containment collapses it to zero and strands each action on a separate line.
Subject cards use the same public replies link for placed and mixed threads. Mixed cards have no reaction
watermark, so their available public count does not enable voting. Copy Link shares the canonical thread
without the reader’s Subject filters or return window.

Pass the admitted localized `href`, title and sign-in state. Reaction data supplies the native target, count map,
viewer selection and permitted operations. The score is upvote minus downvote when both operands are known.
A complete sparse count map treats omitted kinds as zero. A partial map requires both vote operands explicitly.
An unknown score displays a dash and exposes a localized unavailable label. Exact operands and the signed score
remain available to screen readers. A compact accessible label also includes its exact locale-formatted value.

Home and thread controls use [Content's enabled choices](../../../../../services/kernel/src/content/README.md#reactions)
from `@rezics/client`. Home requires current advice for the exact target and a known viewer slot for a signed-in
reader. A duplicate or unsupported kind makes the whole offer unavailable, even when the client recognizes
another choice. An empty list means denial. The shared control displays the choices and restricts changes to
the advised subset. Only upvote and downvote use arrows. Other choices would keep the picker even at zero.

Subject and Zone headers still show historical Subject reaction counts and the reader's own selection.
Home offers vote controls for an admitted target with a native reaction projection. Open the book to read.
Library's Liked inventory and Rating retain their own read and write contracts.

`VoteControl` delegates to `ThreadReactions` and the shared queue. Fresh feed votes reconcile by one bounded point
read. The next queued vote starts from that readback and the controls keep their focus. Discussion detail uses
`settleWithRead: false` and the existing queue without invalidating the page on vote acknowledgement. Unknown writes retain
their immutable current-visit command and an explicit retry. A refused change restores the last projection and
announces the native failure. Commands run only on user activation. A replaced source, account or token retires
its pending vote and share feedback.

`reply: { href, public: true }` opens the admitted conversation without sign-in, using the Replies heading
fragment for a whole thread and the exact post destination for a feed reply. The count is a locale-formatted
exact value or lower bound with a trailing `+`. A known zero displays `0`. An unknown count leaves the bubble
by itself. Visible labels contain no Reply or Replies text. On detail the count above replies owns the jump. The opening post
keeps its own Reply button. Exact replies can pass the existing composer callback.

`publicShareHref` admits the canonical link to guests. `shareUnavailable` withholds Share and its built-in
copy action when the source has no shareable destination. The active Share control uses the browser sheet,
then the clipboard when unsupported or refused. Cancellation leaves the clipboard untouched. Only a
successful copy announces success. A blocked clipboard offers the admitted URL for manual copying and a
Close action that returns focus. Wrap the whole address so the post locator stays visible on phones.
Escape from the field returns to the initiating action. A delayed denial must leave focus where the reader moved it.

`library` takes the installed Library control or owner destination. Work cards link to their exact Subject
Library slot (`?slot=collections`). `overflow` mounts the [shared resource menu](../../../../../docs/development/feature-design.md#shared-interface-components)
for the row's disclosed destination. Use the same menu for anonymous and signed-in readers. The row supplies
the current visit, the admitted share destination and its applicable actions. Copy and Report follow the current
published feed window. Watch, Favorite, votes and follows also require their own current reader advice.

Pass the visible row title to `ResourceMoreActions` as `contentTitle`, including during reader admission.
A reply can share its discussion’s title. Include its displayed kind, author and date to distinguish it
without disclosing the reply or its parent. Keep the shared link and Watch target independent. Copy feedback
belongs with that card and should leave the More button in place.

Place More at the top trailing edge of each feed card, including books. Put Share beside Copy link there
when sharing is admitted. Keep Watch and Report in the menu when available. Place Save in the bottom bar.
For a thread or reply, Save toggles a private bookmark on that exact target. More offers Add to collection
as a separate action. Guests sign in and return to the selected discussion or post. Retire the picker when
the card or reader changes. For works, More includes Save, and the book icon opens the Subject Library slot.
Show only implemented actions in More. Signing in cannot enable Hide or Mute author, so neither belongs in
the anonymous or signed-in menu. Conversation notification preferences are independent of account moderation.
A review shows the question and cited units. The current question scale may differ from the historical one.
Choose Post details from More to inspect the recorded units and revision IDs in a dialog.

### Producer and board handoff

Kernel source defines optional `reactionTarget`, `reactions` and `viewerReaction` on eligible Content thread/post
summaries and optional `reactionsAsOf` on the page. Home receiving is wired to those response fields and passes the
exact target, count map, viewer slot and page watermark into the shared reaction engine. It does not add a browser
DTO or infer a thread target from `summary.id`. A post target is admitted only when its supplied post ID matches the
native destination. An empty count map means known zero, absent counts mean unavailable. Disclosed counts remain
readable when a signed-in viewer's selection is unavailable. The controls stay read-only until Home has the current
viewer selection and matching action advice. Anonymous viewer-slot omission differs from authenticated `null`, and a
null watermark does not prove a later write converged. Following projection failure withholds its rows and preserves
its input frontier for retry.

Home also renders the generated current review target and citation, including the cited question identity and
revision, recorded units, and vote revision. A concealed target never falls back to the discovery label. Reply cards
show only the immediate disclosed parent, its current author and excerpt, plus exact post and revision destinations.
Spoiler-marked parent excerpts require a reveal tied to the current page origin; source or account replacement retires
the reveal.

Ordinary Home and Following excerpts omit spoiler text and concealed image descriptions. The gallery also
skips concealed images, including attachments referenced only inside a hidden branch. The immediate parent
has its own bounded excerpt and disclosure flag from the same admitted revision. Inspect the whole document
for marks even when the excerpt ends earlier.

Subject discussion and question cards keep the ordinary summary separate from the optional preview shown
after **Show spoilers**. The latter uses the admitted opening post and links to that exact revision when
available. Hiding a preview removes its text and gallery. Changing readers, sources or revisions closes
the previous preview. Opening a post still starts a new visit with its own inline disclosure controls.

`useHomeReactionCurrentness` binds each mounted response to its result, request/cursor, stream, filters, Space, source
states and existing session-cache observation. Beginning a replacement read, changing any binding or observing
session replacement retires the old action origin immediately, including equal session success. This observer
makes no reads and does not install a missing reaction baseline.

Decision: each exact `FeedPage` object admits Home reaction controls once; session or route retirement requires a
distinct page object before controls can return.

Public Home waits for the first browser session before showing guest sign-in links. An in-flight first
session check grants no actions. A later session replacement still retires the page. If the page remains
visible, its owner offers a single retry for fresh advice and keeps individual permission refusals local.

Decision: Home renders the disclosed review target and cited question/vote revision plus at most the exact immediate
parent preview. A withheld or unavailable context has no body, link or identity; reactions bind only the native
target, current viewer slot and source watermark.

The existing reaction engine accepts an optional native `sourceWatermark` operand. Its point-read settlement then
requires a supplied projection watermark at least as recent as that baseline; an absent/null or older point-read
watermark retains explicit recovery rather than claiming convergence. Known receipts retry only the point read.
Home supplies the admitted watermark from the generated feed response when present.

`home-native-reactions` opens Home with one Discovery review and its supplied vote state. The three visits show
the same review without counts, with a signed-in vote that can change, and with sign-in links for a guest.

On Home, public profiles and search results, identify the reviewed work by its supplied medium and title.
Use released labels first and the exact known medium when the directory is incomplete. Format standard votes
out of ten, including zero. Preserve a cited custom scale. A reply carries the original review's score and
keeps the question in its details. Keep stored units and revision identifiers available through details
or an exact link. A missing target never supplies a cover or label.

Home receives the existing public verification configuration with its page result and reuses `PostActions` for
reporting. The row's canonical destination also feeds that owner's copy and recovery flow. Realm recent cards pass
their native thread identity, comment count and admitted destinations. Realm receives vote counts, viewer selection
and action advice for the same bounded recent rows in the parent read. No row fetches on mount.
Presentation is O(NR) for the native page cap (20) and fixed installed kind set. One explicit vote owns one write
and at most its bounded readback; sharing owns no kernel reads. The focused action-bar scenarios cover 1, 10 and 20
mounted rows, session/source retirement, receipt settlement/refusal, exact unknown retry, Home Continue, sign-in and
browser sharing recovery. Story responses are visibly prepared; inspect the signed-in/out, voted, refused, phone,
dark, long-string and keyboard variants at 390 and 1280 through the normal verifier.

## Content previews

Home and Realm discussion cards use the supplied opening excerpt. `TextContentPreview` shows short excerpts
directly and keeps keyboard focus on the disclosure while opening or closing longer text. Expanding issues no read.
The title opens the full conversation.

### Route and owner handoff

| Priority | Mounted caller                                                                                                     | Installed behavior and owner action                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Home `routes/index.tsx` via `HomeFeed`; Realm Home via `RealmDiscussionFeed`                              | Both use the shared list, preview and Reaction Bar. Their comments links preserve the admitted navigation and show only the native numeric count beside the bubble.                                                                                                                                              |
| 2        | Thread `routes/threads/$id_.$slug.tsx` via `PostReadingFrame`                                                      | The opening uses shared vote controls and a targeted reply callback. The reply count owns the jump. Its full document, exact revisions and rating provenance belong to the detail view.                                                                                                             |
| 3        | Book overview and Reviews tab via `subject-review-row.tsx` and `subject-community-interactions.tsx`                | Book (#05) has installed the engagement layout with native citations and a public reply link. In `SubjectReviewBody`, `ContentPreviewDisclosure` can take the permitted teaser and admitted rich body or truncation link within the existing spoiler gate. Keep the units and scale tied to the native citation. |
| 3        | Book Discussion tab via `subject-community-card-view.tsx` and `subject-community-interactions.tsx`                 | The Reaction Bar owns counts, selection and allowed operations. The card supplies the admitted comments destination, watch advice, and retry destination.                                                                                                                                     |
| 4        | Public contributions via `accounts/public-profile/contributions/row.tsx`; review results via `search/discovery.ts` | Accounts owns public contribution summaries and their contextual actions. Search owns result navigation. Both can adopt the shared text preview when their rows supply an admitted expandable excerpt.                                                                                                           |

## Post images

Following threads and Discovery reviews can show photos from their current admitted opening revision. Following
replies can show their own photos. The native feed supplies optional `summary.photos` in document order, followed by
other declared attachments, with authorized derivative presentation and document alt text. A single photo opens the
post. Show two photos side by side, three with a full-height first photo and two stacked on the right,
and four in a two-by-two grid. Additional photos are counted on the last tile. Each tile opens the post. Rendering the gallery adds no per-card media lookup.

## Reading a mixed Home card

The title and decorative cover or avatar share one stretched link and one keyboard stop.
Reveal controls and secondary destinations stay above the link. Human kind/source labels describe only disclosed context. Text-only
discussions have no blank visual column, and missing images never create fabricated content; the shared cover/avatar
placeholder retains its explicit absence meaning. Home adds no resting border, divider or card background.
Compact Subject and Collection covers use a narrow visual column. Account avatars use 64 px on phone and
80 px on desktop. Work recommendations can use the full text width for a landscape cover.

`homeFeedItemPresentation` composes `card-presentation` and `card-attribution` into the existing ContentItem slots.
Put author and creation date above the post title. In mixed Home, show the supplied source beside the kind,
with Continue for a progress row. Guest discovery and Following already name their single source.
Use separate links for the Collection, its disclosed preview entries and any public curator destination.
A work groups its progress and
current reader’s score beside its title. The action row holds commands and counts that describe those commands.
The labelled bookmark carries saved state and opens the Library destination. No card adds a personal lookup or writer.
Keep the author, reviewed Subject and verified identity independently operable.
Long labels wrap.

Decision: Home shows only available review citations and admitted parent data; withheld context stays generic,
removed parents keep only their admitted post anchor, and spoiler excerpts wait for explicit reveal.

Show only a valid creation date on conversations. Omit missing dates, feed occurrence and last activity.
A [work recommendation](../../../../../services/kernel/src/content/feed-delivery.md#work-recommendations) uses the supplied author links,
work title and selected About Post. Keep the opening paragraph and expanded article in the same text slot,
with one disclosure before a landscape cover. The native article reader opens only on expansion and renders
the selected body once. Keep its discussion byline and revision tools on their own destinations. When the
official body is absent, use the localized Summary once. Continue shows progress in its compact row.

A supplied cover at least 5:4 wide goes below the text. Portraits and square covers sit beside the heading,
leaving the full width for the body. A recommendation shows up to four title lines and keeps the complete
title as its link name. Bound extreme art to frames between 1:2 and 3:1. Omit the visual
column on a recommendation with no usable cover. The page banner stays independent of this choice.

A Subject is labelled Work only when `creativeWork` is supplied. An unreadable destination stays unlinked.
Keep the supplied title language and localized fallback. A missing author implies no deletion. Preserve
explicit identity labels, including deleted identities. Never fetch additional details to fill a row.

Other missing covers use the shared placeholder. A suitability-withheld image owns its reveal control.
Keep [image credits](../../../../../docs/development/feature-design.md#image-credits) on the destination and
in the image viewer. A card adds no credit text, badges or source links. Previews preserve line breaks and wrap long text.

Projection is O(N) in admitted rows plus supplied image variants: one cover or up to four post
photos and at most one author avatar per row. A single photo fits within a bounded frame. Pairs sit side by
side, three photos use a tall leading tile, and four fill a two-by-two grid. The last tile shows the number
of remaining photos. Each photo links to the supplied post destination. No per-row lookup is needed. Replacing a row with withheld/missing data immediately removes its
old identity, preview, image and destination. Reader/session/source retirement stays with the existing Home owner.

### Native handoffs

Decision: signed-in Home Thread/Post reactions require native per-row action advice; targets, counts and viewer selection do not grant permission, and Home does not read permissions per card. The installed `reactionAdvice` on thread, post and review rows supplies that advice with the page; the receiver's type fails if a republication drops it.

- Content supplies author and excerpt on its installed thread/post summary. The current FeedAuthor has no deletion
  discriminator: web cannot distinguish deleted from unknown when no identity is delivered.
- Semantic summaries supply kind, selected label, localized description and cover. The feed adds the admitted
  recommendation fields and subject reaction counts when available.
  Current reader scores come from the personal page projection. A pending page change disables commands and
  retires personal data. Explain a failed read only once the replacement has settled.
- Search's current Review summary supplies author name/handle, excerpt and optional reviewed Subject. It supplies no
  avatar or rating; Home does not infer either fact or fetch the Subject separately.

Home consumes [Content's mixed Home contract](../../../../../services/kernel/src/content/README.md#mixed-home-summaries)
through the existing Home port. Web adds no second renderer or private Library merge.

The [Home work Library receiver](home-work-library/README.md) defines the single-page boundary, exact association,
reader retirement and remaining native composition and command integration. Do not mount per-card Subject reads.

- Home receives public Collection, Review and Realm cards through the generated Feed response. Search owns its
  public summaries and eligibility. Community owns Realm identity and addresses. Feed does not infer readiness from
  missing fields or empty pages.
- For Content review and reply cards, the current native `reviewContext` and `parentContext` control their related
  display. Missing, absent, withheld or unavailable review context never falls back to discovery metadata, and a reply
  shows only its exact immediate parent with the supplied identity, language, spoiler state and native links.

The Content Cards stories reuse the routed Home examples and add an account and an exact reply.
The reader can compare guest and member cards, switch streams, navigate by keyboard and inspect longer text.
The focused reading tests cover creation date selection, destinations, missing metadata and bounded read cost.
Home lifetime tests own request and session retirement.

## Home selection context

Home and Following keep one selection owner for type, one exact-address Space and one rating question. The
`HomeFeedControls` surface consumes typed `HomeFeedFilterSummary` slots with localized labels, supplied metadata,
state and removal callbacks. It never inspects React labels, copies query state, fetches on open/close, or applies
an intermediate draft. Closing simply returns to the results. Search retains its independent interface.

Decision: use one mounted selector tree in a compact anchored desktop dialog and a bottom sheet below 640px;
selection is immediate and clear-all retains the stream, removes the cursor and issues at most one feed read.
The sheet has a heading and a localized close action. Its footer holds any selected filters. Visible controls use
official Mira sizes: default (`h-7`, 28px) for normal actions, inputs and selects, `sm` (`h-6`, 24px) or `xs`
(`h-5`, 20px) for compact actions, and matching icon sizes (`icon` size-7, `icon-sm` size-6, `icon-xs` size-5).
Phone and coarse pointers do not enlarge those controls. Long
labels wrap. Opening focuses the first selector; Tab/Shift+Tab stay inside the surface, Escape/outside dismissal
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
