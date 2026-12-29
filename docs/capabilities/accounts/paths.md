# Paths

An editor can ship a plugin catalog without reserving a public name. Its configuration holds a service
endpoint and a stable namespace ID. Resolving `aurora/format` inside that namespace returns the plugin
identifier the editor understands. A second catalog can use the same name. Switching catalogs requires
an explicit choice.

## How names resolve

One namespace owns an exact mapping from each normalized local path to one
[Resource](../../architecture/scale.md#resource-identity). A Resource can have many names in the same namespace
and in other namespaces. Keep stable identities in stored references. Use paths for discovery and links.

A Namespace is itself a Resource. Create it with a title, naming policy and visibility. Naming it in
Root is an independent operation. An application with the ID already knows where to start.

| Requested address | First lookup | Second lookup |
| --- | --- | --- |
| ID of the editor catalog plus `aurora/format` | Exact local name in that catalog | None |
| `@aurora` or `u/aurora` | [Account handle](identity.md#handles) | None |
| `r/aurora` | Realm address | None |
| `npm` | Root name of a Namespace | None |
| `npm/@aurora/ui` | Root name `npm` | Exact npm key `aurora/ui` |
| `space/aurora/guides/setup` | Root name `space/aurora` of a Zone | Published page `guides/setup` |
| `z/aurora` | Root name `z/aurora` of a Zone | None |

The last two examples use independent Zone names. A Zone can hold either spelling, or both. The same
letters in different rows imply no common owner. Account and Realm allocators retain their own current
name, forwarding and reservation rules. Only the allocating owner can change those names.

A public address starts at the built-in Root. The grammar selects a single first segment for a Namespace
and exactly two segments for `u`, `r`, `z` or `space`. Only a primary Root name of a Namespace or Zone
can take a suffix. The complete suffix is one local key. Neither the existence of an intermediate name
nor its target changes the boundary. A local name that points to a Namespace returns its identity and
ends the request. There is no recursive walk, longest-prefix match or fallback to another source.

Each target's first binding in a namespace is primary. An alias points directly at the same target.
Promoting an alias changes which name accepts suffixes in Root. Rename retires the old spelling in the
same transaction. To keep an old link to a resource, claim a second name and promote it. Only the exact
old name survives as an alias. Retire remaining aliases or promote one before retiring a primary name.
Retired Path names can be reclaimed only for their original target with a higher revision.

## Compare names for one destination

A reader following `npm/aurora/ui-legacy` needs to know which catalog supplied the plugin and whether
this spelling is primary. Keep the requested address and copy action together. Show the binding's
actual status even when the primary name falls outside the page. A Root alias names the namespace
itself. Links to its children use the namespace ID and local key, since appending a suffix to the
alias would fail.

On a plugin or Launcher package, **Names and aliases** opens the signed-in Paths workspace with the
binding's namespace, family and target ID. Two catalogs can have the same title and plugin code.
Starting at the inventory would force a second choice and can miss a catalog shared with the reader.
Use the existing target lookup in that namespace. Show the destination once above the matching names
and apply a prefix within that set. Each continuation reads one more bounded page. A short page
cannot establish that another alias is absent.

On Back, use the freshly admitted page. Restore focus only for the same visit, viewer and binding.
Matching a target alone could focus the primary instead of the alias. Remember one link and its
position per workspace and per directory in the current router. This lets a reader step back from
a child to the directory, then to its Root alias. Search only the returned rows. A missing binding
does not trigger reads of earlier windows.

### Evidence behind this choice

- [GitLab namespaces](https://docs.gitlab.com/user/namespace/) permit the same project name in
  different groups. [Repository path changes](https://docs.gitlab.com/user/project/repository/#repository-path-changes)
  can redirect descendants until someone reclaims the old path. Keep the scope visible here, but
  never infer a subtree redirect from an exact alias.
- WordPress [checks hierarchical slugs](https://developer.wordpress.org/reference/functions/wp_unique_post_slug/)
  within a parent and can append a number on collision. Its [old slug redirect](https://developer.wordpress.org/reference/functions/wp_old_slug_redirect/)
  starts from a missing request, excludes hierarchical types and obtains a permalink by post ID.
  REZICS can use the resolved identity immediately. Guessing a suffix, following a retired spelling
  or replacing a live alias with a redirect would change the requested name.

These comparisons use the published documentation and WordPress function source. The focus and
return behavior is a REZICS design choice.

## Manage a catalog

Open **Settings → Paths** or `/my/paths`. Choose a personal account or open Paths from the organization
you manage. Create a namespace, then add local names. Share the namespace ID with a client or another
editor. A reader can open an existing namespace by ID. Add a public address only when people need a
name for the catalog itself. The Web application also supports `/p/<address>` for names that overlap
application routes, and `/p?namespaceId=<id>&path=<local-name>` for direct links.

An active Account can own many namespaces. Current organization owners manage the organization's
namespaces. Each namespace admits up to 16 explicit reader or editor grants to Accounts. A grant to an
organization includes its current members. Grant the owning organization editor access in two catalogs
to share editors across both. Grant it reader access in one to keep writes separate. Removing a member
withdraws that grant's effect on the next request. Multiple grants give the strongest applicable role.

Under **Title and access**, use **Add member** to look up an exact handle or account ID. Check the
returned name, handle and organization status before saving. The selected account stays fixed through
role changes and retries. Owner views read public names in one optional batch for the disclosed grants
and owner. A missing name leaves the grant and its copyable reference available. Remove the grant
explicitly to withdraw access.

From a resource's More menu, Paths carries the selected resource into the namespace. For a new local
name, find a Subject by title, link or ID, or look up an Account by exact handle or ID. A host-specific
plugin identifier still comes from the host catalog.

| Role | Actions |
| --- | --- |
| Reader | Resolve visible targets, browse names and find other names for a Resource |
| Editor | Reader actions plus claim, rename, promote and retire local names |
| Owner | Editor actions plus change the title, visibility, grants and Root names |

Only owners see the full grant list or browse an owner's namespace inventory. Public namespaces admit
anonymous readers. Private namespaces require current authority even through a public address. A Zone
owner also needs configure permission to manage its Root names. Edit Zone page routes and aliases in the
[Zone editor](../zones/README.md). A page ID stays local to its Zone. External bindings store both IDs so the page
can move without breaking the binding. Page resolution uses the current published configuration,
including disclosure and takedown rules. To resolve an authored page route without a public Zone
name, pass `{ namespaceKind: 'zone', namespaceId: zoneId, path: 'guides/setup' }` to the same resolver.
A Zone page binding returns this selector. Only the Zone editor can change the authored route.
For a direct Zone visit use the Zone ID and its ordinary home reader. The page resolver returns the
current Zone title from the same admitted row, using its public labels and primary-language policy.
A withheld title stays unavailable. A hidden page has no binding in either direction.

In Web, a pasted public address uses the native resolver. An explicit namespace parameter identifies
the directory itself. Only the chosen family, exact target and any required parent Zone reach a claim.
A selected resource can have no bindings yet. In that case one bounded owner read can supply its label
without granting any authority. The Zone page selector offers only pages still present in the visible
navigation of the configuration returned for that viewer. Changing the resource, Zone or address
retires the previous candidate. A retry keeps the same command key only for the identical command.

### Naming policies

Choose the policy at creation. Changing equivalence rules later could merge independent names.

- `exact` preserves case and normalizes Unicode to NFC.
- `folded` also lowercases the key and normalizes the result to NFC.
- `npm` accepts one lowercase package component or two lowercase components for a scoped package.
  `@aurora/ui` and `aurora/ui` collide. The npm spelling including the scope marker fits 214 characters.

Local keys allow at most 16 components and 512 UTF-8 bytes. Use letters, marks, numbers, dots, hyphens,
underscores and tildes. Empty components, traversal, a standalone hyphen, backslashes and embedded URL
escapes are invalid. Pass decoded text to the SDK. Root names use lowercase ASCII letters, digits and
internal hyphens, with up to 64 characters. Zone names also admit internal underscores. The Web
adapter reserves `p` and the four family prefixes have fixed meanings.

## Integrate a client

Use the [Path SDK](../../../packages/client/src/paths.ts) with a viewer's Kernel client. Keep the namespace
ID with the trusted source configuration. Each write takes an optional idempotency key. Persist one
key per intent and reuse it on transport retries.

```ts
import { paths, ROOT_NAMESPACE_ID, type KernelClient } from '@rezics/client';

async function provision(client: KernelClient) {
  const api = paths(client);
  const catalog = await api.create({ title: 'Editor plugins', policy: 'exact', visibility: 'private' });
  const target = { family: 'plugin', id: 'aurora.format' } as const;
  await api.claim({ namespaceId: catalog.id, path: 'aurora/format', target });
  const alias = await api.claim({ namespaceId: catalog.id, path: 'format', target });
  await api.setPrimary(alias);
  return catalog.id;
}

async function optionalEntrance(client: KernelClient, id: string, path: string) {
  return paths(client).claim({ namespaceId: ROOT_NAMESPACE_ID, path, target: { family: 'namespace', id } });
}

async function pluginId(client: KernelClient, namespaceId: string) {
  const { target } = await paths(client).resolve({ namespaceId, path: 'aurora/format' });
  if (target.family !== 'plugin') throw new Error('Unexpected plugin target');
  return target.id;
}
```

An opaque plugin ID belongs to the selected host catalog. The host interprets it. A Launcher package uses
the native `launcher-package` family. A client must verify the expected family and continue through its
own [release selection and artifact checks](../../../packages/distribution/SOLVER.md). Resolving a name has
no installation, code execution or download side effects. A named resource retains its own authorization.
Binding a visible resource creates a link in the selected catalog and conveys no endorsement.

### HTTP contract

| Method and path | Selection |
| --- | --- |
| `GET /v1/paths/resolve` | Supply `path` alone for public syntax. Add `namespaceId` for one exact lookup, including when selecting Root directly. |
| `GET /v1/paths/namespace` | Supply `id` for the namespace and current role. |
| `GET /v1/paths/namespaces` | Own inventory, or supply the managed organization's `ownerId`. |
| `GET /v1/paths/bindings` | Supply `namespaceId`, optional `prefix` and optional target `family`, `id` and page `zoneId`. Root requires a target. |
| `POST /v1/paths/commands` | Send `create`, `update`, `claim`, `rename`, `primary` or `retire` with a quoted Idempotency-Key. |

Signed private reads require `path:read`. Writes also require `path:write`. Each native resource can
require additional scopes. Visibility is checked on the current resource before returning its title or
destination. Missing and concealed targets return 404. A conflicting binding or stale namespace version
or binding revision returns 409. Refresh before issuing a new intent. Command receipts retain only an ID
and version or revision. Replays check current authority.

An inventory page reads at most 20 entries plus a continuation probe. Binding pages read at most 20
candidates plus a probe and, for a target filter, a separate primary lookup on the first page. A prefix
only filters an indexed range. Hidden entries can yield short or empty pages. Follow `next` in `after`
until null. Cursors bind the viewer and filters. Reverse lookup stays within one namespace. Root reverse
lookup covers managed Namespace and Zone addresses and reports `canEdit`. It never scans all catalogs.

A namespace and its local bindings share a write home. Each mutation locks that namespace. Root has its
own fixed home. Changes to Account or Realm names and published Zone pages remain with their native
owners. The service checks the selected bindings again after an external resource read. Changes to the
target's visibility take effect independently of the binding's lifetime.
