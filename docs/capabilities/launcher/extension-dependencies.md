# Extension dependencies

Use a game target when a single view, loader or command belongs to a particular game. If the game
provider is absent, the rest of the extension can still work. Declare a required **package dependency**
when the whole extension needs a particular provider and version. For example, this Library guide
depends on the Starlight game package and recommends a separate loader.

```json
{
  "schemaVersion": 1,
  "id": "example.starlight-guide",
  "version": "1.0.0",
  "name": "Starlight guide",
  "dependencies": [
    { "id": "example.starlight", "version": ">=1.0.0 <2.0.0" },
    { "id": "example.starlight-loader", "version": "^1.0.0", "optional": true }
  ],
  "contributes": {
    "views": [
      { "id": "intro", "title": "Starlight", "location": "library", "text": "Open Starlight to manage your packs." }
    ]
  }
}
```

To try this offline, install the guide first. Its view waits for the
[game provider](../../../examples/launcher/extensions/starlight/manifest.json). Review and install the
provider separately. The guide now appears in Library even if the loader is missing. Disable the
provider to suspend the guide, then enable it to restore the view. Launcher remembers the guide's own
enabled preference. Safe mode suspends every downloaded extension regardless of its dependencies.

## Manifest rules

Omit `dependencies` for a standalone package. Otherwise declare 1–16 distinct extension IDs. Each
entry requires an `id` and a `version`. A package cannot depend on itself. The optional boolean
`optional` defaults to false. A `github` hint such as `studio/example-game` must be a public
owner/repository name. An author can suggest any repository. Check the identity and
[review each source and its permissions](extension-trust.md) before installing.

Use stable three-part versions with up to nine digits per component and no leading zeros except zero
itself. Ranges follow these SemVer forms.

| Requirement      | Matching releases                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `1.2.3`          | Only 1.2.3                                                                                    |
| `~1.2.3`         | From 1.2.3 up to, but excluding, 1.3.0                                                        |
| `^1.2.3`         | From 1.2.3 up to, but excluding, 2.0.0                                                        |
| `^0.2.3`         | From 0.2.3 up to, but excluding, 0.3.0                                                        |
| `^0.0.3`         | Only 0.0.3                                                                                    |
| `>=1.2.0 <2.0.0` | Both comparisons must hold. Use one or two of `<`, `<=`, `>` or `>=`, separated by one space. |

The host rejects prereleases, build metadata, wildcards, alternatives and arbitrary URLs. The
[editor schema](../../../packages/launcher-contract/extension.schema.json) covers field shapes and
syntax. Run `validate-extension` to check duplicate IDs and self references.

## Resolve a blocker

The registry compares only installed packages on this device. A requirement supplies no privileges,
shared script environment, file access or automatic downloads. An optional requirement reports the
same status as a required one but never suspends its owner. A required blocker suspends every
contribution in the dependent package, including its game targets and collections.

| Status         | Next step                                                                                           |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `ready`        | The installed package satisfies this requirement.                                                   |
| `missing`      | Choose and review a matching package. Check damaged records if you expected it to be installed.     |
| `disabled`     | Review the provider before enabling it.                                                             |
| `revoked`      | [Replace the revoked file](extension-trust.md#revoked-files) with a compatible release.             |
| `incompatible` | Compare the installed version with the requested range. Check dependent impact before replacing it. |
| `blocked`      | Follow the chain to the provider with an unmet requirement.                                         |
| `cycle`        | Required packages depend on one another. Install a release that breaks the cycle.                   |

Launcher stores one version per extension ID. If two packages require incompatible releases of the
same provider, choose compatible updates or keep one dependent suspended. An author can mark a
genuinely optional feature as optional to break a cycle. The host does not choose releases for you.

## Reviews and automation

[Workbench commands](commands.md) return a host-derived `dependencyPlan` on installed records, install
previews and available rollback copies. Each dependency includes a status, the installed version when
known and a chain of IDs for failures. A repeated ID closes a cycle. `requiredBy` lists immediate
required dependents. `affected` lists enabled, functioning dependents that would lose access after
disable or removal on an installed item, or after applying a previewed package or rollback.
`changes` compares the candidate's declarations with the current ones. A changed version range,
hint or optional flag removes the old requirement and adds the new one.

Refresh a stale review before applying it. The edit revision accounts for dependency records and
the proposed rollback. The host separately pins loader operations to the provider and its transitive
required packages. Adding an unrelated extension leaves those pins intact. Even a same-version
local replacement of a required package changes its pin.
