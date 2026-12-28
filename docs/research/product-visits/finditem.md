# Can I find the same Vault item again?

[Current contract](../../../apps/vault/items.md#organize-a-vault)

**Use the displayed Item reference to return to a particular result in the
open vault.** Two imported logins can have the same name, account, host and
folder. A person who compared them yesterday should be able to reopen the
right one today without inspecting either password.

## What other local searches accept

I read the public manuals and these versions of the search implementations.
I did not run either product against an account or database.

- [Bitwarden’s search guide](https://bitwarden.com/help/searching-vault/)
  includes item IDs in basic search and documents an eight-character
  `shortid` for advanced search. The [basic search implementation](https://github.com/bitwarden/clients/blob/6fdd01bf2bdcee11012e77942ebdff66062b3296/libs/common/src/vault/services/search.service.ts#L108-L156)
  accepts a term of at least eight characters at the beginning of an ID.
  Every term must match, so a name can narrow an ID lookup. This file is
  under the repository’s [GPL v3 default](https://github.com/bitwarden/clients/blob/6fdd01bf2bdcee11012e77942ebdff66062b3296/LICENSE.txt).
  An index of only the first eight characters would lose the difference
  between the two examples below.
- The [KeePassXC guide](https://keepassxc.org/docs/KeePassXC_UserGuide#_search)
  distinguishes ordinary text from a query limited to a field. In
  [KeePassXC 2.7.10](https://github.com/keepassxreboot/keepassxc/blob/2.7.10/src/core/EntrySearcher.cpp#L224-L263),
  the parser also recognizes `uuid` and matches that field against the
  hexadecimal entry identifier ([GPL v2 or v3](https://github.com/keepassxreboot/keepassxc/blob/2.7.10/COPYING)).
  A field limit helps if the reference also occurs in another item's title.
  Use the **Item** label already on the Vault row for that purpose. It
  requires no query builder or additional fields in the local text index.

## Follow a reference through the list

In the synthetic [Same login in different folders](../../../apps/vault/src/stories/folders.stories.tsx)
example, search **All items** for `client`. The Department folder and the
archive host distinguish two results. The remaining pair share North Quay
Studio. Both start with `0000001f`. Before the change, entering either
displayed reference in this list produced an empty result.

Enter `0000001f` to see both choices. Enter `Item 0000001f-15cf` to keep the
second. The identifying characters stay beside the title through details,
**Organize** and cancellation. On a phone **Back to items** returns to
the row. On desktop the selection and details stay side by side. Opening a
result is always a separate choice. In the two-page notes example,
`00000234` finds **Quarterly filing 52** even from the first page.

The [list query](../../../apps/vault/src/folders.ts) evaluates the current
view and saved criteria before paging. A bare prefix also permits ordinary
text matches. Only item ID matches contribute to the ambiguity message.
The [list and detail selection](../../../apps/vault/src/browse.tsx) use the same
reference. No extra record read is needed to compare rows.

## When to change course

Suppose **Notes** is selected when you enter the login reference. No login
should appear. Choose **All types** to repeat the same search across types.
**Clear search** keeps the type and removes the query. The same limit applies
inside a folder. A reference cannot change folders, open another vault or
bring back a deleted item.

If another import makes both IDs start with `0000001f-15cf`, yesterday’s
short reference no longer identifies one item. Stop before organizing either
one. Compare a longer **Item ID** from **Version details** if available.
For an ongoing handoff that requires a stable identity, keep the full item
ID and its vault context. A short prefix alone cannot support that decision.
