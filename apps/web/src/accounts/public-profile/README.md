# Public profile page binding

## Reading a profile

A contribution can be publicly readable without a current observation of that reader’s controls.
Point to the contribution for current options when no valid action proof is supplied. A failed read
still has a retry. Opening the discussion makes its own reply and reaction decision. Neither a
matching author nor a linked Realm establishes permission.

An admitted preparation checks the exact page while visible and online, with Stop and Resume, the native
Retry-After and up to eight checks. The overview and named composition must still resolve to the same account.
A refusal of either ends the check. Displayed contribution and collection lists share one checking control,
placed at the first waiting list. The latest deadline applies to that single read, even when multiple sections
need it. Reader preferences have separate private admission.

For a temporary overview failure, identify the requested canonical handle beside Retry. Withhold
the name and private controls until the page and current reader supply them. If Retry had focus,
return it to the recovered profile heading at the same address unless the reader moved elsewhere.
The handle distinguishes the author from a namesake, including when the heading receives focus.

At `/@handle`, show verified representation, automation and the operator with the identity before Follow.
Keep the biography and public links above published previews. Show the contribution title first, then the
kind, author link and date together. Place missing review context after the excerpt. Keep Overview,
Posts and Discussion together only when a second activity destination is available. The strip uses page
links with a current page. A complete preview can still lead to contribution search when the overview
defines that view, the account publishes posts and the reader has search access. Search adds no total.

