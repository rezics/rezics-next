# Discovery and evidence

Someone identifying a book, a person or a recording needs a stable record and a way to check it.
[First public search](../scope.md#public-systems) focuses on books, series and editions. A known
link or a type definition alone tells us little about general discovery.

| Product or task | Entry and outcome | Decision or limit |
| --- | --- | --- |
| [Catalogue and Subject pages](catalogue.md) | Open `/catalogue`. Follow a work to its edition, chapter, contributors, roles or related works. | [Identity and relationships](../../capabilities/catalogue/relationship-model.md) persist across different [views](../../capabilities/catalogue/subject-pages.md). |
| [Search and discovery](search.md) | Return to the same query, language, conditions and position after inspecting an entry. | Check the [source being searched](../../capabilities/search/README.md). Finding a list differs from [searching within it](../../capabilities/search/sources.md#search-within-one-collection). |
| [Books](../guides/books.md) | Choose a translation by language, credit, ISBN or chapter coverage. | [Book discovery](../../capabilities/catalogue/book-discovery.md) owns the selection. Hosted text requires a separate publication. |
| [Sources and imports](sources.md) | Inspect the source, fetch an eligible record and review a cited proposal. | [Import review](../../capabilities/catalogue/import-review.md) keeps source evidence distinct from editorial approval. [Providers](../../areas/imports.md) |
| [Wiki and corrections](wiki.md) | Create a missing person, correct a credit and find the decision later. | [Editing](../../capabilities/catalogue/catalogue-editing.md) checks the target and revision. A private draft can outlive a rejected change. |
| [Editorial contexts](../../capabilities/catalogue/context.md) | Compare a club’s selection with Global and coordinate editors. | Keep [catalogue definitions](../../../apps/web/src/routes/catalogue/definitions.tsx) and the facts selected for a context distinct. |
| [Index & Analytics](analytics.md) | Compare two releases at `/catalogue/compare`, trace a count or export the selected evidence. | [Analysis](../../capabilities/catalogue/entity-analysis.md) depends on the visible population and comparable units. |
| [Video works](../../capabilities/creation/video.md) | Find a trailer on its own or open it from a game. Compare external and hosted sources and follow its appearances. | [Watch evidence](../../../packages/definitions/docs/works.md#video-works) can identify an edit before hosting is available. |
| [Story discovery and routes](../../capabilities/catalogue/games.md#follow-a-walkthrough) | Compare endings, choose a route and return to the evidence for a decision. | Keep walkthrough observations separate from [local saves](../../capabilities/launcher/saves.md). |
| [Benchmarks](benchmarks.md) | Compare reported scores, inspect model answers, prepare a decision sheet, review an Arena or Judgment. | [Evaluation tools](../../areas/benchmarks.md) have separate access. A method or report can exist without execution. |
| [Cite](cite.md) | At `/cite`, select a written passage, a recording or a [video interval](cite.md#cite-a-video-passage), arrange citations and export a bibliography. | Keep the [reference target](../../capabilities/knowledge/references.md) through edits. |
| [Worlds and Atlas](atlas.md) | Open `/atlases` and return to a sheet, place and story time. | A [story map](../../capabilities/places/atlas.md) can describe a fictional place. |
| [Geo](geo.md) | Examine coordinates, annotate an area and revisit a subscription. | [Earth data](../../areas/geo.md) and scoped spatial reads are closed by default. |
| [Zones](zones.md) | Visit a named topic site, open a list and return to the selected occurrence. | [Configured pages](../../capabilities/zones/README.md#public-exposure-boundary) and source reads have separate admission. |

[Field-specific visits](../guides/README.md) · [Agent calls](../../architecture/agent-native.md#web-and-kernel) · [Catalogue acceptance](../../areas/semantic.md)
