# Resource identity and device bindings

[REZICS Library](../products/applications/library.md) joins authorized resources with
local capabilities. A reference names a destination. The receiving host decides whether
it can be opened and which local selection could serve it. This contract covers desktop,
Web, CLI and agent callers. Product targets below describe design and acceptance separately
from [release admission](../products/scope.md).

## One authority per fact

| Question | Owner and identity |
| --- | --- |
| What does the public work describe? | [Catalogue](../products/knowledge/catalogue.md) owns the Subject and its evidence. A public Subject remains usable directly. |
| What did a person or team define? | Library owns a typed resource in one scope, with stable resource and target IDs, a revision, optional Subject link and independently addressable parts. A resource can start offline. |
| Who saved or used it? | The reader's [personal records](../capabilities/library/records.md) and [lists](../capabilities/library/collections.md) retain their own identities. A shared project confers no personal status or ownership. |
| Where can it be used? | Each local host owns its profile, environment and bindings. Several bindings may serve one target. Several resources may refer to one directory. |
| What can happen here? | An authorized adapter resolves an action on the selected target. Launcher owns execution, installations, tools and [recovery](../capabilities/launcher/saves.md). Other adapters can open a folder or an official page. |

Follow the [resource model](scale.md#resource-identity). Keep private records out of public
search. A private annotation or source link cannot publish a Subject. A public correction
cannot silently merge projects or installations. Use one portable definition format across
local, personal and organization scopes. Saving an offline resource to the personal library
preserves its resource and target IDs with collision checks. Other copies receive independent
IDs. Recheck the source revision before copying. Choose a repository in the destination
or detach each component. Never look up the source's repository ID in the destination by
default. A reused UUID in another scope has no authority over a previous binding.

The account or organization owns the portable definition. Resolve organization access for
each read, command, continuation and replay. Drop inaccessible data and pending handles
on identity change. Never treat an unavailable source as an empty one. The account-only
[preference store](../../services/kernel/src/application-data/README.md) cannot grant shared
project access. Apply revision checks to concurrent edits and idempotent retries to writes.
Retire deleted identities so stale clients cannot restore a project or acquire a binding.

## One desktop shelf

The Library destination owns the workspace, search, sort, layout, selected item and
return position. Project each authorized window of definitions alongside local games
and tool shortcuts into the same list. A collection of installations can restrict that
list to its own members. A workspace rule selects kinds. A source filter selects whose
items to show. Device availability determines which actions make sense. Opening a
detail, reviewing a binding or inspecting an installation preserves the originating
list. Launcher contributes actions and game detail inside Library. Neither execution
nor portable definitions require a second home or a startup mode.

Keep installation, shortcut and scoped resource keys distinct. A reviewed link may
lead to a local copy. It never transfers its history, permissions or collection
membership to a namesake. Describe each action with its real effect. A provider
can offer play only when the exact installation can use its normal launch rules.
An installation requiring setup opens that decision. Selecting a world leads to
the corresponding save. Multiple targets or worktrees require an explicit choice
unless an authorized selection already identifies one.

Read device, personal and selected team windows independently. Keep a reachable
continuation for each even when every entry on the page fails a workspace filter.
Order those pages together with the current installation window. A new source page must
be visible even when every entry sorts after thousands of local installations.
For a multi-target item, show direct link hints from this device. A hint never establishes
current availability or grants access to a repository or parent directory.
Label counts and ordering by the records actually present. Never claim an exhaustive
total from a partial window. Failure in one source leaves the others usable. Opening
an external index is an explicit acquisition step. Searches there cannot populate
the home shelf without a save. Discard scoped windows, selections and pending actions
when their authority changes.

## Resource, target and binding

A shared destination includes the scope, stable resource ID and optional target ID. A live
destination follows the current definition. A pinned destination additionally requires its
recorded revision. An unavailable pin must fail explicitly. A reproducible build also needs
a source revision, dependency pins and any changed local inputs. A Git commit alone cannot
recover uncommitted edits. Human names, branch labels and filesystem paths never serve as
portable identities.

A repository resource can serve targets in several projects. A component records a repository
reference and a portable path relative to its root. Keep references in their granted scope.
Allow a direct folder binding at the component or derive it from a reviewed root. A missing
component cannot fall back to the parent. A narrower selection cannot authorize a wider root.
Plain folders and files need no marker. A game's official HTTPS destination can work without
any files. A Minecraft world and its environment remain separate selections even when one
instance contains several worlds. Keep [portable game profiles](../capabilities/launcher/game-profiles.md)
and local installation history independent of a work's public identity.

Store the binding ID, local location, expected object identity, source evidence and preferences
under the receiving profile. Scope them to the current principal and environment. Paths,
executable arguments, credentials, discovery evidence and tool grants stay off shared records.
Keep working trees distinct from their repository. A task's explicit selection takes precedence.
If lost, stop there. A verified current context or explicit device preference can distinguish
other choices. Without a selection, a verified direct component link is sufficient when
every inherited copy is missing or points to that same location. A replaced or inaccessible
checkout and an unexamined page leave the choice unresolved. Ask on unresolved ambiguity.
A directory name, remote, branch, commit or copied
marker alone cannot establish continuity. Recheck root and child containment, replacement,
revision, authority and any checkout constraint at use. Preserve the original association on
a failed repair. Unlinking changes no files.

## Complete the operation

1. Find an authorized resource and its available targets, or identify all authorized matches
   from a locally offered folder. Preserve references across navigation and return.
2. Discover candidates within approved roots. Keep observation separate from acceptance.
   Match each selected location against the target's address and object identity. A verified
   direct or inherited link is selectable immediately. A known object at a new address is
   evidence for a move. A new object at the old address is evidence of a replacement. Show
   both addresses for repair. Require review before changing the saved association.
3. Plan binding edits with evidence. Apply only the reviewed intent, recheck it, return each
   outcome and support safe retry. Show which local selection changed. Changing a link grants
   no right to edit files, install a package, trust an editor workspace or start a process.
4. Resolve a target for a specific action. Distinguish unbound, ambiguous, stale, missing
   component, incomplete and unavailable results. Use local handles for private selections.
   Revalidate before executing. Keep a successful page open distinct from joining a game.
5. Return to the same resource. Reopen with another authorized device, an expired grant, a
   disconnected drive, a renamed component and a second worktree. [Agent-native operations](agent-native.md)
   use the same decisions and recovery as direct controls.

Use indexed scope and ID lookups, paged authorized search and bounded per-record target
validation. Index local bindings in both directions. Bound discovery by examined directories,
metadata, depth and bytes per step and preserve a frontier to continue. A failed or partial
scan cannot prove absence or uniqueness. Keep sources independently pageable. Find a match
after a full rejected page without loading the entire public index or every local journal.
Version continuations against mutable inputs. Recheck selected items after any stale result.

## Find projects using a repository

Index active component references by owner, repository ID and referring resource ID.
The optional `repositoryId` on a resource search returns each referring resource once,
even when several components share the checkout. Combine it with type or text filters.
Bind continuations to the same query and authority. Removing the last reference removes
the resource from this index while its retired target IDs remain reserved.

When a person or an assistant starts inside a checkout, try direct device bindings first.
Walk only the possible ancestor roots and query the repository index for each bound root.
Compare each component's relative path on the device and verify the selected objects.
Keep the ancestor position, repository and component offset across pages. A team with
16,000 unrelated projects must not require 1,000 remote reads of 16 definitions just to
identify a folder. Neither that folder nor its relative suffix belongs in an online query.

## Implementation boundaries

The shared Library contract owns portable definitions, target references and validation.
Library core owns host-side indexing and binding decisions. The desktop composition root
supplies pickers, permitted online reads and execution adapters. Web consumes the same
portable resources through authenticated Library operations. Launcher core and its extension
contract remain focused on installations and execution. Use a resource reference for shelf
membership. Keep the instance ID for a specific installation operation.

[Git worktrees](https://git-scm.com/docs/git-worktree) permit multiple checkouts.
[A renamed repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)
can lose its old redirect. [Roblox places](https://create.roblox.com/docs/production/publishing/publish-games-and-places)
and the [player study](../research/launcher/roblox.md) illustrate why a game can have several
destinations and share a runtime. File replication, automatic cloning, remote execution and
semantic code search require independent capabilities.
