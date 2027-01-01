# Feature design

[Discuss open outcomes](../development/delivery.md#before-assigning-work). Map the task to the graph,
definitions and shared capabilities. Compare products and standards with the
[design guide](reference-audit.md) and [reference library](../../ref/README.md).
Explain which choice a pattern helps and where the comparison ends. A launcher can manage creative
tools and still open on Games. Record behavior and acceptance with the owner.
Distinguish [release scope](../products/scope.md#what-a-release-promises) from future uses.

Apply the [work check](../overview.md#a-simple-check-for-every-work) before choosing a
work or catalogue action. Trace a real title both ways, including a second appearance and return
to the exact entry. Check contributions and old references with no content, a later
publication and lost access. Allow sourced creation of a missing target there without
an external URL. Keep access actions separate. Retain clues and evidence for uncertain identities.

## Advanced customization

Give people useful defaults and full control over recurring choices, directly or through an
agent combining many options. Keep useful complex choices. Model each once with a scope,
type, default, inspection, preview, edit and undo. Show common choices in context, with detailed
conditions and formulas behind the same action. Let people inspect and adjust agent changes.

[Feeds](../capabilities/community/feeds.md) uses one selection for a directory, activity and sidebar groups.
Removing a group preserves the underlying relationships.

## Complete a capability

Check [scope](../products/scope.md#public-systems) and [prior decisions](../development/delivery.md#reuse-a-decision).
Follow the ordinary entry and the [supported agent call](../architecture/agent-native.md#design-a-complete-operation)
with the same authority to the stored result and next read. Identify required consent or native interaction.
Prioritize lost work, disclosure and tasks people cannot finish or correct. Distinguish
missing behavior, inaccessible controls and deliberate restrictions.

A reader can save a book privately, record progress and remove it from a curated Collection
without losing progress or disclosing status to visitors. Offer these choices on the work.
Library owns ongoing management. Home needs no extra controls.

## Finish after the last decision

Ask what new information, choice or permission each step supplies. Once someone has made
the last decision, **complete the ordinary task without another action from them**.
Apply this through the [same operation](../architecture/agent-native.md#design-a-complete-operation)
for people and agents. A reader who searches for a chapter wants the matches. Preparing the
index, following an empty intermediate window and checking when results are ready belong
to the search. Choosing to read another page of results belongs to the reader.

- Carry the known target, context and return position. Resolve an unambiguous choice only
  with complete evidence. A single visible match on the first page may have a namesake
  on the next. Keep inferred choices easy to correct.
- Preserve work within the agreed storage and privacy scope. Resume compatible work in
  context. Leave live edits intact. A local copy grants no permission to upload, publish,
  share or overwrite a competing version.
- After a change, update the affected view. Distinguish a confirmed action from the latest
  state. If only the read failed, retry the read. Reconcile an unknown outcome with its
  owner before offering another write. Never replay a consequential action on a timer.
- Follow progress using events or [bounded reads](../architecture/scale.md#bounded-operations).
  Respect retry delays, coalesce work and provide a stop for long waits. Pause observation
  when hidden or offline. Retire stale results on a change of actor, access, inputs or target.
  A stopped observer cannot cancel work already accepted by a service.

Keep routine housekeeping off the screen, including panels, instructional text and success
notices. Show a meaningful result, quiet progress for a wait, or the specific problem and
next safe action when blocked. Ask when the answer changes the outcome, including an
ambiguous match, a new disclosure, material cost, destructive change or conflict.
Preserve deliberate commands such as publishing a review or saving a named bookmark.

## Decide what the user needs to choose

Carry the selected work, account, application or record through action, confirmation and
return. Distinguish similar records before acting. Repeated titles in a list may need a
position or curator note.

Keep inferred defaults reversible and editable alongside shortcuts. Opening a page can
scope search. Only deliberate searches enter history. Preserve the audience during edits.
Ask before changing visibility, published source or future editing rights.

Place a choice with its owner. A Post language preference can follow every placement.
A promised quotation needs its exact revision. Check other placements before adding a local setting.

For shared controls, explain what changes and what stays. A Realm voter may publish a
review elsewhere. Label whose votes count when filtering reviews by author. Keep each
independent section usable when another is missing.

## Shared interface components

Start with a complete interaction, such as narrowing reviews and returning to a result.
Run `bun run guide reviews` or open [Storybook](../development/storybook/preview.md#agent-access).
Search by action, route, label and export. Follow the example to two actual callers.

[Choose by behavior](../../packages/ui/README.md#fixed-choices). A feed limit stores a value,
pinning runs a command and finding a Subject needs search. Explain exceptions at their owner.

[Components and identity](components.md) · [Search and list navigation](lists.md)

## Research and capacity

Follow [reference selection](reference-audit.md#choose-comparisons) before committing to a structure.

Name the decision a person or agent can make here. A reader can skim three reviews, see a few tags
and answer one optional question on a work with a million reviews. In Reviews, the same reader may
need a particular question from the last of ten thousand communities. Treat these as distinct operations.

| What the surface offers | What stays small | Which case to trace |
| --- | --- | --- |
| Summary or sample | A useful selection, such as the basic tags or one optional prompt | Omit a relevant item. Keep the summary honest and the promised detail reachable from its owner. |
| Choice from a fixed vocabulary | Only the options the product contract bounds | Find the enforcing writer or definition. A response limit or a fixture with two options proves nothing about the vocabulary. |
| Lookup, browse or comparison | One useful window and the current selection | Put the only eligible match after a full page, an empty visible page or a namesake. Choose it, confirm its identity and return. |
| Decision or operation over a set | One indexed lookup or bounded step | Make the first omitted item change the answer. Follow the effect to completion, including interruption and retry. |

Follow the [first omitted case](../architecture/scale.md#from-a-step-to-a-complete-result) from producer through
filtering, disclosure, display and action. A missing count carries no evidence of zero. A partial search
cannot justify creating a duplicate, dropping a selected value or announcing completion. Keep product
limits on a single selection, submission or file distinct from how many candidates can be reached.
Opening a view must not require a tab, request, mounted control or retained record per possible member.
Searching facts already held locally can cover the whole set. Keep the rendered results bounded and
name the scope when a device, file or loaded window represents only part of the collection.
Use [search and navigation](lists.md) at the destination. Keep a small case simple.

Inspect real upper bounds, including hundreds of Realms per person, 200,000 kinds, thousands of follows,
millions of Collection items and the applicable scoring Contexts. Vary the selected set, rejected prefix
and unrelated siblings independently. Record index keys, order and [growth costs](../architecture/scale.md#first-release-growth)
at the owner. Use `bun run guide capacity` for worked journeys. A long example can generate only the
requested window. Review it from the ordinary entry and through the matching agent call where one exists.

## Information placement

Start with the audience and the decision each region supports. A reader scans a feed to decide what to open.
A hero identifies the destination and offers the main next action. In Library, the same reader compares progress
and organizes works. A fact worth a column in Library may distract from the title in a feed.

Place controls by how often the reader needs them and how long the change lasts. Keep switching
streams in sight. Put a choice that changes this visit next to the results. Put persistent
recommendation rules in Settings, with a route from the affected item to inspect or correct a rule.
Global destinations belong in navigation. Count the space between the shell and the first useful
result when reviewing a [list toolbar](lists.md#reading-controls).

Offer the common decision in the visitor's own words. Vary the choices with the selected type,
the current reader and the host. Keep precise controls within reach. A [length choice](../journeys/discovery.md#try-choose-book-lengths)
and its exact bounds edit the same selection. Show what is applied, let the reader remove just one
choice and preserve the rest on return. An agent should be able to describe and repeat that same
authorized request, including any fixed scope.

Before adding an element, name the decision, its owner component, when it matters and what a
reader would miss without it. Keep what helps people understand, choose, act or avoid a serious
mistake. Weigh repetition across a full list and the space it takes on a phone. Review the
populated page beside its destination. Data, slots and tests alone never require display.

Check the action against its destination. An explicit **Continue reading** opens the saved text.
A preferred default applies to an unlabelled book open. Describe an alternative honestly when a
choice remains. Keep the return tied to the originating item. When a choice removes that item from
the view, explain what changed without resetting the reader's filters.

Keep a date with the event it describes. A reply belongs to its parent even in a time-ordered list.
For elapsed activity use a compact age and make the exact time available. Preserve precise dates
where the time determines a decision, such as a deadline or a publication schedule.
Compare [a list of books](https://storybook.rezics.dev/?path=/story/discover-search-book-results--complete-book-list)
with [activity across a clock change](https://storybook.rezics.dev/account/?path=/story/pages-account-security-activity--clock-change).
On the first, prefer the premise and a recognizable author. On the second, a missing offset can
make distinct visits look identical.

Compare the resting and active views. Keep editing tools behind the writing entry and expand
the editor in the same interaction. Put occasional commands in the resource menu. Even a feature
with its own request or permission check can use one item in an existing component. Avoid
a second section for the same task.

Group facts with the content they describe. Place a count or state beside an action when it describes that
action, such as a reply count on a discussion link. Keep progress with the work. Distinguish personal judgments
from public totals. Keep the numeric score and its maximum in the question’s display units, including
when [stars select a work rating](../capabilities/catalogue/scores.md#scores-on-pages).
Give supporting details a destination or [an expansion that owns its local row](components.md#expanding-in-place)
only when readers need them.

Keep reading, verification and contribution distinct. Give a reader the value and the context needed to
understand it. Collect supporting material in the page’s shared [Sources section](../capabilities/catalogue/sources.md#selected-fact-sources).
Reserve inline markers for a specific note or a citation to the displayed prose. Avoid repeating reference
counts, inspection controls or edit links on every row, including icon-only versions. Put comparison and
correction where readers examine the evidence. Offer contributions through the resource’s own tools.
Apply this division across Subject Types and reuse the shared reader when adding a new one.

Preserve absent, unknown, withheld and unavailable values in the model. An optional fact can disappear quietly
when the distinction changes no decision. Never imply a zero, a negative answer or a grant. Explain blocked
tasks, uncertain writes, consequences and recovery where the user encounters them. Keep required notices at
the relevant decision. Leave internal policy explanations in the owner document.

### Image credits

A card identifies the work and its author. Keep artwork credits out of feeds, search results and compact
lists, including thumbnails, avatars and galleries. Keep the image data intact. Show every available credit
for the current image at the foot of its destination, alongside Sources. A single quiet line can name the
image, rights holder, source and licence. Keep the licence distinct from the work and its references.

Show that same credit immediately in an open image viewer or an explicit image comparison. A placeholder or
withheld image has no public credit. Only link a valid HTTP or HTTPS source. The placement follows the
reader's task regardless of the licence or the number of obligations. Editorial tools retain the supplied
terms. Keep authors, curators, cast and citations with the content they describe.

### Page structure

A page example opens the same routed screen people use. Keep the app frame, page header, navigation
and real controls. Make the first example a representative populated visit. Group isolated component
states and editor exercises separately. Open the first example from the sidebar and from its direct link.

For a work or person, lead with the shared identity and its admitted cover or portrait. Give each
related item a recognizable visual, a linked title and enough context to choose it. Use the shared
fallback for missing artwork. Keep the choice legible without images. Compare the full view with its
compact rows and the editor. Editing should start with the same recognizable target, the changed
property and a clear way back. Put the working fields together and defer inspection of raw evidence
until requested. Check the effect on the public view after saving.

Put what almost everyone needs (roughly 90%) on the overview.
For a Book, show identity, synopsis, ratings and a few reviews. Link to the full list and a separate related works view.

**Give independent tasks their own pages.** A route, a permission or a new feature never earns a tab by itself.
Keep routable destinations separate from the list promoted in the header. Settings, management, moderation and
creator tools have their own entry points. Keep them out of public tabs, including for owners. A Realm manager
enters through Manage Realm. For complex work, use a dedicated layout with the current identity, section links
in a contextual sidebar, a phone menu and a way back to the source. Recheck access at each destination and action.

Reserve a tab strip for frequent switches between peer views of the same object, audience and task. Expect a large
majority (roughly 70%) to need the switch. Both percentages are heuristics. Omit a lone tab or a view that simply
repeats a complete preview. Use filters for one changing list. Keep short facts visible and reserve
[inline expansion](components.md#expanding-in-place) for supporting content that belongs in the reading flow.
Use real links with `aria-current` for page destinations, even in a strip. Use the
[tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) with its keyboard behavior only for in-place panels.

Review the entry, direct visit and return on desktop and phone. Check the ordinary reader, a limited role and
the owner. Verify Back, focus, unsaved work and access loss. Update stories that encode the old placement.

Explain actions, outcomes and recovery. Preserve uncertainty, privacy, licensing and destructive effects.
Remove repeated headings and obvious instructions. Keep technical mechanics in owner docs and disclose useful
uncommon details inline.

On a public page render the same action component, label, icon, size and placement for a guest and
a member about to start. For example, both see Write a review. Resolve sign-in on activation through
the account dialog or sign-in route with the exact destination. Return to the intended task and
recheck access. Leave submission to the user. A private page can explain what signing in unlocks
once at the page boundary. Never expose private state in a guest preview.

Keep a few essential global sidebar destinations and a compact list of actual subscriptions. Take subscription
destinations solely from the shared native follow contract. Keep task-specific tools in their views or menus.
Future personalization should extend useful defaults. Version content declarations, including a kind's filter
conditions and presentation, so existing content continues to work as the declarations evolve.

## Review a journey

Start with the question a visitor brings to the page. Follow a real entry, the decision, its result and the
return visit. Compare the first phone screen with the desktop view. Identify what the visitor can recognize
or do before scrolling. A search should show a match, a chapter should show prose and a returning reader
should see what they can resume. Move occasional setup and bulk tools to the place people need them.

Link the decisive public example beside the choice in its owner guide. For a visit across several
states, use [Reader journeys](../journeys/README.md). Keep the task in one place so a person can
follow a link and an agent can find the same outcome from the title or the example. Distinguish a
fixture, an interaction observed there and evidence from a live installation.

Read the [action labels](../../packages/ui/README.md#control-sizes) in context. Check what someone expects to
change against the actual command, including its scope after filtering or pagination. Keep a useful next action
when a section is empty. Check other sections before claiming the whole page is empty. Compare the populated
story with the live data path and identify which decisions rely on fixtures alone.

## Acceptance

Cover cost, disclosure, lifecycle, accessibility and cross-surface consistency. Name missing
properties, indexes and owner ports. For filtering follow the [shared acceptance matrix](../capabilities/search/filtered-lists.md#shared-acceptance-matrix)
through the actual source, reader and order. A different caller cannot establish the outcome.

Adopt the design and acceptance in the owning product document. Check every concrete claim about the current files,
counts and package ownership before briefing implementation. Follow the [brief preflight](../development/delivery.md#brief-preflight).
