# Resolve a set of packages

[solvePackages](src/solver.ts) answers whether a supplied set of releases can satisfy the requested roots.
It has no service, file system or Launcher dependency. A client supplies the visible candidates, the
external environment and its policy. It retains ownership of compatibility checks, rights, file
verification, installation and changes to an existing installation.

```ts
import { solvePackages } from '@rezics/distribution/solver';

const result = solvePackages({
  roots: [{ packageId: 'lights', releaseId: 'kit-2' }, { packageId: 'tools' }],
  candidates: [
    { packageId: 'lights', releaseId: 'kit-2', requires: [{ packageId: 'runtime', constraint: '>=1.4' }] },
    { packageId: 'tools', releaseId: 'editor', requires: [{ packageId: 'runtime', constraint: '<2' }] },
    { packageId: 'runtime', releaseId: 'current', version: '2.1' },
    { packageId: 'runtime', releaseId: 'stable', version: '1.8' },
  ],
});
```

The first root can use either runtime. The second forces the resolver to undo its initial choice
and choose `stable`. A successful plan includes a versioned lock of exact package and release IDs.
Pass its `releases` as `pins` to constrain another request. Pins apply only to reached packages.
To reproduce an entire plan, re-read the exact releases and compare the resulting lock, edges and file
identities before acting. The lock records no file bytes, installation state or authorization.

## Selection rules

- A package has at most one active release. A release ID is scoped to its package. Multiple roots and
  repeated requirements must agree. Exact targets and pins require the original package.
- Direct matches precede `provides`. Enable `allowReplacements` to try `replacesPackage` last and to
  exclude superseded releases from the same plan. A requirement for a capability binds to one provider.
  Its declaration supplies the advertised version independently of the provider's own release label.
  A range alone cannot establish one advertised version. A conflict declared on either side applies.
- Within each choice, numeric releases come first in descending SemVer order. Package and release IDs
  break ties deterministically. Opaque labels have no guessed chronological order. Root order and the
  supplied order of a release's requirements determine which choices are attempted first.
- A numeric release label such as `v01.04` compares as `1.4.0`. Range expressions use the installed
  SemVer library, including partial ranges such as `1.4`, `>=1.4 <2` and normal prerelease exclusions.
  Use `=1.4` for exact normalized equality or `=Summer Build 4` for an exact opaque label. A simple
  nonnumeric tag such as `nightly` also compares literally. Unknown comparators and missing version
  evidence remain unresolved. Omit the constraint for a requirement independent of version.
- Required dependencies resolve together with backtracking. Once settled, optional additions can
  extend the selection. Set `optional` to `recommended` or `all` to consider recommendations or both
  recommendations and suggestions. The default `none` leaves both out. Each attempted addition keeps
  prior accepted choices and rolls back its own dependencies on failure. See `skipped` for omissions.
- Use `external: true` on an edge for an existing work such as a required game. Pass known versions
  in the request's `external` list. A missing required work remains unconfirmed. For an exclusion,
  omitting the environment means unknown and an explicit list describes which works are present.
  External evidence contributes no package to the lock.

## Reading the result

Only `resolved` carries a lock. Follow `edges` to see which release fulfilled each requirement, including
shared prerequisites and the selected provider. A root edge has a null origin. An external edge has
a null destination. `selected` orders dependencies before consumers across strongly connected components.
`cycles` reports the members of each cyclic group, including self references. Clients decide whether
they can process such a group atomically.

A `blocked` result reports an unsatisfied request in the supplied snapshot. Include package IDs with
unread candidates in `incomplete` and omit releases whose own required evidence is missing. A partial
pool can yield a working selection but cannot establish that the chosen release is the newest. When
a failed search has unresolved evidence, the result is `incomplete`. Issues retain the originating
edge, a path and any competing release. They are bounded witnesses from attempted choices.
`invalid` rejects malformed data and duplicate identities. `limit` indicates exhausted resources.
Failure never exposes a partial install list.

[solverLimits](src/solver.ts) bounds the request to 64 roots, 512 candidates, 128 active releases,
128 edges per relation and release, 8,192 edges overall and 250,000 work units. Additional limits
bound external facts, pins and expression sizes. An exhausted optional pass keeps the mandatory
selection and records the limit in `skipped`.

[Catalogue](src/catalogue.ts) reads Subject evidence and supplies this contract.
[Launcher add-ons](../launcher-core/src/packages.ts) use only exact curated edges and re-read
the selected releases before installation. [Solver cases](test/solver.test.ts) cover backtracking,
cycles, incomplete evidence, version expressions, alternative suppliers and resource exhaustion.