Keep Reviews, Collections, Realms and other offered reading destinations in a wrapping list after the
public content. Use one column on phones. Omit the list when its only destination is the current page.
Preserve each view's own exact or lower-bound count. Realms requires explicit publication and
Collections navigation requires the current operation grant. Use the
[resolved account views](../../../../../packages/composition/profiles.md#presentation-profile) for Details.
A direct visit to a missing view returns to the same profile with a localized notice. A named
page outside the strip keeps its profile return link and shows the other destinations together. The
full native overview and publication decisions still govern direct visits. Switching views starts a new
list. Back to an existing contribution retains its exact address, selection and focus recovery.

Follow opens the shared account dialog for signed-out readers and returns to the same localized profile
address, including query and fragment. Private management actions occupy their own row under the identity.
Edit profile opens the reader’s own Profile setting or the exact managed account editor when the current
viewer can read and update that profile. Accounts remains available for switching targets.
Only the overview mounts [staff navigation](../staff-navigation/README.md), separately from both public
links and the reader's preferences. Keep the current reader and target checks on each private control.
Withdrawal removes the affected links and counts together. Navigation uses the already resolved overview,
with no additional account, row or Realm reads.

## Moving through public lists

A preview links to the full view when available. On the named route, use
[numbered links](../../../../../docs/design/lists.md#moving-through-a-list) for retained pages and
the supplied continuation. Mark the current number as selected. The ellipsis opens a field for a
reachable page number. If the visit no longer holds the intervening addresses, offer the first page
separately. A direct cursor gives no page number. Keep the available links unnumbered until restart.

[Contributions](contributions/README.md#public-contribution-window-navigation),
[Collections](collection-windows/README.md) and Realms keep separate histories. Changing views or
losing access retires the affected history. A standalone composition may already contain a continued
read without its address. In that case show only the supplied continuation as a native link. Keep
the publication and operation checks even on an empty page. On named public lists and the author’s books, replace up to three
empty addresses with the supplied continuation. Retain the visible page number. The server still checks each
public address and never exposes a hidden Realm. A missing, cyclic or malformed continuation stops the turn.
After a keyboard page change,
transfer focus on success unless the reader has moved on.

## Share a reading list and a piece of work

[Order links in Profile](../../settings/profile.md#order-public-links), save and preview as signed out.
Copy the localized overview address from the resolved account. Leave any search, return and fragment
behind. A visitor sees the curator’s labels in order, the external host or the current collection or
thread title, and a distinguishing address for otherwise identical choices. Follow the ordinary link
and return with Back. See the [comparison with public link pages and pins](../../../../../docs/research/product-visits/showcase.md).

A saved pair is [public account data](../../../../../services/kernel/src/access/identity-contract.md).
Only render the native destination after an anonymous read of that exact public collection or published
thread with its available opening. Collection access also requires the current operation. Activity
switches govern the lists independently. Withhold withdrawn rows, retry an interrupted check and
keep the other choices usable. Each destination makes its own access decision. A published URL
cannot establish a credit or grant access. External hosts receive no preview request.

A [guide link](../../settings/profile.md#recommend-a-guide-page-or-section) opens
the chosen primary route and exact section, when specified. The path distinguishes
headings that repeat across pages. Each visit checks current public navigation
and the guest reader’s section index. A missing section hides that recommendation
even if the parent page still opens. The address follows the current text at that
path and node ID. Reusing both can change what a reader sees.

A [single public note](../../settings/profile.md#feature-one-public-note) opens
the cited publication in its original locale. The profile shows the checked
title and identifies the version as fixed. Identical labels and titles can
be distinguished by publication code. Check the exact selection again on
return. Withhold a missing or changed publication and let a guest retry an
interrupted check. Only the title and outcome reach the profile from the
anonymous check. The account’s choice makes no claim about authorship.

A [reviewed public notebook](../../settings/profile.md#recommend-a-public-notebook)
lists the curator's label and the count in its address. It makes no claim about
present access to any note. The profile loads no notebook bodies or titles.
[Open the notebook](../../../../../docs/capabilities/knowledge/public-notebooks.md#read-and-cite-one-note)
to check the exact publications and retain gaps for withdrawn ones. With a
canonical handle and unique label, the visitor opens the
[current recommendation](../../../../../docs/capabilities/knowledge/public-notebooks.md#share-a-notebook-that-can-change).
A fresh anonymous account read has four seconds to find one active matching
handle and one matching label among up to five links. A
[forwarded handle](../../../../../docs/capabilities/accounts/identity.md#handles) uses the
current spelling only while the account lookup confirms the move. A different
kind of link or an ambiguous match cannot resolve a notebook.

**Cost.** The first recommendation outside an overview window previously had only its label.
One batch checks at most five destinations, including one
shared guest exposure read when collections are present. Each collection or thread
has a four-second deadline. Individual notes share one four-second deadline and are read sequentially.
Guide links share one anonymous page read per distinct localized route in the batch,
each with a four-second deadline. No sibling scan or continuation. Only titles,
public path context and outcomes return to the view. Reordering and label edits reuse that reading.
A new visit or deliberate retry reads again. No account history, collection members or thread
replies are enumerated.

## Follow a book credit to a profile

Open the author in a book byline. A [catalogue Person](../../features/pages/showcase-people/README.md#reading-priority)
keeps Works. If that visit resolves to an account, offer **Book credits** on its routed overview
when the current verified Person, planned Subject and account agree. Only a populated directory names
the Person as an author. Keep the handle, showcase
and [public reading choices](#reading-a-profile) distinct. Only a validated literary origin
provides a return to the book. See the [profile comparison](../../../../../docs/research/product-visits/profilevisit.md).

The [directory](book-directory.tsx) selects the Person with `booksBy` and the optional
`bookCursor` on the localized account overview. Recheck the binding on every page. A stale or
mismatched Person returns to the current overview with a notice. Use Back to restore the same
statement and book on the same page, or continue from the updated list if it disappeared.
A public catalogue credit neither proves account authorship nor guarantees a published edition.

**Cost.** The twelfth credit can already fall outside the mixed preview. The profile entry
adds no request. Opening or continuing the [book directory](book-credits-read.ts) reads an
anonymous inverse `schema:author` window filtered to `schema:Book`, at most 20 rows,
after the ordinary account read. No per-book hydration. When a window has no visible
books, the route checks up to three more admitted pages under the same author.
Previous and Back keep the selected page even if its last visible book has gone. Offer retry after an interrupted read and restart after expiry.
A live book page makes its own access decision.

## Find an author's work

Start on the [routed overview](../../routes/@{$handle}.tsx). Look for the handle in the shared
[search field](activity-search/field.tsx). Choose opening posts, comments or discussions before
submitting a term. Search covers the author's [published contributions](contributions/README.md#search-the-profiles-activity)
beyond the preview. A reply opens at its own position. A catalogue credit and a profile link supply
no evidence that this account wrote a post. Reviews keep their own publication choice.

Offer only destinations on this profile's activity strip when profile search is admitted. Require
explicit publication flags from the current profile for each list. The defaults for a newly created
account belong to [Accounts](../../../../../services/kernel/src/access/identity-contract.md#public-profile-by-handle).
An incomplete response cannot turn a list back on. Keep the Settings visitor preview independent of
the surrounding editor's header. Keep the [withdrawal on Back](../../../../../docs/development/tasks/profile-return.md)
case open until the browser restores the original documents.

**Cost.** Previously the first match beyond a complete overview preview required navigating to a
named view to begin searching. The overview now offers up to three choices using resolved navigation
alone. Submission starts at the named route's first search window. Each request asks for ten hits
and uses the [native candidate bound](../../../../../services/kernel/src/search/docs/profile-and-history.md#profile-contribution-search).
Keep the supplied continuation available when a page has no visible hits. Neither composing a
term nor switching types in the overview loads contributions. In the
[author example](../../stories/account/profile/public-profile.stories.tsx),
search opening posts for “week”, continue, open the result and go Back. Search comments for “train”
to reach a reply in the same discussion.

### Evidence and choices

- Linktree documents [ordering links](https://linktr.ee/help/articles/5434144-how-to-move-and-reorder-your-links)
  by dragging and [hiding links](https://linktr.ee/help/articles/5434145-how-to-hide-or-make-a-link-inactive)
  while retaining them. Use [explicit moves in Profile](../../settings/profile.md#order-public-links)
  so keyboard and touch users can lead with a reading guide. Storing inactive rows would require
  a private link collection. Every saved profile link here is public.
- [ORCID](https://support.orcid.org/hc/en-us/articles/33530872634263-Featuring-works-on-your-record)
  searches public titles, saves up to five featured works and removes a featured work when it becomes
  private. Keep public eligibility separate from ordering. A free-form URL lacks a native work's
  identity and withdrawal checks, so it cannot become a verified featured work.
- [Mastodon](https://docs.joinmastodon.org/user/discoverability/) distinguishes featured hashtags
  from pinned posts. Its [account view](https://github.com/mastodon/mastodon/blob/aa681189f3ef03f319cdb8674c3bdb623f6da4f1/app/javascript/mastodon/features/account_timeline/index.tsx)
  scopes filters to the account and [reads pins separately](https://github.com/mastodon/mastodon/blob/aa681189f3ef03f319cdb8674c3bdb623f6da4f1/app/javascript/mastodon/features/account_timeline/hooks/usePinned.ts).
  Bind the search to the author and show its type. Skip extra reads for pins and tag totals.
  Revisit if Content supplies author-curated identifiers with current disclosure on each read.

These sources describe operations. They do not measure how often readers find a particular work here.

## Page application

Account and Agent list assembly consumes the page-owned `AccountProfilePort`, installed explicitly by
`PublicProfilePage` through `AccountPageApplication` and the Accounts-owned `accountProfilePageBinding`.
No global setter or load-time registration selects the adapter. The ordinary Subject composition has no named
profile route or private action cohort; public profile routes and their stories install the live binding.

The page application owns selection of the resolved profile, the planned collection response, contribution view,
current cursor, raw publication object and admitted row cohort. It renders previews, replacing windows, empty and
failed sections, and selects continuation controls through the port. The port carries plain typed requests and React
capabilities; it imports no Accounts implementation. `page-model.ts` owns the shared page response and planning
context without loading the Subject renderer. Optional catalogue Terms advice remains a Subject renderer extension.
Shared section components live in `overview-section.tsx`, so Account assembly need not evaluate the Overview graph.

Accounts binds the existing collection visit, contribution route controls and contribution action host. The page
application declares watch, reaction, reply, report and session-lifetime capabilities on `AccountProfilePort`.
Threads and Report supply the existing engines through public adapters; the ordinary public-profile route and
stories bind those adapters with `bindAccountProfilePage`. The host uses the session facade for observation and
leases, without a second provider, store, per-row read or Router requirement. Isolated mounts keep QueryClient and
browser address. The concrete binding preserves the exact page, read, source, action selection, publication and row
identities used by reader retirement and receipts. The root still mounts the existing route, action cohort and
reader-response scopes around the Subject page. Their disclosure, verification, observation, continuation and
work-budget rules are unchanged.

The named collection route mounts `AccountCollectionWindowsScope` above cursor-keyed pages and calls
`useAccountCollectionWindows`. The page application plans the response and supplies only an admitted profile/window
projection to the Accounts host. No page means a temporarily absent response; an explicit null means no matching
public profile and retires the visit. Equivalent public profile projections preserve the same publication identity;
changed profiles, denial and exposure loss retire it. No predecessor response bodies are retained.

The public entries are the consumer port and application, pure page model, and concrete Accounts page binding.
The owning module dependencies and architecture baseline do not grow. Other account operations keep their owners.

A bare continuation selects exactly one distinct planned native list. Forward its opaque cursor,
planned limit and native outcome unchanged. In `DedicatedSparseContinuation`, verify that the link
preserves the escaped cursor without claiming a page number. `WithheldCollectionContinuation`
checks that losing the Collections grant removes that link.

Focused application tests cover publication matching, equivalent versus missing profile projections, empty final
windows, native failure states and exact contribution receipt inputs. Existing public-contribution-actions host,
adapter and lifetime tests remain the fewest that pin capability composition; stories keep named states only.
Existing continuation and installed host tests retain their assertions. Native, browser and root acceptance run in
the integration verifier.
