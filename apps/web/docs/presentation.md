# Curation, profiles and Zones

Use the [page composition guide](../src/features/pages/README.md) for the reader.
Curation and activation use separate actions. A successful preview supplies no authority to publish.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Presentation curation

The localized presentation editor uses `presentation:publish` to save an immutable profile.
Activation uses `presentation:activate` with the expected current head. A retry reuses the original
command key for the same operation. See the [native presentation contract](../../../services/kernel/src/presentation/README.md).

## Curation costs

- **Touches:** Credential prelude → K active pointer → K immutable profile; publish → K profile write → K activation at
  expected head
- **Bound:** Opening: 2 K reads (immutable profile cacheable forever); publishing: 2 K writes; add credential D/A.
  Listing and editing are linear in the profile, bounded by `MAX_PROFILE_TEMPLATES` (128 keyed templates) and
  `MAX_PROFILE_BYTES` (1 MiB); no public-page work
- **Growth check:** `tests/curate-presentation.test.ts`: template listing, immutable edits, publish/activate order and
  refusal handling.

An admitted curator starts with the draft version, separate publish and activate decisions, and the template
and view selectors. The shell rail and phone menu move focus within this visit to the selectors, permissions,
draft preview or active inspection when present. Moving between them leaves the draft and captured preview in
place and issues no request. Opening the editor moves focus inside it. Closing it restores the trigger. Returning
from draft preview focuses the open editor or the selectors. A reader replacement removes the workspace controls
with the admitted editor.

Removing a keyed template requires confirmation. Afterward the editor selects the generic template, preserving the
selected view when generic defines it. Publication resolves through the existing route, type, structural-base and
generic order.

## Per-view presentation authoring

`/curate/presentation` edits each locally defined view of the active generic, structural-base, type and route
templates using the same Puck registry, schema-derived fields and layout renderers. The closed native view list
supplies the order; missing views are not materialized automatically, so native route/type/nearest-base/generic
fallback stays intact until a curator explicitly adds an override. Route templates retain their overview-only
contract. Adding a type or route template starts with a copy
of the current generic overview. No subject labels, private data or extra page reads populate these controls.
Adding a companion view to a generic, base or type template explicitly offers only that template's local overview or an empty valid document as its source. Add stays callable only while that view is still missing and an overview-copy source still has a local overview; reset confirmation binds to the reviewed override document, so a sibling edit keeps it and a replaced or removed override retires it.

Each template/view keeps both its composition and its raw Puck editing data in memory. Switching selections retains
unfinished language fields, node IDs and uncommitted edits. The selected locale controls the preview; editing one
language preserves the others. Publish sends the complete profile through the existing typed `publishProfile`/BFF
boundary and native immutable publish/activate API. Composition and whole-profile validation retain native JSON
pointers, closed appearance/slots, Heading levels 1–4 and the 16-read/128-output-slot refusal. The delivered
`CurationPublication` and `CurationPublicationRecovery` own publication intent, retry and unknown-outcome recovery.
A stale head retains every view draft until explicit review chooses to keep it at the reviewed head or load the
active profile. Retrying an original publication advances its exact snapshot; later per-view edits remain dirty.
Local discard restores the last loaded or confirmed snapshot. Closing the editor retains its raw draft. Reload
replaces drafts only after a successful read and asks before losing unpublished changes; while an original
publication remains unresolved, reload inspects its active head without replacing drafts or the publication intent.
The editor opens by choosing a template/view or the selected template's button. The delivered published-page
preview stays in its own region, with its existing Context and prepared BFF read. Inspecting or closing that preview
does not replace the selected editor, pass draft documents to the public read, or alter publication recovery.

The interface and Puck controls use the eight shared message catalogues and interface typography. Preview data
components are explicitly labelled placeholders, with no authority or synthetic source data. Drafts are local to
the mounted editor; navigation does not persist them.

Behavior story IDs for Web's shared phone390/desktop1280, locale and theme globals:

- `pages-curate-presentation-view-editor--authoring`
- `pages-curate-presentation-view-editor--retained-view-draft`
- `pages-curate-presentation-view-editor--stale-profile`
- `pages-curate-presentation-view-editor--native-validation`
- `pages-curate-presentation-view-editor--discard-confirmation`
- `pages-curate-presentation-view-editor--reload-unavailable`

`tests/presentation-view-editor.test.ts` covers independent view edits, native resolution, raw drafts, language
preservation, discard, pointers and budget refusal. `tests/presentation-view-editor-publication.test.ts` covers
draft confirmation and explicit current-head review through the delivered publication helper. Stories mount the actual editor in `AppShell`; their inert
profile and failure responses are constructed behavior inputs, not native publication or visual evidence.

