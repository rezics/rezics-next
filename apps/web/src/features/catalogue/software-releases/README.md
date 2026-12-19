# Software releases

The application holds its own cited license declarations and an optional explicit current release.
An upstream release is an independent Subject with its own version, date, application association and cited
license. Changing the application's license or current selection does not alter a past release. An application
license never fills in missing release rights. A declared license identifier, expression or name stays as cited.
Content, catalogue sources, media and Launcher distribution artifacts retain their own rights and identity.
Release subjects and association statements use the ordinary Semantic editor and candidate review.

## Integration

Move the existing `SoftwareApplication` class from `packages/definitions/catalogue/core.yaml` to the new
`packages/definitions/catalogue/software.yaml` (the complete replacement is already in that file). Add
`software` to the imports in `packages/definitions/catalogue/rezics.yaml`. The eight
`packages/definitions/presentation/software/*.yaml` files are discovered automatically. Run the definitions
release generator once alongside the other lanes. The existing application labels remain in the core
presentation files.

| Subject                      | Released properties                                                                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema:SoftwareApplication` | `rezics:currentSoftwareRelease` (single native statement slot targeting a Software Release), `rezics:softwareLicense` (cited license declaration)                                                                                        |
| `rezics:SoftwareRelease`     | `rezics:releaseOfSoftware` (singleton item targeting a Software Application, inverse label `rezics:softwareReleases`, date order), `schema:softwareVersion` (published version string), `schema:datePublished`, `rezics:softwareLicense` |

On the Software Application Overview, place the explicit current release and application license after About
and link to the existing Subject view destination for Releases. Desktop uses the overview's normal reading
column and compact license disclosures. Mobile uses the same sections with stacked release links and no
horizontal scrolling. The Releases view lists one inverse window of exact release addresses in native
order. Mark incomplete pages even when no row has a readable title. Keep continuation available.
Opening a release carries the originating Releases node, Realm and opaque cursor for a fresh return.
Keep sparse, preparing and failed pages recoverable. On an exact Software Release Overview, show
the associated application, published version, date and this release's cited license. No package, download,
installation or update claim follows from these catalogue facts.

For the history view call the native inverse `GET /v1/subjects/{app}/links` with
`property=rezics:releaseOfSoftware&type=rezics:SoftwareRelease&limit=20` and the same Context and locale.
The endpoint returns the exact membership statement and an authorized Subject summary. Use its opaque
cursor without client sorting or hydrating the rows. A current release outside the history window costs
one exact point read. Its link is displayed only after its selected association identifies the same
application in the same disclosure context. The application's current statement supplies its own evidence.
The designation uses a single native statement slot so replacing it is one compare-and-set adoption.
History membership uses the native per-target relation slots. An ambiguous application selection on an
exact release prevents the current-release display and the release-overview application link.

The manager's Subject loader can call `projectSoftwareFacts(read, definitions, locale)` with the ordinary
`SubjectRead` and effective definitions. For an Application Overview, call
`readSoftwareCurrentRelease(client, read, definitions, locale, { headers, signal })` and mount
`SoftwareApplicationFacts({ fields, current, historyHref, locale, realm })`. The exact Software Release Overview
mounts `SoftwareReleaseFacts({ fields, locale, realm })`. On Application Releases, call
`readSoftwareReleaseHistory(client, read, definitions, locale, { headers, signal, cursor })` and mount
`SoftwareReleaseHistory({ history, firstHref, cursor, locale, realm })`. Supply the mounted subject and native
reader authorization, the canonical same-Context release-history href without a cursor, and the existing realm
address when applicable. Keep the tab/view heading in composition.

A built-in paged inverse RelationGroups host can use
`projectSoftwareReleaseHistory(section.body, { definitions, application, status, cursor, limit })` for each
initial and continued window. Pass the native response body and the composed node's actual bound (12).
The direct reader uses the same projection. The host can keep its installed node-bound cursor, heading,
navigation and retry controls.
