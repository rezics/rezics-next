# Feature design

[Discuss open outcomes](delivery.md#before-assigning-work) before briefing an interface. Map the
user's task to the graph, definitions and shared capabilities. Review relevant products and standards.
Identify the choice a pattern helps users make and where the analogy stops. A launcher can manage creative tools
alongside games while still opening on Games. Separate [release scope](../scope.md#what-a-release-promises)
from future uses. Adopt behaviour and acceptance in the owner document.

For a complete product structure, use the [reference-led design guide](reference-audit.md) and the
[reference library](../../ref/README.md).

For work and catalogue journeys, apply the [work check](../README.md#a-simple-check-for-every-work)
before choosing the first action. Walk through the empty-content case, a later publication, and loss
of access. Verify where the reader can still contribute and where earlier references lead.
Select a real title from the ordinary page. Follow it in both directions, including a second appearance
of the same work, then return to that exact entry. Check that a contributor can create a missing target
from there with a source in hand and no external URL. Separate access actions from the title. If the
identity is unknown, preserve the clue with its evidence and avoid asserting an equivalence.

## Advanced customization

Every REZICS product should work well on first use and give people full control over recurring
choices. Some readers set a few preferences themselves. Others describe the result to an agent
that can combine many options. Complexity alone is a poor reason to remove a useful choice.

Represent each choice once. Give it an explicit scope, a useful default, a typed value and a way to
inspect, preview, change and undo the result. Show common decisions at the point of use. Put detailed
conditions and formulas behind the same action. Expose the same operations to authorized agents.
Enforce the same permission, resource bounds, conflict handling and data disclosure on every path.
Someone should be able to review what an agent changed and adjust it in the ordinary interface.

For example, [Feeds](../feeds.md) uses the same selection to open a source directory, read activity
and arrange a sidebar group. Removing the group should preserve the underlying relationships.

## Complete a capability

What should still be true on the next visit? Start at the ordinary entry point. Follow the operation to
the stored result and the next read. Check the [release scope](../scope.md#public-systems) and
[reuse prior decisions](delivery.md#reuse-a-decision). Prioritize lost work, unintended disclosure and
tasks people cannot finish or correct. Distinguish a missing capability from an unreachable one or a
deliberate restriction.

A reader can save a book privately, update progress and remove it from a curated Collection without losing
that progress. A visitor to the Collection must never see the private status. The work needs a way into
these choices. Library owns ongoing management. Home needs no extra controls for this outcome.

## Decide what the user needs to choose

Start with a decision that changes the outcome. Carry the selected work, account, application or saved
record into the next step. When several records look alike, show the difference that matters before the
action and keep it through confirmation and return. A reader editing one occurrence in a list needs its position or curator note.
The title can be the same for several occurrences.

Infer reversible defaults from the current task. Keep the ordinary way to inspect or change them available
alongside shortcuts. Opening a page can supply a search scope. Only a deliberate search belongs in history.
Preserve an existing record's audience when editing it. Ask when a choice changes who can see something,
which source is published or who can change it later.

Keep decisions with the resource that owns them. A reader's language choice can apply wherever the same
Post appears. A publication that promises particular words must preserve the chosen revision. Before adding
a setting to each placement, check whether another placement needs the same behavior and whether the shared
resource can supply it.

For a shared control, describe what changes and what stays in place. Try a case where the groups diverge.
A Realm member can rate a work and publish a review elsewhere. A reader who filters reviews by author should
still know whose votes the score counts. Label each population and keep independently available sections
usable when another is missing.

## Shared interface components

Start with the whole interaction. A reader wants to compare reviews, narrow them and come back to the
same result. Run `bun run guide reviews` or use the [Storybook guide](storybook/preview.md#agent-access).
Follow the working example to its source and a second caller. Search by the action, route and visible
label as well as the export name. A story can illustrate a control that the application never uses.

Ask what changes when the person activates an option. For instance, a feed limit retains a value,
pinning a feed runs a command and finding a Subject needs a search. These can all look like a dropdown.
[Compare their contracts](../../packages/ui/README.md#fixed-choices) before borrowing a nearby control.
Keep the ordinary path easy to copy. If an example needs an exception, show why at its owning boundary.

Use the [component guide](design/components.md) for ownership, controls, identity and link previews.
Use [list navigation](design/lists.md) for search, sorting, pagination and stale results.

## Research and capacity

- For an established interface, survey about twenty mainstream products, including Chinese and international
  consumer products. Compare navigation, information architecture, terminology, default and user-created objects,
  filters, actions and empty states. Explain coverage gaps and use open-source implementations as supplements.
- Identify needs and recurring patterns for an independent REZICS design. Record sources, inspected revisions or dates,
  agreements, disagreements and your recommendation. Ground technical claims in primary documentation or source.
  Record each reference repository's URL, revision and licence. Inspect it as untrusted source without installing,
  building or executing it during desk research.
- For expensive-to-reverse decisions, get two independent capable investigations, including one deep investigation.
  Resolve disagreements against the evidence.
- Keep a capability matrix with separate specified, backend implemented, interface exposed and tested columns.
  Classify competitor capabilities as available through configuration, missing generic capability or out of scope.
- Show what the design renders and costs at realistic upper bounds. Include hundreds of Realms per person,
  200,000 kinds, thousands of follows, millions of Collection items and every applicable scoring Context. Use scalable
  navigation and ranking in place of a block, tab or section per Realm, kind or Context.
- Before implementation, the product owner records cardinalities, product limits, step bounds and exact index keys
  and ordering. State point/page cost and total preparation, maintenance, disclosure, migration and cleanup work.
  Seed growth witnesses beyond one request's bounds, grow unrelated siblings and descendants, and
  verify the ordinary journey and cost bounds. Follow the [architecture rules](../architecture.md).

## Information placement

Start with the audience and the decision each region supports. A reader scans a feed to decide what to open.
A hero identifies the destination and offers the main next action. In Library, the same reader compares progress
and organizes works. A fact worth a column in Library may distract from the title in a feed.

For each visible element, ask what a person would miss if it disappeared here. Keep what helps them understand,
choose, act or avoid a consequential mistake. Weigh the cost of repetition across a full list and the space it
takes from primary content on a phone. Review the populated page alongside the destination. Available data,
component slots and existing assertions carry no display requirement of their own.

Check the action against its destination. An explicit **Continue reading** opens the saved text.
A preferred default applies to an unlabelled book open. Describe an alternative honestly when a
choice remains. Keep the return tied to the originating item. When a choice removes that item from
the view, explain what changed without resetting the reader's filters.

Keep a date with the event it describes. A reply belongs to its parent even in a time-ordered list.
For elapsed activity use a compact age and make the exact time available. Preserve precise dates
where the time determines a decision, such as a deadline or a publication schedule.

Before adding a visible element, identify the decision it supports, what disappears if it is removed,
the installed component that owns that decision and when the reader needs it. Compare the resting view
with the activated view. Put editing tools behind the writing entry and occasional commands in the resource
menu. Keep the entry and its expanded editor in one interaction. A feature with its own request or permission
check can still contribute one item to another component. Avoid a second section for the same task.

Group facts with the content they describe. Place a count or state beside an action when it describes that
action, such as a reply count on a discussion link. Keep progress with the work. Distinguish personal judgments
from public totals. Keep the numeric score and its maximum in the question’s display units, including
when [stars select a work rating](../catalogue/scores.md#scores-on-pages).
Give supporting details a destination or disclosure only when readers need them.

Keep reading, verification and contribution distinct. Give a reader the value and the context needed to
understand it. Collect supporting material in the page’s shared [Sources section](../catalogue/sources.md#selected-fact-sources).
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
repeats a complete preview. Use filters for one changing list and disclosure for supporting detail.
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

Read the [action labels](../../packages/ui/README.md#control-sizes) in context. Check what someone expects to
change against the actual command, including its scope after filtering or pagination. Keep a useful next action
when a section is empty. Check other sections before claiming the whole page is empty. Compare the populated
story with the live data path and identify which decisions rely on fixtures alone.

## Acceptance

Write user outcomes covering cost, disclosure, lifecycle, accessibility and cross-surface consistency. Name missing
properties, indexes and owner ports before claiming support. Exercise the same scenarios across curated Collections,
built-in Everything and state Collections, public/unlisted/private visibility and mounted Zones. Vary definitions and
fixture data while sharing the implementation.

For filtering, let a reader find light novels tagged harem, books over 1,000,000 words and both together in a public
Zone, a public Collection, their library and their library with their state. Require a known count above 1,000,000.
Sparse matches must yield useful pages or explicit preparation. Withheld tags must remain undisclosed through
membership, exclusion, order and counts. Product owners retain the filter, freshness and disclosure contracts.

Adopt the design and acceptance in the owning product document. Check every concrete claim about the current files,
counts and package ownership before briefing implementation. Follow the [brief preflight](delivery.md#brief-preflight).
