---
title: "Paths"
description: "Give a resource a short address, share naming duties and keep a previous link working."
---

A Path gives something in REZICS a name people can use. A **namespace** is a set
of names managed together. Two plugin catalogues can use `aurora/format` for
different plugins. The catalogue you choose determines which one opens. A single
plugin can also have several names that lead to the same resource.

## Read an address

| Example | Where it leads |
| --- | --- |
| `@aurora` or `u/aurora` | The [account](profiles.md) with that handle. |
| `r/aurora` | The [Realm](../community/realms.md) with that address. |
| `z/aurora` | A [Zone](../knowledge/zones.md) with this public name. |
| `space/aurora/guides/setup` | A published page in the Zone named `space/aurora`. |

Matching names imply no common owner. Even the two Zone names can lead to different
Zones. Sharing an address leaves the destination's access rules in place.

## Set up a catalogue of names

Open **Settings → Paths** or start from an [organization](organizations.md) you
manage. Create a namespace, choose its visibility and decide whether uppercase
and lowercase should count as different. Choose carefully because the matching
rules are fixed at creation. Add a local name for the resource. An app can use
the namespace ID directly, even if the catalogue has no public address.

Readers can look up names. Editors can also add, rename and retire them. Owners
control visibility, permissions and public names.

## Keep an old link working

For a resource in your namespace, add the new name as an alias and make it primary.
The old name still opens that resource. A direct rename retires the old spelling.
If you change the public name of a namespace or Zone, check links to pages beneath
it separately. Only the primary name accepts a suffix.

Change a handle in [Account](accounts.md) and a page address in the Zone editor.
Custom namespace management is in development, with no confirmed public release date.
