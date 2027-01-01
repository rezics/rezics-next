# Following kind navigation

The final link in a signed-in [source group](../../../../../docs/capabilities/community/feeds.md#sidebar-source-groups) opens its complete personal list. All Zones and All Realms start at
`/{locale}/library/following?kind=…`. Each starts on Following. Browse opens the configured public
directory for Zones or Realms, defaulting to `/zones` and `/realms/directory`. The People and
Organizations filters inside Following share Browse accounts in Search. The [Channels feed](../../../../../docs/capabilities/community/feeds.md#personal-feeds)
combines their authored activity. Subjects open Browse by type. Collections open the public Collection
directory. Browse links carry no private cursor, names or local search text.

Pages open the [publisher list](../following-reading/README.md#following-a-page) at
`/{locale}/library/following?kind=page`. When the list has entries, **Manage Page subscriptions**
opens the reader's Page subscriptions at `/{locale}/my/pages#following`.

Zone creation opens the signed-in creator. Realm, Subject and Collection creation also require the
current viewer's `realm.create`, `subject.create` or `collection.create` operation respectively. Each
destination checks its own permissions. Readers can switch kinds or browse even on an empty page.

## Reading a kind

The URL accepts the following selectors. Omission means all. Unknown or malformed values are invalid.

| URL `kind` | Native `GET /v1/follows` selector |
| --- | --- |
| `all` | Omit both selectors |
| `actor` | `targetType=subject&accountKind=actor` |
| `organization` | `targetType=subject&accountKind=organization` |
| `subject`, `collection`, `realm`, `zone`, `page`, `realm_category` | Pass the kind as `targetType` |

Commerce selects the population before paging. Every read, continuation, same-address retry and stale
cursor restart carries the same selector. The response supplies at most twenty FULL rows in native
order, with the usual disclosure and action rules. Failed reads remain unavailable. Only a successful
native read can establish an empty population. [Local search and ordering](../following-reading/README.md#finding-and-saving-a-follow)
operate on this page alone.

Kind links start without a cursor. Browser history retains the kind and opaque cursor together.
Changing the address retires inspection and late row callbacks. Previous, Next, First and kind changes
commit after an exact current-viewer read. Movement waits for any unsettled removal.

The browser retains up to eight predecessor cursors of 2,048 JavaScript code units each, the current
and one staged cursor and kind, two opaque source identity tokens and one FULL page. Visit markers
are numbers. The predecessor stack stores no rows or destinations.

The site shell keeps the same visit when only the kind or cursor changes. A server read can seed
a direct request. In-app movement uses the current browser read. Previous replaces First when both
would reach the same address. A sparse window with a continuation keeps the reader in the list.
An empty final window offers the kind's discovery links where available. Pages have no public
directory. Their subscription link appears only after a populated list. A single result can be searched and needs no sorting.

Following and record management show every kind in a wrapping navigation row. The page heading
identifies the task, the current link identifies the filter and the visibility action opens the
management view. The [routed example](https://storybook.rezics.dev/?path=/story/pages-library-following-kind-navigation--previous-available)
uses real kind and cursor links with fictional reads.
