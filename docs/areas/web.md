# Web and Auth interfaces

## Outcome

A reader can find an indexed work, check a source and return to the same result. When a book is
available, the reader can open the chosen chapter, save progress and continue on another device.
A contributor can publish a selected revision and see what readers can access.

[Acceptance by task](web.capabilities.md) · [Browser journeys](web/walk-evidence.md) ·
[Run Web](../../apps/web/README.md) · [Run Auth pages](../../apps/auth/README.md)

## Done when

- The main site and Auth pages start through their documented commands. Shared navigation,
  localization, accessibility and document rendering work in all eight launch locales.
- A reader can inspect the public identity, editions, relationships, credits and sources of a work.
  They can [compare page results](../entity-analysis.md#compare-a-page-of-results) or
  [inspect citation coverage](../catalogue/sources.md#citation-coverage) even when no reading
  is available. Verify both populated and sparse examples.
- People can sign in, return safely, grant or refuse consent, step up and manage security.
  Uploads, downloads and private pages check current caller authority on every request.
- Readers can organize a Library, apply independent labels, manage copies and progress, curate
  Collections, publish a selection explicitly and recover personal data. Use real owner APIs.
- Authors can preview, edit and publish. Readers can open exact chapter links after a move.
  Later draft edits stay private and leave the released selection unchanged.
- People can follow the admitted discovery, discussion, rating, moderation, notification, Realm
  and Zone paths. Differentiate loading, preparation, denial, hidden resources, outage, sparse
  results and an empty list. Public metadata, sharing and sitemaps match allowed rendered content.

## Scope

[First public scope](../scope.md#public-systems) controls availability. Discovery starts with Book,
Series and Edition. Catalogue support for another kind does not open an unrelated search or publishing
workflow. Shared Studio serves books and columns. First-public Book acceptance does not activate
paid publishing, unrelated articles, Notion, Concept or broader Search. Commerce remains closed.
Verify gated paths only under their declared grants.

<a id="mixed-home-delivery"></a>
<a id="home-content-item-presentation"></a>

### Mixed Home

[Home](../../apps/web/src/features/feed/home.md) mixes public discovery, Following and Continue.
Filter by the conjunction of exact kind, Realm and rating-question Context. Keep the request bound
of 20 rows and 160 examined candidates, independent ready sources, current-reader checks and private
no-store behavior. No client-side eligibility pass, refill or per-row hydration. Demonstrate useful
results through the installed default path. A safe refusal alone cannot establish it.

[Feeds](../feeds.md) owns the data and disclosure rules. Search owns retained Source coverage.
Content owns admission and review and question witnesses. Web integrates the single reader.
Check [mixed cards](../../apps/web/src/features/feed/README.md#reading-a-mixed-home-card)
and [ContentItem](../../packages/ui/src/components/content-item.md#public-api) at reading size.

### Second-scope interfaces

The [later journeys](web.capabilities.md#second-scope-interfaces) cover saved queries, advanced
Collection facets, resource scopes, Realm rating order, publication pins and opening, slow mode,
watch controls, Following targets, public Collection, review and Realm discovery, Home return
and the moderator workbench. Keep the original requirements and extend existing routes.
The [study](../research/web-second-scope-plan.md) describes the proposed sequence.

## Ownership

Web composes the application shell, routes, Auth pages, transport, shared UI, Narrata and document
packages. Use the [module manifest](../architecture/modules.json) for the exact implementation owner.
A shared consumer cannot widen a grant or change a producer's disclosure rules.

- [Accounts](accounts.md) owns issuer behavior, policy, account and verification modules.
  Performance owns Settings and Inbox. Web owns the transitions across origins.
- [Content](content.md) owns publications, manuscripts, Post revisions, communities, ratings,
  moderation and media. Web owns Studio and the reader, including
  [Gamebook editing and play](../../apps/web/src/narrata/README.md).
- Semantic owns catalogue definitions, Book bibliography, Contexts and Zones. Imports owns
  import review. Search owns Search controls, templates and page composition. Coordinate named
  slots across consumers.
- Commerce owns the native and Web Library modules and checkout. Web owns their integration
  with routes, personal export and return to the reader. A private Library does not require checkout.

## Owner contracts

Follow [acceptance and module links](web.capabilities.md#implementation-owners) for each task.
Use [Subject pages](../subject-pages.md), [catalogue editing](../catalogue-editing.md) and
[SEO](../seo.md) for the applicable publication rules. Shared components belong to
[UI](../../packages/ui/README.md) and [Document](../../packages/document/README.md).

<a id="adopted-quality-round-three-requirements"></a>
<a id="adopted-core-page-experience-requirements"></a>

### Adopted experience requirements

Keep the [91-class crosswalk](../research/quality-round3-backlog.md),
[family migrations](../research/home-and-list-items.md#ordered-complete-implementation-slices)
and [core-page audit](../research/page-needs-api-render-audit.md) with their respective feature
owners. Apply [identity and disclosure](../../packages/ui/README.md#identity-and-disclosure)
and [bounded page experience](../../apps/web/src/features/pages/README.md#bounded-page-experience)
across families. Distinguish missing producer support, a dropped admitted field and intentional
withholding. Correct the cause once while preserving domain differences and original acceptance.

## Interface design

Follow the [interface design brief](../development/tasks/interface-design.md). Evaluate alternatives
at reading size. Inspect representative and sparse content, both themes, all launch locales, phone
and desktop, keyboard, assistive technology, reflow and recovery. Inspect running pages and
recorded-response stories. Keep unreviewed states separate from completed examples.

## Agent discovery

An unfamiliar agent can start from the [public entry](../../apps/web/public/llms.txt), find the
[task guides and local host](../../examples/agents/README.md) and look up one viewer-visible Kernel
operation. Walk an anonymous reader through identity selection and an authorized author through a
private note citing one exact published answer. An absent grant must remove the corresponding tool
and refuse direct calls. Public changes require independent review. The [Access owner](../../services/kernel/src/access/gates/README.md#discover-operations)
controls operation visibility. Semantic and Content retain their own write and disclosure rules.

## Dependencies and evidence

Use installed typed APIs, operation discovery, the session backend, definition releases, presentation
profiles and named composition slots. Validate HTTP, imported records, external files and third-party
inputs at the relevant boundary. Keep internal calls trusted and repair resolution, merging, regeneration
or normalization where the value is produced. Preserve strict authorization and money checks. Identify
the defect prevented by an additional refusal and its cost in attempts per hour.

A consumer can work against a settled contract while the producer is still being installed.
Until the generated client provides a method, show the missing action as unavailable. Never invent
browser endpoints, hand-written declarations or a positive result. Refresh recorded fixtures with
their producer. Use [historical evidence](web/walk-evidence.md#limits-of-earlier-evidence) only
within the inspected revision, privacy conditions and viewport.

## Delivery constraints

Web owns Storybook publication, captures and the original live process behind each handle. If that
process exits, the handle is dead. Use one finite build and deployment. Keep terminal failures and
the complete artifact. Use a descriptive User-Agent for metadata clients and verify public
`build.json` and canonical story indexes under the [publication procedure](../development/storybook/publication.md#review-publication-cadence)
before reporting live links. Publishing a review records no native result or promotion.

## Acceptance

Require mounted [catalogue, Library, Studio and reader journeys](web/walk-evidence.md#book-and-knowledge-journeys)
through actual owner APIs. Record parity with the read-only `../rezics` reference at `95167ceab`
and a demonstrated improvement, such as atomic revision selection and exact links surviving moves.
Neither a flat chapter list nor [Content's native gate](content.md#acceptance) qualifies the mounted path.

Follow [Web release qualification](../development/verification.md#web-release-qualification).
Keep browser scripts and Storybook in development review and preserve the applicable evidence.
Release qualification runs its selected production, startup, static, unit and critical native HTTP
checks. A full Web check applies when the task contract names it. Completion requires scoped outcomes
on `main` and checks covering the promoted revision. Record implementation, exposure, execution,
visual review, publication and promotion separately.

## External conditions

Production Worker bindings, storage, abuse prevention and deployment configuration arrive through supported
interfaces. Private provisioning is external; functional and visual acceptance uses isolated fixtures.
