# Realms and Zones in Storybook

Check direct and named addresses, membership and scoped Subject views. [Coverage map](README.md)

## Realm detail

The Realm entry resolves the Realm and redirects to its verified public address when one is configured.
Readers Across Languages exercises the public and signed-in home, Categories, Catalogue and a discussion visit.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/$id.tsx | populated | anonymous | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Home |
| apps/web/src/routes/realms/$id.tsx | populated | member | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Member |
| apps/web/src/routes/realms/$id.tsx | populated | suspended | missing |
| apps/web/src/routes/realms/$id.tsx | empty | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | long content | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | error | anonymous, member, suspended | missing |

## Realm directory

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/realms/index.tsx | populated | anonymous, suspended | missing | missing |
| apps/web/src/routes/realms/index.tsx | populated | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#SignedIn | apps/web/src/stories/realms/your-realms/realms.stories.tsx#AccountMenuNavigation |
| apps/web/src/routes/realms/index.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/index.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/index.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/index.tsx | error | anonymous, member, suspended | missing | missing |

## Realm by address

The public reading journey in `apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#BrowseFromHome`
opens Categories from the discussion list, chooses Publications in the Reading menu and returns through the
Realm name. `Home` checks the same named destination after an ID entry and the three-row preview of five
illustrative discussions from `apps/web/src/kernel/fake/realm-home-interface.ts`. The publication preview uses
the recorded Subject from that fixture.

Appearance management uses `apps/web/src/stories/realms/appearance/realm-presentation-page.stories.tsx#Management` and
`apps/web/src/stories/realms/appearance/realm-presentation-page.stories.tsx#ManagementInteractions`. Both enter the production route
with the configured native owner responses. The latter covers keyboard rules selection, canceling a clear and
refreshing current ownership. Browser interactions and phone/desktop visual review in both themes remain pending;
these exports do not establish those coverage cells or native authorization acceptance.

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/realms/by-address/$address.tsx | populated | anonymous | apps/web/src/stories/community/spaces/space-home.stories.tsx#ByAddress | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | populated | member | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Member | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Member |
| apps/web/src/routes/realms/by-address/$address.tsx | populated | suspended | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | empty | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | long content | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | preparing / unavailable | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | error | anonymous, member, suspended | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | member | member or visitor as applicable | missing | missing |
| apps/web/src/routes/realms/by-address/$address.tsx | visitor | member or visitor as applicable | missing | missing |

## Zone detail

Zone page stories currently use the explicitly contract-shaped `src/zones/static-fakes.ts` pages, with the existing
`subject.json` recording for their global subject link. They preserve the static/source exposure boundary and do not
certify native authorization. The native fixture retains its real response capture for subsequent recording adoption.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id.tsx | Zone home | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#Home |
| apps/web/src/routes/zones/$id.tsx | private or missing Zone | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#UnknownZone |
| apps/web/src/routes/zones/$id.tsx | private owner page | owner | apps/web/src/stories/zones/reader/zone.stories.tsx#PrivateOwner |
| apps/web/src/routes/zones/$id.tsx | read unavailable (503) | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#Unavailable |

## Zone subpage

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.$.tsx | configured static page | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#Subject |
| apps/web/src/routes/zones/$id_.$.tsx | unknown configured page | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#Preparing |
| apps/web/src/routes/zones/$id_.$.tsx | read unavailable (503) | reader | apps/web/src/stories/zones/reader/zone.stories.tsx#Unavailable |

## Subject in a Zone

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId.tsx | direct source route closed | reader | missing |

## Subject view in a Zone

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/zones/$id_.subjects.$subjectId_.$view.tsx | direct source route closed | reader | missing |
