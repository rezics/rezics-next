# Software Zone structure decision

This records the original local review. The [maintained Software preview](../../../apps/web/src/zones/previews/software.tsx)
and the Catalogue and Zone owner documents describe current behavior.

## Job and page tree

Find a tool for a job, establish who makes it, then compare the applicable packages and inspect the exact release. The shell offers Home and All Tools; every discovery section is capped and has an independent intent.

```text
Software Zone
├─ Home
│  ├─ Task chips → task directory and individual task lists
│  ├─ Editor's starting point → one tool with rationale
│  ├─ Recording and streaming → task result list
│  ├─ Local document workflow → ordered guide
│  ├─ Recently added tools → scoped intake list
│  └─ Read next → an alternative tool for a narrower job
├─ All Tools → text search, task and workflow filters, sort, pages
├─ Task or guide result → application detail
└─ Application → author, task fit, overview, applicable distributions
   └─ Distributions for this app → package identity and current version summary
      └─ Exact distribution release → branch/channel, version, architecture and runtime
         ├─ Known releases → current and historical revision → exact revision facts
         └─ Package publisher → publisher identity and attributable package facts
```

All Tools carries the complete fixture population on a separate catalogue route. The home emphasizes jobs and recommendations; package formats and channels enter only after the application. Software contributes its local document and recording examples through the same shell, headings, task chips, scoped rows, guide and comparator components as Games where their semantics match.

### Route, exact identity and state

- `tools` is the full catalogue. A task destination such as `tasks/record-and-stream` has a distinct scope. Keyword, task, workflow, title/default sort and the requested page are shareable catalogue state. A fresh submission starts from page one. A result points to a stable application ID independently of search and sorting.
- `subjects/framecast` is the application. “Software author” names its upstream creator. `packages/framecast` compares records for the current application. A package has distribution namespace, package ID, publisher ID and admitted app relation. A package can stay the same while the selected channel moves to a different revision.
- `packages/framecast/framecast-snap` preserves the validated example link to the fixture's current exact revision. `…/versions` exposes known revisions, and `…/versions/rev-231` directly identifies a version record by its independent ID. Labels such as `2.3.1` and `latest/stable` are facts on that record. A historical record remains informative without an active availability claim.
- The package detail links to a publisher profile in that package's scoped context. The publisher is a stable identity with source name and role, separate from upstream authorship. A distribution or publisher mismatch gives the shared not-found view. Movement back through publisher or history → package → application → original list keeps validated list scope and focused row. A missing catalogue member falls back to the catalogue. Browser Back and reload follow ordinary links.
- No package fixture for an admitted application can mean unprovided data (Deskclip), not a claim of universal incompatibility. An invalid revision/route gives a safe missing view. Present home/tools information in one column on phone, keeping task/filters before results. For package comparison use side-by-side fields on desktop and stacked readable groups on phone. Package IDs wrap without horizontal page overflow.

### Native boundary

The relative Subject and package paths above are Storybook fixture routes, not Zone-owned production resources
or required URL patterns. Production normally enters the Global application or release Subject and carries the
admitted Zone visit for return. If an authorized Zone route provides a scoped rendering, it composes the shared
Subject reader without owning the application, packages or releases. See the
[shared Space capability abstraction](../../../docs/architecture/scale.md#content-identity-publication-and-routed-presentation).

The sample app and version data are not published capabilities. The current `schema:SoftwareApplication` type describes an identified application with name, image, URL and same-as. In the inspected release it has no task facets or list facts and no Software Zone starter was established. Native work needs an admitted collection or saved scope, versioned task/workflow Concepts, application-to-package relations, package-to-release and publisher relationships, architecture/runtime facts, current versus historical status and field provenance. The package identity should use source namespace and package identifier; text version is insufficient as a revision key. Any assertion of verified authorship must be grounded in its own authoritative statement.

Zone owns visible route composition and return URL interpretation. Catalogue/Definitions own identities and facts, Library owns admitted curated populations, and Filtered Lists owns native filtering, pagination and disclosure. An accepted native path must recheck app, package and publisher disclosure at every step; hidden facts cannot affect counts or expose an enablement hint. The demo reads capped fixture rows locally and has no install, purchase, account or publishing action. See [Zones](../../../docs/capabilities/zones/README.md), [Filtered Lists](../../../docs/capabilities/search/filtered-lists.md) and [Definitions release](../../../packages/definitions/release/rezics.json).
