# Which jobs recur when people or systems change?

[Current contract](../../products/opportunities.md#discovery)

A volunteer or integration can get the first result right and lose it at the next
handover. These trials deliberately change one thing on the second visit. Public
examples checked on 28 December 2026 show work people do elsewhere. The suggested
buyers and trials are hypotheses. Use permitted examples in a development client.
[Public release scope](../../products/scope.md#public-systems) still applies.

## Keep a public resource useful

### Publish staff picks on a library website

**Combine.** [Libraries Win](https://training.librarieswin.org/website-training/website-book-carousels/)
teaches staff to replace a MORE list in website code. Pika and Aspen can already
update lists automatically. Try a small library with a static site instead.
[NPR’s book guide](https://github.com/nprapps/books18) used a JSON file for editorial picks.

Download a [public curated ItemList](../../products/personal/collections.md#put-a-reading-list-on-another-site)
in the site language. Use an unfiltered list that fits one complete first page
of at most 100 entries. [Generate the ordered HTML](../../../examples/opportunities/exports/README.md#render-a-public-list)
from that file. It keeps one link per occurrence identifier, escapes titles and
omits curator notes. Inspect the page in the site build. A [Hugo template](https://gohugo.io/content-management/data-sources/)
can also consume the JSON directly.

A library branch might fund one template. Next month have a second volunteer move a repeated
pick and remove another. Rebuild from a fresh download. Reject the template if it
collapses repeats, requires title lookups or leaves the withdrawn link online.
Each change needs another export and rebuild.

### Repair a link whose page still opens

**Direct.** [vLLM Ascend maintainers](https://github.com/vllm-project/vllm-ascend/issues/27447)
found tutorial links pointing to missing headings. A training association could
pay an editor to review its static Zone handbook before each intake.
After replacing a section, save the guide and
[check all pages as a guest](../../capabilities/zones/configuration.md#check-a-whole-guide).
Choose **Review guide links** and locate the missing heading in a local grid link.
Use **Change link**, save and repeat in the same language.

Try one replacement beside an intact link on the same page. Stop if the editor
cannot distinguish them. One check continues through batches of 16 saved paths and referenced aliases. Keep a build checker
for a handbook already in Git or a separate crawler for external destinations.

### Keep both names for a renamed plugin

**Direct.** An [Obsidian author](https://forum.obsidian.md/t/request-to-change-plugin-id-notewright-ai-note-agent/121546)
reports confusion when a new plugin name differs from its installed ID.
A directory maintainer could sponsor familiar names in an existing development
namespace. [Add an alias and make it primary](../../products/platform/paths.md#keep-an-old-link-working).
A direct rename retires the old spelling.

At the next release use the [Path client](../../capabilities/accounts/paths.md#integrate-a-client)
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

With the [`bands`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, compare supplied identifiers by stable archive code. Read all available relation pages and resolve namesakes.

Use [`review.ts claims`](../../../examples/agents/README.md#review-a-week-a-source-or-a-correction) for a read-only pass.

### Flag a source change for the next editor

**Direct.** A [MusicBrainz API user](https://community.metabrainz.org/t/is-it-possible-to-get-an-updated-at-field-for-an-entity/778726)
sought a last-update time. An artist row’s timestamp can miss related changes.
A discography society might sponsor rotating checks of dated liner-note corrections.
On a known Global Subject, a reader with `subject.report_source_update`
can [report the public URL and displayed date](../../capabilities/catalogue/sources.md#upstream-updates-on-subject-sources).

On the next shift give the editor two reports, a corrected credit and an unrelated
page revision. Check that only the credit leads to a separate cited proposal.
A report records an observation. Stop if dates cannot be verified or the archive
needs an automatic stream of every change.

### Find two objects assigned the same number

**Direct.** [Museum staff](https://www.reddit.com/r/MuseumPros/comments/1bk3qah)
describe parallel registers that reused numbers on different objects. A respondent
combined them in a spreadsheet. [Museum Development South West](https://southwestmuseums.org.uk/resources/marking-and-labelling-museum-objects/)
flags duplicate numbering as a concern.

For one complete small register, [import a permitted spreadsheet](../../capabilities/knowledge/research-table.md#bring-in-a-spreadsheet)
as new rows. Keep accession codes as text. Clear filters, then
[check repeated codes](../../capabilities/knowledge/research-table.md#find-repeated-text) across all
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
the current page. The old address [forwards for 30 days](../../capabilities/accounts/identity.md#handles)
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
team, an editor can [append handover instructions](../../capabilities/knowledge/access.md#when-a-contributor-leaves).
For one independent manual, the [owner departure pilot](../../capabilities/knowledge/access.md#before-the-notebook-owner-leaves)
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

## Revisit a digitised collection

### Read a pen stroke under a red seal

**Direct.** A [Japanese transcriber](https://3rd-party.jp/about/kuzushi/) adjusted
the colour of a page to reduce a collector's stamp. One character became clear.
The transcription still marked the pair unresolved.

Try a permitted PNG crop twice in [Images and sprites](../../products/creation/assets.md#inspect-a-local-file).
Keep A in colour. In B choose [red](../../../apps/web/src/features/asset-tools/image/README.md)
at 1:1. A pale page and a bright red stamp can look alike in that channel while
dark ink stays visible. Ask a second volunteer to read the word from the original
before seeing B. Keep uncertain readings open. This experiment cannot restore
covered ink. Use [Photopea channels](https://www.photopea.com/learn/channels)
for adjustments. Use another viewer for the original TIFF.

### Update a catalogue term without rewriting a quotation

**Direct.** [Casa de Rui Barbosa](https://www.gov.br/casaruibarbosa/pt-br/centrais-de-conteudo/minisites/memoriaescravidao/sobre_sitio/)
describes changing the language in its collection guide. [The UK National Archives](https://cdn.nationalarchives.gov.uk/documents/cataloguing-approach-on-offensive-terminology.pdf#page=4)
distinguishes a quoted title from an archivist's description.

A researcher can [replace a tag on selected account memos](../../products/personal/knowledge.md#tag-several-memos),
up to 20 at a time. Leave one exception out. Include another memo carrying both
labels. Reopen it after review. The new tag should occur once and the quoted
phrase in the body should survive. Check any issues before continuing. This changes
personal labels only. Use [Zotero](https://www.zotero.org/support/collections_and_tags)
for a library-wide rename.

### Check whether a handle survived the smaller museum model

**Direct.** [Girona](https://contractaciopublica.cat/ca/detall-publicacio/dc06f6e4-7b55-4ddb-ba51-9365404fa1ea/300592754)
awarded €13,000 before tax for photogrammetry of 50 cinema museum objects.
A [separate Catalan guide](https://cultura.gencat.cat/web/.content/dgpc/museus/07-colleccions/02_pla_documentacio/recursos_documentacio/Protocol_documentacio_3D_maquetat-final.pdf#page=10)
discusses 8K textures and smaller alternatives. Neither establishes a budget for review.

[Open a permitted photo and the web GLB](../../products/creation/assets.md#inspect-a-local-file).
Match the angle by hand. Orbit to the side. Does a painted line stand in for an opening?
Ask for a second version. Compare the two GLBs in [clay](../../../apps/web/src/features/asset-tools/model/README.md#inspect-a-model)
from the side. Keep [glTF Viewer](https://gltf-viewer.donmccurdy.com/) if one file
is enough. Skip unsupported encodings such as Draco, files over 32 MiB and measurement
work. One 8192 × 8192 texture exceeds the 48 million mapped pixel limit per pane.

### Tell a renamed scan from a replaced master

**Direct.** The [Digital Preservation Coalition](https://www.dpconline.org/handbook/technical-solutions-and-tools/fixity-and-checksums)
explains why an earlier checksum matters. For a still, trusted local folder,
[index recognised files](../../../packages/distribution/LOCAL.md#index-and-refresh)
with `sync --full`. Keep the index outside the folder. Retain a copy and the report.
Run again after a supplier's correction. Review skipped files first.

In a two-PNG rehearsal, renaming one file and overwriting the other produced one
possible move and one changed file. The next full scan had no changes. Renaming
both identical copies then produced two additions and two removals. Establish the
history separately. The index holds up to 50,000 files across sources, with 128 GiB
of recognised data per source. Reports show at most 100 examples per change.
Use the agreed delivery process for [a complete SHA-256 list](https://contractaciopublica.cat/portal-api/descarrega-document/302830578/7E2FDBC04566BFA16DB6CF225C5F76F9#page=65).

## Trace a history across maps

### Follow a station when its name moves to another stop

**Direct.** In 2018 [Madrid announced](https://www.comunidad.madrid/noticias/2018/11/28/cambiamos-nombre-estacion-metropolitano-vicente-aleixandre)
that Atocha would become Estación del Arte. In [2022](https://www.comunidad.madrid/noticias/2022/02/01/comunidad-madrid-hace-efectivo-cambio-nombre-estacion-metro-atocha-renfe-atocha)
it gave the name Atocha to the nearby Atocha Renfe station. In a
[Worlds draft](../../../apps/web/src/atlas/studio.md#organize-the-journey)
use two readable Post map revisions with your own 2017 and 2023 diagrams.
Assign a dated event to each stop on each sheet. Choose **Share progress
with another marker** once per physical station across sheets. In Preview
show the full timeline and open [Events here](../../../apps/web/src/atlas/reader.md#follow-one-place).
Next week start from the later diagram. Follow both histories back.
Stop on either wrong jump or if the [existing index](https://es.wikipedia.org/wiki/Atocha)
answers as quickly.

### Test a street photograph's date against two buildings

**Direct.** [Gwulo's study of Pedder Street](https://gwulo.com/media/19490)
uses buildings completed in 1924 and a hotel fire in early 1926 to
narrow the date of a Hong Kong photograph. In a Worlds draft use your own
street sketch from a published Post map. Set one marker's **Visible from**
to 1924 and a second's **Visible through** to 1925. In
[Preview → Compare reader views](../../../apps/web/src/atlas/studio.md#compare-reader-views)
choose **Markers**. Clear **Only visibility changes**. Compare 1923 with
1925, then 1925 with 1926. A historian checks the building identities behind the bounds.
Try a second photograph with an unknown demolition date. Stop on a
false exact year or if [Gwulo's map](https://gwulo.com/node/61708) suffices.

With the [`years`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, intersect supplied date intervals without inventing missing bounds. Establish the identity of each building.

### Match two distances on one sign to the right trails

**Direct.** [A German mapper](https://community.openstreetmap.org/t/guideposts-ziele-uber-mehrere-routen-ausgeschildert/102698)
describes a sign pointing the same way to Weißenohe on routes of 3.1 and
3.9 km. On a [Post map](../../products/community/boards.md#map-a-scene)
of an original sketch give each trail a layer named for its waymark.
Draw a path on each. Label both Weißenohe and note their signed distances.
[Copy the longer path's link](../../../apps/web/src/threads/subject-boards/maps.md#reading).
Change one distance in a new revision. Tomorrow have another contributor
use the old link to recover both original pairs. Stop if the photo is faster
or the contributor swaps the two paths. Keep the actual map edits in
[OpenStreetMap](https://wiki.openstreetmap.org/wiki/Relation:destination_sign).

### Distinguish a living place name from a former one

**Gap.** [Galician mappers](https://community.openstreetmap.org/t/encuesta-uso-presente-de-la-toponimia-castellana-en-los-concellos-gallegos/120043)
polled contributors about current and historical Spanish names for 120 municipalities.
Their [evidence table](https://wiki.openstreetmap.org/wiki/ES:Galicia/an%C3%A1lisis_denominaciones_municipios)
flags four of twelve Sangenjo hits as a street in Madrid. With Global editing
access on an existing [area](../../capabilities/catalogue/music.md#read-a-music-place-area-event-or-instrument),
review the [Spanish aliases](../../capabilities/catalogue/names.md#multilingual-subject-terms)
while keeping the Galician label. A catalogue alias carries neither a usage
period nor its own citation. Try two invented alternatives. Change one
from current to historical with no change of spelling. Keep the evidence
table if a second editor cannot say which one changed and why.

## Keep a physical inventory and its records together

### Restart a missing book search after a second disappearance

**Combine.** [A library worker](https://www.reddit.com/r/librarians/comments/tykror/a_better_way_to_do_missing_book_lists/) describes searching for the same
books each Wednesday for six weeks. In [SOUL's training guide](https://soul.inflibnet.ac.in/downloads/soul3_trg_material.pdf#page=62)
a copy number can recur in missing book records. Use a small local list
without patron details. Put the barcode in Source. Add Missing and Found
as text dates. Leave Found empty until staff confirm a return.

On Wednesday, [compare a new CSV](../../capabilities/knowledge/research-table.md#compare-a-revised-spreadsheet)
which closes the first search for 00004 and starts a new one for the
same copy a week later. Match on barcode and Missing together. The old
shelf checks in Finding belong to the first search. Save and check the
next list. In [two searches for one barcode](../../../examples/opportunities/follow-up/README.md#two-searches-for-one-barcode)
a wrong branch gives the right count. Check the desk too.
Repeated records for the same date need human review. Keep the
[library's own process](https://libguides.uark.edu/almaprimo/missing) if it already follows each disappearance.
The table cannot decide when a library should replace the book.

With the [`searches`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, match barcode and loss date. Treat another loss as a new search. Verify branch and shelf.

### Identify a tape segment after two interviews swap endings

**Combine.** [Pittsburgh's coordinator](https://saaers.wordpress.com/2024/10/22/revealing-voices-oral-history-digitization-and-access-a-challenge-worth-tackling/) describes 304 cassettes
becoming 876 audio files. One side can contain parts of two interviews.
[California Revealed](https://californiarevealed.org/sites/default/files/2024-09/CA-R_PartnerQCGuidelines_AV.pdf#page=4) asks reviewers to listen for continuity.
Try two interviews with two parts apiece. Keep side 7B, pieces 01 and 02
distinct. Give each row a side in Source, a Piece code, interview title
and a Play position. [Compare by side and piece](../../capabilities/knowledge/research-table.md#compare-a-revised-spreadsheet)
after a delivery switches the two endings. Totals still agree.

Restore the titles and reverse playback within one interview. Reordering
the file alone shows four unchanged records. Record the actual positions
to expose both changes. With identical lines in two saved transcripts,
[review the cited passages](../../capabilities/knowledge/research-table.md#review-sources-across-records)
and their preceding text. If the headings changed places, choose the
correct passage before updating. Listen again. Stop if the vendor's
quality sheet is faster or if the pieces lack stable identifiers.
Keep files and access decisions with the archive.

With the [`tape`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, compare both assignment and play position by side and segment. Listen for continuity.

## Match a physical change to a list

### Catch a donated copy still on sale

**Combine.** A [used bookseller](https://sellercentral.amazon.com/seller-forums/discussions/t/c4f208f7-9a1f-4bc1-818f-1ca63dcda152) cancelled an order for a donated book
and found nine more listings to check. [Another seller](https://sellercentral.amazon.com/seller-forums/discussions/t/f7cbc39e-b1db-469e-bfe8-a2eaf736e91d?postId=f7cbc39e-b1db-469e-bfe8-a2eaf736e91d) reported a positive
quantity after entering zero. The reports do not establish a cause.

Keep the shelf count for a complete batch of at most 200 codes. Compare
a tab-separated [Active Listings report](https://sellercentral.amazon.com/help/hub/reference/external/G200385890?local=en-US) against that count in
[Research table](../../capabilities/knowledge/research-table.md#compare-a-revised-spreadsheet).
Use a distinct, permanent seller SKU for each copy. In
[two sample listings](../../../examples/opportunities/README.md#check-two-used-book-listings),
the same title and total hide both errors. Leave every change unchecked.
Discard the preview. Applying it would replace the independent count.

Verify orders and live offers in the seller tools. Compare again two days
later. Can another clerk spot a blank quantity and a reused code?
Keep [Calc](https://help.libreoffice.org/latest/en-US/text/shared/00/00000208.html?DbPAR=CALC&System=WIN) with text keys if it handles the same exceptions as quickly.

With the [`listings`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, compare shelf quantities against a seller report without applying it. Check live listings and orders.

### Rewrite directions around a moved museum stop

**Combine.** [VoiceMap](https://docs.voicemap.me/tour-publishers/indoor-tours/) puts indoor directions and the optional
stop button on the preceding stop. A [visitor to Castel Sant’Angelo](https://apps.apple.com/it/app/castel-santangelo-italiano/id1092502541?see-all=reviews&platform=iphone)
reported trouble reaching several stops. Try a guide editor who already uses
a [public Collection](../../products/personal/collections.md#read-a-shared-guide).
Give four entries for one handbook different rooms and directions. Save
the link to C. Move optional stop C ahead of B in A–B–C–D.

Ask another editor to open C, open the work, change interface language,
choose **Back to collection** and locate that entry in the new order.
Its note keeps the original wording. Check both scripts. A now offers C,
C leads to B and B leads to D. Walk the route. Keep the [publisher’s test
sheet](https://docs.voicemap.me/tour-publishers/testing/) if it catches those three edits as quickly. A successful return
to the entry cannot establish that a room is accessible.

With the [`directions`](../../../examples/opportunities/worksheets.md#choose-a-check) worksheet, compute the changed successor for each collection occurrence. Check both scripts and walk the route.
