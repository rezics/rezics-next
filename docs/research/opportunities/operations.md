# Which jobs recur when people or systems change?

[Current contract](../../opportunities.md#discovery)

A volunteer or integration can get the first result right and lose it at the next
handover. These trials deliberately change one thing on the second visit. Public
examples checked on 28 December 2026 show work people do elsewhere. The suggested
buyers and trials are hypotheses. Use permitted examples in a development client.
[Public release scope](../../scope.md#public-systems) still applies.

## Keep a public resource useful

### Publish staff picks on a library website

**Combine.** [Libraries Win](https://training.librarieswin.org/website-training/website-book-carousels/)
teaches staff to replace a MORE list in website code. Pika and Aspen can already
update lists automatically. Try a small library with a static site instead.
[NPR’s book guide](https://github.com/nprapps/books18) used a JSON file for editorial picks.

Download a [public curated ItemList](../../products/personal/collections.md#put-a-reading-list-on-another-site)
in the site language. Use an unfiltered list that fits one complete first page
of at most 100 entries. Give a [Hugo template](https://gohugo.io/content-management/data-sources/)
a local JSON copy. Show each `name` linked to its `url` in `position` order.
Key rows by occurrence `identifier`. Leave curator notes out of the published page.

A library branch might fund one template. Next month have a second volunteer move a repeated
pick and remove another. Rebuild from a fresh download. Reject the template if it
collapses repeats, requires title lookups or leaves the withdrawn link online.
Each change needs another export and rebuild.

### Repair a link whose page still opens

**Direct.** [vLLM Ascend maintainers](https://github.com/vllm-project/vllm-ascend/issues/27447)
found tutorial links pointing to missing headings. A training association could
pay an editor to review its static Zone handbook before each intake.
After replacing a section, save the guide and
[check all pages as a guest](../../zones/configuration.md#check-a-whole-guide).
Choose **Review guide links** and locate the missing heading in a local grid link.
Use **Change link**, save and repeat in the same language.

Try one replacement beside an intact link on the same page. Stop if the editor
cannot distinguish them. Each action checks up to 16 paths. Keep a build checker
for a handbook already in Git or a separate crawler for external destinations.

### Keep both names for a renamed plugin

**Direct.** An [Obsidian author](https://forum.obsidian.md/t/request-to-change-plugin-id-notewright-ai-note-agent/121546)
reports confusion when a new plugin name differs from its installed ID.
A directory maintainer could sponsor familiar names in an existing development
namespace. [Add an alias and make it primary](../../products/platform/paths.md#keep-an-old-link-working).
A direct rename retires the old spelling.

At the next release use the [Path client](../../paths.md#integrate-a-client)
to resolve both names to the same plugin ID. Try the same spelling in another
catalogue. Stop if the client discards the namespace or if users need to
[change an installation folder](https://github.com/obsidianmd/obsidian-developer-docs/issues/153).
A directory alias cannot do that. Public custom namespace management remains undecided.

## Change who runs an integration

### Hand over a student society’s sign-in client

**Direct.** [Meiji University](https://www.meiji.ac.jp/wsys/faq/account/group.html)
requires annual renewal of club web and mail accounts. An
[Apple developer](https://developer.apple.com/forums/thread/693586) describes
the harder case of an account holder who already left.
For an existing REZICS organization, register the club app
[under that publisher](../../../apps/auth/developers.md#choose-a-publisher).
[Add the incoming owner](../../products/platform/organizations.md#set-up-a-team)
before the outgoing owner steps down.

A student union might fund onboarding across chapters. Next term have the new owner
find the same registration beside a similarly named personal app. Stop if the first
publisher was an individual. REZICS keeps the original publisher.
[GitHub’s OAuth transfer](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/transferring-ownership-of-an-oauth-app)
addresses that different case.

### Ask an agent for one operation after an upgrade

**Direct.** An [Open WebUI operator](https://github.com/open-webui/open-webui/discussions/14361)
hit model limits when exposing a large API. An integration vendor could pay for
repeatable upgrade reviews. Have an agent
[look up one contract](../../../apps/web/public/agents/skills/rezics-api/SKILL.md#look-up-one-contract).
Search `rezics_operations` for `conversation publish` with method `POST`.
Ask `rezics_operation` for the required JSON fields of `conversation.publish`
and inspect its required actions.

Repeat on the next build as the same viewer. Compare with the exact operation in
OpenAPI. An unavailable result must remain unknown. Stop on any invented field
or missed requirement. Discovery executes nothing. A generated client may cost
less for one fixed integration.

### Review what a club script now requests

**Direct.** A [Violentmonkey user](https://github.com/violentmonkey/violentmonkey/issues/500)
compared updates manually in a separate diff tool. An association maintaining
several reading aids might pay for a shared review before recommending a release.
In a trusted host, [run the read-only comparison](../../../apps/browser-scripts/README.md#review-a-release-from-a-trusted-host)
on two supplied versions of one package, up to 64 KiB each.

In the next version add one site and remove one grant. Have a second reviewer
recover both changes from `reviewRelease`. Reject changed code with the same
version. The report covers declarations only. Keep the source diff for behavior
changes and skip the shared review if everyone installs independently.

## Maintain a specialist catalogue

### Resolve missing band links in a discography

**Combine.** [MusicBrainz editors](https://community.metabrainz.org/t/heres-a-list-of-bands-in-wikidata-that-are-missing-musicbrainz-links/386797)
split up a list of bands lacking identifiers. A local music archive might fund
review of ambiguous matches. Give the agent known, readable Subject IDs and
[inspect their relationships](../../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#check-all-credits-or-another-relationship).
Start the relationship at the beginning even after reading the preview. Continue past
empty pages. Recheck a delayed index and restart if the revision changes.
Compare with the external list by hand. With permission,
[propose a supported identifier](../../../apps/web/public/agents/skills/rezics-subjects/SKILL.md#propose-a-cited-fact)
and cite its source.

Next quarter give a different editor two namesakes. Stop if either gets linked
on name alone. The proposal awaits review. Prefer
[OpenRefine](https://openrefine.org/docs/manual/wikibase/reconciling)
for bulk Wikibase matching.

### Flag a source change for the next editor

**Direct.** A [MusicBrainz API user](https://community.metabrainz.org/t/is-it-possible-to-get-an-updated-at-field-for-an-entity/778726)
sought a last-update time. An artist row’s timestamp can miss related changes.
A discography society might sponsor rotating checks of dated liner-note corrections.
On a known Global Subject, a reader with `subject.report_source_update`
can [report the public URL and displayed date](../../catalogue/sources.md#upstream-updates-on-subject-sources).

On the next shift give the editor two reports, a corrected credit and an unrelated
page revision. Check that only the credit leads to a separate cited proposal.
A report records an observation. Stop if dates cannot be verified or the archive
needs an automatic stream of every change.

### Find two objects assigned the same number

**Direct.** [Museum staff](https://www.reddit.com/r/MuseumPros/comments/1bk3qah)
describe parallel registers that reused numbers on different objects. A respondent
combined them in a spreadsheet. [Museum Development South West](https://southwestmuseums.org.uk/resources/marking-and-labelling-museum-objects/)
flags duplicate numbering as a concern.

For one complete small register, [import a permitted spreadsheet](../../knowledge/research-table.md#bring-in-a-spreadsheet)
as new rows. Keep accession codes as text. Clear filters, then
[check repeated codes](../../knowledge/research-table.md#find-repeated-text) across all
departments. Compare two photos or shelf references. Keep `007` distinct from `7`.
Give a registrar the numbered cases and review one correction on return. Leave
identity and renumbering to the institution.

The reported museum has hundreds of affected objects. A 200-row table cannot find
every clash across its files. Use [OpenRefine](https://openrefine.org/docs/manual/facets)
or the collection system for that register. A filter that hides a department also
changes which numbers recur.

## Distinguish people and places

### Follow the right author after a name change

**Direct.** [Goodreads librarians](https://www.goodreads.com/topic/show/24469825-two-authors-with-same-name-merged)
untangle books assigned to people with the same name. [Others](https://www.goodreads.com/topic/show/1755707-combine-author-profile)
want to connect two names. Start on a known edition and [follow a credit](../../products/knowledge/catalogue.md#follow-a-clue).
The credited spelling can differ from the person entry. Separately
[check the account's links](../../products/platform/profiles.md#find-the-right-person) before following.

Try two writers with one display name. Change the intended account's handle and revisit
[Following](../../products/community/follows.md#check-your-follows). Compare the reference on
the current page. The old address [forwards for 30 days](../../accounts/identity.md#handles)
and remains reserved to the same owner. Recover the right byline and follow independently.
Where the link between names lacks evidence, leave it open. Matching labels cannot authorize
a merge or disclosure of a pen name.

### Check which place a historical reference describes

**Gated.** [FamilySearch contributors](https://community.familysearch.org/en/discussion/159409/place-standardization)
debate names in use at the time of an event versus current place names.
With individual access, use [Geo](../../products/knowledge/geo.md#find-a-place) for a narrow
question about an already catalogued public venue. Compare two same-named locations, their
administrative areas, coordinates, stated accuracy and citations. Return via the location link
after a correction. Check what changed. Use public buildings only.
For adjacent venues, keep the same [Nearby search](../../../apps/web/src/features/geography/README.md#nearby)
while checking the next page. Moving the map does not rerun the search.

A current boundary, a recorded relationship and a historical jurisdiction can all differ.
Keep the original wording alongside the researcher's own evidence. Choose a historical
gazetteer if the team needs automatic identification for a given year.

## Continue a manual after a change of staff

### Hand a client an independent copy of one manual

**Gated.** [A contractor wants to hand a Notion workspace to a client and leave](https://www.reddit.com/r/Notion/comments/1ykl46x/can_i_leave_a_tenant_that_ive_created/).
Start in the client's workspace if possible. When a REZICS notebook stays with the
team, an editor can [append handover instructions](../../knowledge/access.md#when-a-contributor-leaves).
For one independent manual, the [owner departure pilot](../../knowledge/access.md#before-the-notebook-owner-leaves)
is test-only. Check permission for a lasting copy. Review children and media left behind.

Have a direct editor accept the file against the same revision, save the first change
in their new notebook and reopen it. Check the acknowledgement together. The file
is readable by anyone who obtains it. No access, history or ownership transfers.
Stop if the client needs the full workspace or cannot retain the file.

## Verify a public handoff

### Find out whether the whole reading list went out

**Direct.** An [Obsidian publisher](https://forum.obsidian.md/t/specify-a-list-of-folders-that-cannot-be-published/13790)
wanted to prevent private material from going out with a selected publication.
[Zotero saved searches](https://www.zotero.org/support/searching#saved_searches)
illustrate another risk. Today's results can differ from yesterday's.
For a library reading list, **Choose items** reviews the current page.
[Publish the whole Collection](../../../apps/web/src/library/collections/editor/README.md#collection-publication)
covers eligible matches beyond that page. Check the scope and audience first.

In a rehearsal with public test books, put a surprising match on page two. After an
[interrupted response](../product-visits/publishhold.md), switch views. Identify the original
request and revision. **Retry the same publication** until its ID is known, then
**Read publication status**. Wait for completion. A new selection cannot explain
what went out. Keep the tab open if recovery storage failed. Use a manual list when
the curator needs to inspect every item individually before anyone sees it.
