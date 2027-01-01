# Subject identity, views and public reads

Start with the requested identity. Resolve its canonical address, choose the view and establish what this
viewer can read. A title can still be useful when artwork, a synopsis or a related list is missing.

[Catalogue guide](README.md) · [Overview and Details](overview.md) · [Realm and Context](context.md) · [Sources](sources.md)

## Canonical public reading

Subject reading starts from the current canonical identity, then exposes admitted facts and documents,
traversable relations, editions, credits and original evidence. Work, edition and agent identities remain
separate until their native identity authority relates them. Presentation follows released definitions.

One Subject composition owns the public reading. It places identity before specialist evidence, settles
optional readings independently, renders Character text only from exact admitted document selections, and
shows public offers only from current API-positive responses.

### Identity and navigation

The [native subject reader](../../../services/kernel/src/semantic/http/subjects.ts) owns merges, disclosure and the
applicable release; [Accounts](../accounts/identity.md#handles) owns case normalization, verified-agent eligibility and former
claim lifetime. The localized subject slug is a label, never an identity. The shared
[URL helpers](../../../apps/web/src/subject/subject-href.ts) append a supported view to either a subject or an account
address, preserving query bytes and fragments without double encoding. An id-only, stale-slug or merged subject
address redirects 301 to its current canonical address. A native subject read may follow at most one merge 308;
a further merge response is unavailable, not a successful stale subject. The native page endpoint's account 308
is translated to the same website 301, including verification that changes between canonical and page reads.
The existing exported native redirect adapter retains its 308 shape for compatibility.

Canonical reads carry their route lifetime through the BFF to native stages. A route holds an observer on
the exact canonical Query, so retirement releases only that route's interest while another mounted observer can
finish shared work; ignored aborts cannot redirect or fail the current visit, and an explicit return reads current
native authority again.

A verified account with a current handle has one page at `/@handle`, with every supported view retained. A
handleless account supplies no invented `@` address: keep its readable subject identity. Account case correction
uses 308; a current native `movedTo` uses 302 to the current handle, without alias walks. Web does not reproduce
the forwarding clock, active-state rule or claim syntax. All former-handle, redirect, missing and private outcomes
are `private, no-store`; mutable aliases must never receive five-minute caching. Successful public subject HTML
retains the existing [bounded public cache](../../../apps/web/README.md#routing).

A composed Subject-to-account redirect requires the planned active profile's immutable ID to match the
admitted account ID; absent, handleless or mismatched profiles retain the matching catalogue Subject and
selected Realm, or return unavailable when that fallback identity is missing.

A closed view redirects temporarily to the overview. A list whose preview contains everything can omit its tab
while retaining its direct view URL. A slug that equals a view name still identifies the canonical overview when
it matches the current localized slug; otherwise that id/view shorthand redirects to the full view address.
Current tabs, frame and list traversal remain with their existing readers, and
[public metadata](../../../apps/web/src/features/pages/subject-head.ts) continues to own head and JSON-LD.
Subject title years use native astronomical numbering, with a localized era for year zero and earlier,
while positive-year labels retain their current presentation.

### Public data and failure states

Public SSR uses anonymous typed `POST /v1/pages:read` subject targets, including the requested language chain and
view. Preserve the actual subject response `{subject, account, summary, related}`, including its release,
resolution, selected statements, qualifiers and support references. Use current bounded related summaries rather
than extra per-card reads. Neither a presentation profile nor a cached label grants current access.

For each document-valued property a page binds, show at most one released public statement: preferred rank before
normal rank, then the reader's language and the subject's original-language fallback. If eligible statements tie at
that rank and language, the smallest statement UUID in code-unit order wins. `pages.read` obtains that exact body
through the existing `document.get` aggregate; a locator alone is never prose. The page renders an available body
with its language through the shared document renderer. Embedded document controls follow a supplied
reader-interface locale; callers without one keep the ambient locale, independently of that authored language.
A missing eligible reference contributes no body. A body
withheld by Content renders the ordinary unavailable value and contributes no `recipeInstructions`; a failed body
read remains a page read failure and is never converted to an empty or successful value. Public `recipeInstructions`
keeps the existing Schema.org `HowToStep` projection and uses the same selected body as the rendered statement, so
HTML and JSON-LD cannot select different candidates.

Titles, short descriptions and admitted facts render without JavaScript. Validated document bodies in the page's
aggregate response use the existing document renderer. Select the reader's synopsis language before deciding
whether its body is available. If the selected body is unavailable, preserve the short Summary and offer a
document retry. A missing synopsis differs from an unreadable one. Retry keeps the current query and
view. Raw document IDs and fixture bodies never establish successful native summary delivery.

Library state, reader preferences, own reactions, own ratings and imported suggestions begin only after viewer
preparation and hydration; their requests use the existing private BFF and `no-store`. Anonymous HTML and its
dehydrated data carry no private values. Public failure never initiates a privileged fallback.

Desktop Subject pins use a credential-free, rate-limited `HEAD /_desktop/public-subject/{locale}/{id}` before
storing or reopening a pin. The current anonymous Global `pages.read` must resolve that exact Subject and its
planned Subject body. `204` admits that identity. Concealment and identity redirects return `404`. Both outcomes
echo the exact ID and locale in `X-Rezics-Public-Subject` and `X-Rezics-Public-Locale`, with `private, no-store`.
Only an admitted 204 may include a localized public title in the percent-encoded
`X-Rezics-Public-Title` header, limited to 48 Unicode code points and 576 encoded bytes. It supplies an
in-memory Desktop menu label only. An unclassified response can be retried. The ordinary localized Subject
route still resolves the current slug
and reads current disclosure when opened.

Page receiving retains the mounted response's viewer and action variants. Catalogue correction controls
require the catalogue's current statement advice; a quotation viewer identity alone supplies no proposal authority.
Graph destinations use the declared entry result, and an unrepresentable quotation address supplies no link.

Subject route receiving preserves the typed descriptor even when no Type is available, retains the admitted
account shape during public operator redaction, and omits absent return parameters. Concept and Person destinations
read the router's current location; the native page client keeps the mounted `pages:read` transport address.

## Reader Type display

Reader labels, cover proportions and explicit Schema.org hints come from the shared Web Type-directory
adapter's exact descriptors for the Types actually present, including Types in other active Releases. The native
descriptor selects the label using the existing language fallback; Web uppercases its first Unicode character
in the selected language and preserves the remainder. Effective cover inheritance is already compiled into that
single descriptor. Web validates cover ratios and explicit `https://schema.org/Term` hints, reads no ancestors,
and never infers visibility, authority or Schema.org metadata from a parent.

Deduplicate within each finite caller page, allow four concurrent exact reads, and retain no descriptor
cache between calls; missing, retired or unavailable Types omit optional display metadata and can recover on the
next read. This also clears a previously attached Type label when current metadata is unavailable.

For N supplied subject/Type slots, U distinct Types require at most U descriptor requests, U ≤ N; there are no
registry, release or ancestor reads. Existing page limits bound N (for example a Realm’s 12 publication slots or
the shelf chooser's 20 Type slots); a subject frame needs one descriptor. Each descriptor retains the native
1,024-Type/4 MiB Release bounds and at most 104 property points. Whole-release consumers and historical pinned
readers keep their existing contracts, as do subject access, session/no-store handling, rendering and links.

The anonymous whole-release display cache shared by Search's released controls and Subject relation labels
retains at most 16 validated definitions, 16 concurrent definition reads, and 16 immutable release results per Web
worker. Its identity includes the native origin and exact digest; active pointers remain fresh for 60 seconds, and
explicit refresh clears and rereads the pointer from native.

## Views

Each view has a URL under the Subject’s canonical address.

Overview and configured named-view aggregate reads follow the lifetime of their exact Query observers
through the server request; another exact observer retains shared work, while final retirement prevents
later continuation, overview, Terms advice and author hydration stages, and a fresh visit starts current
native work.

The anonymous Global subview visit asks the public Overview for its canonical
address before opening the named view. A stale address returns the canonical
destination and preserves the visit's search and fragment. An admitted Overview
supplies the frame, navigation and previews to the named-view response. The named view
and each continuation still run their own current read and must agree with the
Overview's Subject and Context. When the Overview supplies a Book type frame,
the same response carries it. The exact loader Query owns the composed visit.

| View | Path | Shown when |
| --- | --- | --- |
| Overview | `/` | Always |
| Editions | `/editions` | The type has editions or releases, and at least one exists |
| Contents | `/contents` | The Type has at least one ordered part, such as a volume, episode, chapter or route |
| Characters | `/characters` | At least one appearance exists |
| Credits | `/credits` | At least one credit exists (staff and cast) |
| Relations | `/relations` | At least one relation exists in either direction |
| Reviews | `/reviews` | An open read exists (shown with an invitation when empty) |
| Discussion | `/discussion` | An open read exists (shown with an invitation when empty) |
| Lists | `/lists` | At least one public collection contains the subject |
| Details | `/details` | Always: every fact with qualifiers, sources, identifiers and history |

In [Work parts](relationships.md#work-parts), review each supplied position on the loaded page
as a native string. Propose each change independently. A series can open Episode creation with
the series as a confirmed membership suggestion. On return, highlight a new child on the current
page or show the located identity without scanning later pages.

A person or organization shows Works (their credits, grouped by role) instead of Credits, and Characters (roles
they voiced or played) when any exist. A character shows Appearances (works, with role and cast) and Relations.
A Realm-routed page adds nothing to this list; it changes the population of scores, reviews and discussion (see
[Realm context](context.md#realm-context)).

### Choose the visible destinations

Repeated previews of the same planned list, including different limits, contribute its strongest supplied
count once (an exact total before a lower bound); any unknown total stays unknown, distinct lists add as
before, and every preview must independently fit before its link is hidden.

Separate available destinations from the few links promoted for readers. A closed feature has no link and its
URL redirects to the overview. Omit empty views except Reviews and Discussion, whose open reads invite the first
contribution. When an unfiltered list fits in its overview preview, omit its navigation and See all links. Its
direct URL still renders. Keep a defined but temporarily unavailable list reachable without an invented count.

When Overview is the only panel, place the admitted destinations next to the facts as ordinary links.
Start with Details and the available Editions or Releases. Follow them with the remaining views in directory
order, with their counts when known. Let the links wrap and omit the group when there is nowhere to go.
Leave destinations already offered in the community section there, alongside their counts and Questions.

For multiple panels, follow the [Overview order](overview.md#reading-first-overview). Keep the remaining admitted links
in More in directory order, with their counts when known. A template can label Contents as Episodes or Volumes.
Keep the sticky controls below the shell header and preserve the [Book cover handoff](overview.md#arrange-the-first-screen-by-type).

### Navigate and page a named view

A named view starts with a small cover and a title linking back to the overview. Keep the full accessible
title and show up to two lines while the Subject tools are closed. Opening the native disclosure reveals the
full title, original title, type and date when supplied, admitted destinations in order with their counts,
Library and other available actions. Keep explicit return links and the task’s own actions outside it.
Use ordinary links with `aria-current` for the current destination. The links work without JavaScript.
Escape closes the current disclosure and restores focus to its control.

A single paged list owns its heading and continuation. The frame adds a page heading only for documents with
several groups or without a list heading. It never repeats a list's continuation.

Each relation stream retains one native page. More replaces it on success. Pending or transport failure
preserves its exact retry and native refusal removes it. Follow every continuation, including on empty
pages. The [cursor history](../../../apps/web/src/search/visited-pages.ts) keeps twelve recent tokens and
one doubling checkpoint per stream. A cycle requires a first-page restart. Announce only the accepted window.

An owned relation continuation passes its TanStack abort signal through the server Request to the native
page fetch; retirement is best-effort, and current owner, representation and admission checks decide whether
a late result can install.

Members continuations reject conflicting native subject IDs, route template keys and available account
identity reads before projecting rows; the DTO cannot independently prove a handle-to-ID relationship
without an account identity read, a generic fallback's route or the selected view, so those remain with
native target resolution and canonical changes return to ordinary route handling.

Every full-view continuation is a URL-backed `rel="next"` anchor (the view's next page or a paged stream's
More link) that carries the same node, cursor and Context, so served traversal and no-JavaScript readers
follow native order without a second model.

## Agents

People, organizations (studios, publishers, bands, groups) and automated agents are agents, whether they arrived
as catalogue subjects (an author imported from a source), as accounts, or both. Every agent has exactly one page.

- **One agent, one page.** An account has a primary agent. After verification establishes that
  two pages describe the same person or organization, the Subject address redirects to the account's
  `/@handle`. An agent without an account keeps its Subject address.
  While the account is suspended its page is not served, and the subject's address serves the subject page.
- **Views.** An agent's page is a subject page: Works (credits by role) and Characters come from the graph; an agent
  with an account adds its public posts, reviews and collections; an organization adds its members and, if it
  chooses, the accounts that speak for it. The view rules above apply unchanged.
- **Speaking for another agent.** A person's account acts for an organization through membership in that
  organization; what it publishes as the organization is the organization's speech and appears on the
  organization's page. A pen name or a collective name is its own agent, related to the people behind it; a link
  that is not already a sourced public fact is shown only when the people behind it make it public.
- **Who controls what.** The agent controls its self-presentation: display name, avatar, bio, links and which of its
  activity views are public. Sourced facts about the agent (dates, credits, affiliations) stay under the ordinary
  edit and review process with their sources; the agent can dispute them there but cannot remove them by owning
  the page. Its own statements about itself are accepted with the agent as their source.
- **Verification before merging.** An account becomes a catalogue agent only through verification. An unverified
  claim never merges pages or changes attribution.
- **Multiple bylines.** A writer can publish under the default identity or manage several pen names
  from one account. Each name can have its own page and credits. Public account links require an
  explicit choice, independent of any separately sourced statement. A separate reading account,
  if needed, follows the [controller rules](../accounts/identity.md#controllers-and-catalogue-identity).
- **Never inside a Realm.** An agent's page is never routed inside a Realm or Zone. A Realm is a venue where the
  agent speaks, not where its identity lives.

## Dates, selection and traversal

Editions use released dates, contents use the supplied names, and credits retain position qualifiers.
Recipes and game releases expose the descriptive properties in the release. Forward previews belong to
work-like templates and reuse the current Subject. Full views keep separate forward and inverse windows.
The directory reads the relation labels it needs. Keep an unsupported calendar, precision or uncertainty
out of the Gregorian date in the public title and compact frame.

Dates remain single-valued: a competing sourced candidate never replaces the selected date. Candidate comparison opens
only after a current signed-in reading; Changes shows the native revision trail without putting private review data
into public HTML. A static public response does not show both candidates.
An occupation target whose current related summary withholds its Type remains unavailable; a disclosed label alone
does not establish the released Concept meaning. Public identity-operation types derive from installed Subject routes
and travel through normal declaration generation.

### Traversal evidence

The 105-target case uses native statements and current moderation of hidden targets.
The shared traversal fixture provisions its automated reader through native operator approval and the Auth
creation workflow, then signs in with that account's own credentials; its Subject reads carry its own Auth-issued
bearer and current viewer, separately from the operator. Its catalogue identity is verified through the native request
and approval commands. Fixture governance uses in-process receipt keys and exact
action consent. Native projection, served persona traversal and promoted/browser acceptance remain separate evidence.
