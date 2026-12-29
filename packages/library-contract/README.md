# Library contract

[REZICS Library](../../docs/products/applications/library.md) gives a project, game or
other resource a stable identity. The [architecture](../../docs/architecture/library.md)
defines ownership. The [host](../library-core/README.md) resolves that identity on one device.

## Address a component

Use a [reference](src/types.ts) to carry the scope, resource ID, optional target ID and
optional revision through a task. A link to a personal resource resolves under the
signed-in viewer. An organization reference still requires current membership. A
`rezics-library://device/resources` address is for pasting into Library on the same
profile. It never uses the public Web route. The link conveys no grants or instructions
to run software. [Parsing](src/links.ts) rejects additional fields and repeated keys.

```ts
import { libraryLink, newLibraryId } from '@rezics/library-contract';

const id = newLibraryId();
const web = { id: newLibraryId(), name: 'Web', kind: 'folder' as const,
  repositoryId, relativePath: 'apps/web' };
const command = {
  scope: 'personal' as const, id, commandId: newLibraryId(), expectedRevision: 0,
  draft: { kind: 'project' as const, name: 'REZICS Next', targets: [web] },
};
const { revision } = await reader.save(command);
const task = libraryLink({ scope: command.scope, resourceId: id, targetId: web.id, revision });
```

Here `reader` is an authorized [client](../client/src/library-resources.ts) and
`repositoryId` names an existing repository in the same scope. Keep the original
command for retry. Create with revision zero. Replace the complete definition against
its current revision. Retire with a null draft. New instructions need new command IDs.
The reader can return an earlier receipt on replay. Read the current definition before
attempting another change.

Use `prepareLibraryCopy(source, from, to)` once when choosing a destination for a copy.
It retains a component's relative path for review and drops its source repository reference.
Select a destination repository or remove the path before submitting. Save the new definition
with revision zero. Reuse its IDs and command on retry. Follow the
[identity rules](../../docs/architecture/library.md#one-authority-per-fact) for offline promotion.

Use `reader.find({ scope: command.scope, repositoryId })` to list resources that reference
this repository. Keep following `next` even when a text filter returns an empty page.
The result includes every matching component within each definition. A folder lookup
belongs to the [device binding service](../library-core/src/bindings/README.md).

## Read a complete selection

Use `find` with a single authorized scope. Continue with the same query while
`next` is present, including when a page has no matches. A definition edit can
invalidate a continuation. Start again on a stale cursor. Reopen a pinned target only
when the resource, target and revision still match. Do not turn a rejected source into
an empty page.

[Validation](src/portable.ts) bounds a definition at 64 targets and 32 distinct tags.
Only file and folder targets can project a component. Repository roots are unique
within a repository definition. A link or Roblox page carries an HTTPS destination.
An installed game, tool, Minecraft environment or world uses a
[separate device selection](src/bindings.ts). The [desktop adapter](src/desktop-api.ts)
adds device choices, an optional account directory, native selection and opening.

On the [desktop shelf](../../docs/architecture/library.md#one-desktop-shelf), use
`api.shelf(query)` for one authorized source. Pass `{ scope, resourceId }` for a specific
workspace member. A page returns up to 12 definitions and
[device hints](../library-core/src/bindings/README.md#desktop-shelf) in `items`.
Continue with `next` just as for `find`. Keep these hints on this device.
