# Realms and Zones in Storybook

Check direct and named addresses, membership and scoped Subject views. [Coverage map](README.md)

## Realm rules

| Decision | Viewer | Story |
| --- | --- | --- |
| Publish a rules post and decide whether to attach it to the Realm. | Realm manager | apps/web/src/stories/realms/membership/realm-rules-authoring.stories.tsx#PublicationPreview |

## Realm detail

The Realm entry resolves the Realm and redirects to its verified public address when one is configured.
Readers Across Languages exercises the public and signed-in home, Categories, Catalogue and a discussion visit.

| Route | State | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/realms/$id.tsx | open the public home | anonymous | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Guest |
| apps/web/src/routes/realms/$id.tsx | open home actions | signed in | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Home |
| apps/web/src/routes/realms/$id.tsx | check the welcome guide and discussion notifications | member | apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#Member |
| apps/web/src/routes/realms/$id.tsx | populated | suspended | missing |
| apps/web/src/routes/realms/$id.tsx | empty | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | long content | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | preparing / unavailable | anonymous, member, suspended | missing |
| apps/web/src/routes/realms/$id.tsx | error | anonymous, member, suspended | missing |

## Realm directory

Use `/realms/directory` for public discovery. The [private membership list](#my-realms) lives at `/realms`.

| Decision | Viewer | Story |
| --- | --- | --- |
| Distinguish same-name reading groups by address or ID before posting. | signed in | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#SameName |
| Browse the last Realm on a full page. | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#LargeDirectory |
| Distinguish an empty Trending list from a closed directory. | anonymous | apps/web/src/stories/zones/discovery/realms.stories.tsx#TrendingEmpty, apps/web/src/stories/zones/discovery/realms.stories.tsx#Closed |

## My Realms

| Route | State | Viewer | Desktop | Phone |
| --- | --- | --- | --- | --- |
| apps/web/src/routes/realms/index.tsx | private page access | anonymous, suspended | missing | missing |
| apps/web/src/routes/realms/index.tsx | populated | member | apps/web/src/stories/realms/your-realms/realms.stories.tsx#SignedIn | apps/web/src/stories/realms/your-realms/realms.stories.tsx#AccountMenuNavigation |
| apps/web/src/routes/realms/index.tsx | preparing or failed on entry | member | missing | missing |

For the list region use `apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#FinalEmpty`,
`apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#LongTextWithContinuation`
and `apps/web/src/stories/realms/your-realms/my-realms-continuation-interface.stories.tsx#Unavailable`.
For a sparse page with a next link use `apps/web/src/stories/realms/your-realms/my-realms-current-entry.stories.tsx#RoutedSparseContinuation`.

## Realm by address

The public reading journey in `apps/web/src/stories/realms/readers-across-languages/readers-across-languages.stories.tsx#BrowseFromHome`
opens Categories from the discussion list, chooses Publications in the Reading menu and returns through the
Realm name. `Guest` opens the named destination after an ID entry and shows a three-row preview of five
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
| apps/web/src/routes/realms/by-address/$address.tsx | open an old address that no longer resolves | anonymous | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#SavedAddress | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#SavedAddress |
| apps/web/src/routes/realms/by-address/$address.tsx | open an old address that no longer resolves | member | missing | missing |

| Decision | Viewer | Story |
| --- | --- | --- |
| Compare the saved `r/fox-east` link with the separate public group `r/fox-west`. | anonymous | apps/web/src/stories/realms/readers-across-languages/reading-groups.stories.tsx#PublicNamesake |
| Check membership before a first reply. Follow the reply and return in apps/web/src/stories/realms/membership/realm-join.stories.tsx#CheckAndReply. | signed in | apps/web/src/stories/realms/membership/realm-join.stories.tsx#AwaitingMembership |
| Retry a join with no acknowledgement. | signed in | apps/web/src/stories/realms/membership/realm-join.stories.tsx#MissingAcknowledgement |
| Load more Works, choose Lin Yu’s novel and [compare the two readings](subjects.md#realm-readings). | anonymous | apps/web/src/stories/realms/reading-room/reading-room.stories.tsx#FromWorks |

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
