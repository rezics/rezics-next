# How authors assemble and share knowledge

[Current contract](../../capabilities/knowledge/README.md)

In a private notebook, copying a passage and sharing access to the source have different consequences. The product comparisons below show why these actions need distinct labels.

## Primary-source survey

The survey includes 21 product/reference systems. All links below were retrieved on
the inspection date, as a full page or a search-index excerpt of the named primary
source. The evidence column states only what that source establishes. The implications
are independent recommendations. This is a behavior/documentation survey, not a visual
audit of authenticated applications or a license to reproduce their interfaces.

| System and inspected primary source | Observed pattern | Implication or limit for REZICS |
| --- | --- | --- |
| Notion — [sharing](https://www.notion.com/en-gb/help/sharing-and-permissions?nxtPslug=sharing-and-permissions), [synced blocks](https://www.notion.com/en-gb/help/synced-blocks?nxtPslug=synced-blocks), [database introduction](https://www.notion.com/help/intro-to-databases) | Database entries are pages with properties. Source permissions apply to linked views; editing a synchronized copy requires access to the original. Permissions can combine to broader access. | Separate membership/view configuration from authority. Reuse content by reference without transferring its ownership. Do not import Notion's grant-combination rule into Access. |
| Obsidian — [internal links](https://obsidian.md/help/links), [publishing](https://obsidian.md/help/publish/publish) | Notes support heading/block links. Publishing has a selected change set and optional linked-content selection; exclusions need review. | Precise links and an explicit public selection are useful. A local-vault link graph does not prove multi-user privacy or cross-workspace identity. |
| Logseq — [database-version documentation](https://github.com/logseq/docs/blob/master/db-version.md), [page embeds](https://github.com/logseq/docs/blob/master/pages/page_embed.md) | Nodes can be embedded, and page publication is a distinct action. The documented page embed edits the referenced content. Published-page search excludes password-protected pages. | Reference, embed, and publication are distinct operations. These docs cover different Logseq generations; do not combine them into one assumed storage contract. |
| SiYuan — [official interactive guide](https://b3log.org/siyuan/static/feature0.html), [API documentation](https://github.com/siyuan-community/siyuan/blob/master/docs/API.md) | Block-oriented navigation, references, custom attributes and querying support granular reuse. API guidance distinguishes source-document edits from writes to the derived SQL index. | Source bodies and reference/search indexes need separate authorities. A block-oriented editor is useful without making every block a public Subject. |
| AFFiNE — [getting started](https://affine.pro/blog/getting-started-with-affine) | Documents and whiteboards coexist; workspace membership and document permission are distinct; linked documents can have different access rules. | A visual canvas is a later presentation over shared resources, not a launch data model requirement. |
| Tana — [supertags](https://outliner.tana.inc/learn/features/supertags), [fields](https://outliner.tana.inc/learn/features/fields), [publication](https://outliner.tana.inc/docs/tana-publish) | A node can have a reusable type/field template. Initialization differs from live inheritance. Publication separately controls visibility of referenced content. | Local schema and template initialization should not require public ontology changes. A field default is not a permanently maintained dependency. |
| Capacities — [sharing](https://docs.capacities.io/tutorials/sharing), [collections](https://docs.capacities.io/reference/collections), [object properties](https://docs.capacities.io/reference/object-properties) | Typed objects can appear in several manual collections. Sharing presents a graph selection and, by default, includes referenced objects recursively. Collections have product-specific type restrictions. | Multiple placements need not copy an object. REZICS should choose explicit publication rather than recursive disclosure by default; its existing heterogeneous Collections retain their own meaning. |
| Coda — [connected views](https://help.coda.io/hc/en-us/articles/39555897467021-Create-connected-table-views), [relation columns](https://help.coda.io/hc/en-us/articles/39555878926861-Connect-tables-with-relation-columns) | Views share a base table. Relation columns refer to rich rows, and related columns can be formulas. | Separate data, membership, view configuration and computation. A table-like appearance does not provide the missing computation engine. |
| Airtable — [linked records](https://support.airtable.com/articles/3370222027-linking-records-in-airtable), [interface sharing](https://support.airtable.com/articles/4255096925-managing-and-sharing-airtable-interfaces) | Linked rows and configurable record detail are reusable. Public interfaces impose specific limits on linked-record expansion and available actions. | Source authority must be enforced on every exposed surface. Bounded public navigation is a defensible product choice; it should be visible rather than silently incomplete. |
| Lark/Feishu — [Docs permissions](https://www.larksuite.com/hc/en-US/articles/360024166434-lark-Docs-permissions-overview?from=product_creation) | The retrieved official search excerpt distinguishes direct collaborators, group/wiki membership and documents with independent parent inheritance. | Folder/page location and effective permission need explicit UI explanation. The complete page could not be retrieved, so details beyond that excerpt are not used. |
| Wolai — [official product page](https://www.wolai.com/product) | The official search excerpt lists block references and public sharing. The page itself rendered no readable text. | Confirms a relevant Chinese-language authoring comparison only; no precise inheritance, synchronization or privacy rule is inferred. |
| BookStack — [includes](https://www.bookstackapp.com/docs/user/reusing-page-content/), [roles and permissions](https://github.com/BookStackApp/website/blob/main/content/docs/user/roles-and-permissions.md) | Includes check the viewer's permission and cap nesting at three levels. Shelf membership does not automatically cascade permission to books. Includes are excluded from host search snippets/indexed text. | Strong precedent for viewer-authorized reuse, separate placement authority, finite expansion and avoiding duplicated private search content. |
| Zotero — [notes](https://www.zotero.org/support/notes), [collections](https://www.zotero.org/support/collections_and_tags) | An item can have several child notes; standalone notes are also possible. One item can appear in several collections. Public sharing selects notes and files explicitly. | This is close to subject-attached authoring. Preserve identity independently of its private research organization. |
| Scrivener — [character management](https://www.literatureandlatte.com/blog/how-to-manage-your-characters-in-scrivener) | A project's Binder contains character sketches alongside writing and research material. | Provide familiar writer entry points such as Inspiration and Character arc templates. They are configuration, not new character-specific backend tables. |
| World Anvil — [secrets](https://www.worldanvil.com/learn/secrets/secrets), [article states](https://www.worldanvil.com/learn/article-guides/articles), [subscriber groups](https://www.worldanvil.com/learn/access-rights/subscribers) | Reusable secrets can be attached to several articles and selectively revealed. Draft/publication and private/public are distinct dimensions. A Secrets tab can remain visible to everyone. | Direct evidence for the proposed writer job. REZICS should avoid revealing hidden attachment existence through conditional tabs/counts. Publication should not be confused with authoring state. |
| RemNote — [portals](https://help.remnote.com/en/articles/6030742-portals), [reference/tag/portal comparison](https://help.remnote.com/en/articles/6634227-what-s-the-difference-between-references-tags-and-portals), [sharing](https://help.remnote.com/en/articles/6030805-sharing-your-notes) | References navigate, portals expose reusable content, and both have backlinks. The interface marks portal content separately from its surroundings. | Learning benefits from seeing a definition next to its use and from knowing its source. Adopt a clear distinction between a link, a live view and an authored quotation. |
| Stacks Project — [stable tags](https://stacks.math.columbia.edu/tags) | Mathematical items retain identifiers when moved; a removed result retains an explanatory tag. | Stable knowledge identity and retirement are essential. A stable identity alone does not pin the exact wording used by an older solution. |
| Mathlib — [project introduction](https://mathlib.org/), [documentation overview](https://leanprover-community.github.io/documentation.html), [mathematics coverage](https://leanprover-community.github.io/mathlib-overview) | A shared library of formalized mathematics has definitions, theorem declarations, documentation and topic navigation. Its overview explicitly cautions that it may be incomplete/outdated. | Formal verification is a distinct evidence class. REZICS can link formal declarations later; ordinary editorial links must never acquire a verified-proof badge automatically. |
| Wikidata — [statement model](https://www.wikidata.org/wiki/Help:Statements) | Public identities connect through typed statements with qualifiers, references and ranks; multiple source perspectives remain representable. | A public Subject can be valuable beyond any one notebook. A note's link to a theorem is not automatically an accepted public assertion about it. |
| Wiki.js — [permissions](https://docs.js.wiki/admin/permissions) | Groups combine action permissions and page rules; path/site/locale matching has explicit precedence. | Navigation rules can have surprising authorization effects. REZICS should use its existing Access owner rather than recreate path-based permissions in the document tree. |
| Trilium — [cloning](https://docs.triliumnotes.org/user-guide/concepts/notes/cloning), [relations](https://docs.triliumnotes.org/user-guide/advanced-usage/attributes/relations), [sharing](https://docs.triliumnotes.org/user-guide/advanced-usage/sharing) | One note can occur beneath several parents; these are shared references, not independent copies. Removing a placement and deleting the note are distinct decisions. | Model occurrence identity explicitly and make removal actions unambiguous. Multi-parent navigation does not justify multi-parent ownership or permission inheritance. |

Additional standard: the [W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/)
distinguishes annotation body, target, selected segment and source state. It supports
the separation of a note from what it is about, including revision/segment selectors.
It is an interchange reference, not a requirement to use JSON-LD as the native store,
nor a permission system.

Coverage gaps: Yuque's official help URL returned HTTP 403 and the attempted Anytype
documentation URL was inaccessible. No claims about their current private/public
semantics are used. The survey inspected no account-only UI, mobile behavior or paid
plan controls. Chinese-language coverage is strongest for SiYuan's source/API and the
Lark permission excerpt; Wolai is a discovery-level reference only. These gaps matter
for later interface design, but do not overturn the model decisions supported by the
other sources. Product documentation is not licensed implementation source; it was
used as behavioral evidence without copying text or interface assets.

## Source inspection at pinned revisions

### BookStack: resolving an include is a permission-aware read

Repository [BookStackApp/BookStack](https://github.com/BookStackApp/BookStack), inspected
revision `0b6b667e0d84ebb3406de6de9fadbf4230c29c0b`. The retrieved
[LICENSE](https://github.com/BookStackApp/BookStack/blob/0b6b667e0d84ebb3406de6de9fadbf4230c29c0b/LICENSE)
is MIT. No source was copied or adapted.

[PageContent.php](https://github.com/BookStackApp/BookStack/blob/0b6b667e0d84ebb3406de6de9fadbf4230c29c0b/app/Entities/Tools/PageContent.php)
constructs a content provider for includes, resolves each page through
`findVisibleById`, and stops repeated include parsing after three passes.
[PageIncludeParser.php](https://github.com/BookStackApp/BookStack/blob/0b6b667e0d84ebb3406de6de9fadbf4230c29c0b/app/Entities/Tools/PageIncludeParser.php)
handles DOM placement independently of that content provider. This is direct source
evidence for separating composition from source authorization and for bounding nested
rendering. It does not prove that three passes bound every possible byte volume or
number of source queries; REZICS also needs per-page reference and response-byte caps.

### SiYuan: reference indexes are a separate read structure

Repository [siyuan-note/siyuan](https://github.com/siyuan-note/siyuan), inspected revision
`be17ed1e0510bb6371cb8a162e16898a697fa118`. The retrieved
[LICENSE](https://github.com/siyuan-note/siyuan/blob/be17ed1e0510bb6371cb8a162e16898a697fa118/LICENSE)
is AGPL v3, and the inspected files declare `AGPL-3.0-or-later`. This investigation is
behavior/source reading only; no implementation, comment or test was copied/adapted.

[backlink_ref_defs.go](https://github.com/siyuan-note/siyuan/blob/be17ed1e0510bb6371cb8a162e16898a697fa118/kernel/sql/backlink_ref_defs.go)
batches selected block IDs and reads reference pairs in a selected notebook database.
[backlink_reference.go](https://github.com/siyuan-note/siyuan/blob/be17ed1e0510bb6371cb8a162e16898a697fa118/kernel/model/backlink_reference.go)
distinguishes reference-only source blocks from surrounding useful content for display.
These observations support a dedicated inverse reference projection and deliberate
backlink context. They do not establish multi-user ACL isolation or a global graph
query bound. Neither repository was built or executed.

## Convergence and disagreement

Stable resource references, multiple placements, explicit publication and contextual
navigation recur across the survey. Sharing rules differ materially: Capacities can
select referenced objects recursively; Tana offers explicit reference visibility;
BookStack checks the current viewer; World Anvil has reusable selective secrets.
REZICS should choose explicit publication. Publishing a character essay must neither
publish linked research nor reveal that a private character arc exists.

Hierarchy also differs: Trilium has multi-parent notes, Scrivener a Binder, and
Capacities discourages deeply nested collections. A tree of occurrences over independent
documents plus ordinary references supports both ordered writing and reusable knowledge.
Database products add calculation, but a table appearance does not establish safe
query/dependency maintenance. These require separate native capability and cost proof.
