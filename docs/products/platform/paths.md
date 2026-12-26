---
title: "Paths"
description: "Give a project, catalogue or Zone a short address and manage the names your team can use."
---

A path is a name for something in REZICS. A **namespace** is a set of names managed together.
Two plugin catalogues can each use `aurora/format` for different plugins. The catalogue
you choose determines which one opens.

## Read an address

| Example | Where it leads |
| --- | --- |
| `@aurora` or `u/aurora` | The account with that handle. |
| `r/aurora` | The Realm with that address. |
| `z/aurora` | A Zone with this public name. |
| `space/aurora/guides/setup` | A published page in the Zone named `space/aurora`. |

Matching words across these addresses say nothing about who owns them. A public link to
a restricted resource still requires access.

## Manage names

Open **Settings** and choose **Paths**, or open Paths from an
[organization](organizations.md) you manage. Create a namespace, choose its visibility and
decide whether uppercase and lowercase letters should count as different. Add a local name
for the resource. You can share the namespace ID with an app without claiming a public name.

Readers can look up names. Editors can add, rename and retire them. Owners also control
visibility and permissions. To keep an old name working, add the new name as an alias and
make it primary. A direct rename retires the old spelling.

Change an [account handle](accounts.md) in Account and edit a [Zone](../knowledge/zones.md)
page address in the Zone editor. Custom namespace management is in development and has no
confirmed first public release date.
