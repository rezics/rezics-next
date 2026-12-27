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

## Find the primary name

When two names open the same plugin, check the namespace and plugin code. The address you
opened may be an **Alias**. Copying the link keeps that spelling. To find the primary name,
choose **Names and aliases** on the plugin or Launcher package page. Sign in if asked.
Filter by the start of a local name, leaving out the public namespace prefix. **Clear** removes
the prefix. **Clear filters** shows the whole namespace. When you open a result, **Back**
returns to that spelling if it is still available.

## Set up a catalogue of names

Open **Settings** and choose **Paths**, or open Paths from an
[organization](organizations.md) you manage. Create a namespace, choose its visibility and
decide whether uppercase and lowercase letters should count as different. These matching rules are fixed at creation.
Two namespaces can have the same title. Check their visibility and naming rules before choosing.
To open a namespace
from a shared link, paste its public address or its Paths link and check the result. You can also
paste an exact namespace ID. The code beside the naming rules on the namespace page copies that ID
for an app without requiring a public name.

Open **Paths** from the resource’s menu to carry it into the editor. From a namespace, choose
**Add name** and pick a destination. Search for a Subject or account, choose a Realm or Collection,
or paste a link to a discussion, Post or conversation. A specific reply needs its own link. For
a Zone page, choose a Zone and then its page, or paste the page link. Check the site and route
together. A plugin uses the exact name assigned by its host catalogue. Enter the local name and
choose **Add name** to save it.

Readers can look up names. Editors can also add, rename and retire them. Owners
control visibility, permissions and public names.

## Keep an old link working

For a resource in your namespace, add the new name as an alias and make it primary.
The old name still opens that resource. A direct rename retires the old spelling.
If you change the public name of a namespace or Zone, check links to pages beneath
it separately. Only the primary name accepts a suffix.

Change a handle in [Account](accounts.md) and a page address in the Zone editor.
Custom namespace management is in development, with no confirmed public release date.
