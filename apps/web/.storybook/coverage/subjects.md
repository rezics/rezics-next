# Subjects and sources in Storybook

Check overview, individual sources, alternate views and relations. [Coverage map](README.md)

## Subject Sources visit

The Upstream updates region on the Global Subject Sources route is covered by the illustrative
`apps/web/src/stories/subjects/sources/upstream-updates.stories.tsx` exports `RecentReports`, `ContributorFormOpen`
and `UnavailableRead`. The stories use the same disclosure, contributor form and retry controls at desktop and
phone widths. The [Imports acceptance inventory](../../../../docs/areas/imports.capabilities.md#on-demand-contribution-acceptance)
links the installed Web and native checks.

## Subject by ID

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | Library Collection menu open | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Subject by ID and slug

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Library Collection menu open | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#CollectionMenuOpen |
| apps/web/src/routes/subjects/$id_.$slug.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Named Subject view

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | anonymous | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | member | apps/web/src/stories/subjects/subject-page/subject.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.$view.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Relations by ID and slug

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | member | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.$slug_.relations.tsx | cover viewer | member or visitor as applicable | missing | missing |

## Relations by ID

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | anonymous | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedOut | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | member | apps/web/src/stories/subjects/relationships/subject-relations.stories.tsx#SignedIn | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section populated | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section empty | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | overview section closed by a gate | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers hidden | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | spoilers shown | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | view tab | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | Realm context | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | merged subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | redirected subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | agent subject | member or visitor as applicable | missing | missing |
| apps/web/src/routes/subjects/$id_.relations.tsx | cover viewer | member or visitor as applicable | missing | missing |