Cost: changing a selection or field makes no request. Local draft conversion/validation is bounded by the existing
composition/profile limits. Reload uses the existing active/profile reads; explicit publication uses the existing
immutable profile POST and activation POST. There are no new descriptors, grants, private reads or background walks.

## My Zones (`/<locale>/my/zones`, `/<locale>/my/zones/new`)

The authenticated workspace reads one native owner-index page with `limit=20`, `deleted` and opaque
`cursor`; it offers Active, Trash, next-page and first-page links without a client list walk or totals.
Open uses the current Zone reader. Configure and confirmed creation use
`/<locale>/my/zones/<id>/edit`, the editor slice's selected destination. No extra configuration read is
needed for the list. The existing session guard, request-scoped SDK, CSRF and private/no-store transport
remain in force. `features/zones/manage/navigation.ts` exports `zonesNavigation` for the shell's existing
`AppShellProps.navigation` insertion point; these static contributions contain no private state.

Choose a starter to preview its pages and reveal the naming fields. Clearing or replacing the starter
keeps authored names in the current visit. Creation stays disabled until the primary name and any added
translations are valid. Check names reveals the first invalid field, including a collapsed translation.
Review after a conflict returns to the starter without sending a request.

Creation copies the selected inert definition with its original pages and scopes, supports all eight
editable names and submits empty mounts with private visibility. Native Access/Scope/feature denial and
source readiness remain authoritative. Trash commands use quoted CAS revisions and retained idempotency
keys; the native original 30-day deadline is displayed without extending it. Uncertain delivery retries the
same command; conflicts offer refresh, and expired restores stay unavailable. There is no hard delete.

Focused stack-free proof is `tests/zones-owner-workspace.test.ts`. Review stories with Web at phone 390
and desktop 1280, every locale and theme: `pages-zones-owner-workspace--list`, `--empty`, `--trash`,
`--loading`, `--denied`, `--actor-denied`, `--feature-closed`, `--missing`, `--stale-cursor`, `--unavailable`,
`--expired`, `--move-to-trash`, `--restore`, `--conflict`, `--write-fenced`, `--uncertain-retry`; and
`pages-zones-create--choose-starter`, `--names`, `--created`, `--loading`, `--signed-out`, `--validation`,
`--denied`, `--actor-denied`, `--feature-closed`, `--conflict`, `--rejected-names`, `--uncertain-retry`,
`--saving`. Each suffix uses the full prefix of its group. Responses are synthetic, instance-local
fixtures; these stories do not claim visual, browser or native completion.

## Static Zone pages (`/<locale>/zones/<id>`)

- **Touches:** The home and configured relative routes read one static page through `POST /v1/zones/<id>:readPage`.
  The shared presentation renderer applies the Zone's appearance tokens around the configured document. A subject link
  leaves the Zone and uses the subject's global URL.
- **Closed source routes:** Zone subject targets, saved-scope and mounted-Collection reads, and source preparation are
  gated by native admission. For direct `/zones/<id>/subjects/<subjectId>` URLs and their views, Web presents the
  native `403 platform_closed` decision as a concealed 404 without reading the Global Subject.
  The global header can clear its contextual Zone scope. Zone search inputs and source operations require the
  matching capability.
- **Bound:** A static route reads its selected page once and does not enumerate other Zones, subjects, or Collections.
  Private and unknown Zones render the same not-found outcome to an anonymous reader. Current read-time withholding is
  reflected in the next page and metadata response; page reads use `private, no-store` so an authorized response cannot
  be reused for another viewer.
- **Growth check:** `tests/native/native-static-zones.host.test.ts` measures the same configured page at 1, 8, and 64
  unrelated Zones and asserts one `readPage` request at each size.
- **Story data:** `src/kernel/fixtures/static-zones.ts` supplies explicitly contract-shaped static pages in all launch locales;
  the subject link uses the existing `subject.json` recording. These fakes do not establish native authorization.
  The native fixture preserves its real response capture in `.temp/native-static-zones-recording.json` for later
  recording adoption. A fresh loader result replaces retained page content, including after a concealed read.
- **Focused regression:** `bun run --cwd apps/web check --tests-only tests/zone-static-component.test.ts` renders the shared composition
  through the fake route-loader boundary in all eight locales without starting a service. It checks static content,
  localized links, the current navigation item, appearance overrides and concealed or unavailable states.
  Browser behavior and native authorization need independent evidence.
