import { expect, test } from 'bun:test';
import {
  solvePackages,
  solverLimits,
  type PackageCandidate,
  type Requirement,
  type ReleaseRef,
} from '../src/solver.ts';

const ref = (packageId: string, releaseId = 'one'): ReleaseRef => ({ packageId, releaseId });
const version = (packageId: string, constraint: string): Requirement => ({ packageId, constraint });
const kit = ref('kit');
const client = ref('client');
const runtime = ref('runtime');
const first = { ...runtime, version: '01.04' };
const second = { ...ref('runtime', 'two'), version: '2.0.1' };
const shared = { ...kit, requires: [version('runtime', '>=1.4')] };

test('two roots choose the common lower release and discard the failed branch and its transitive edges', () => {
  const roots = [kit, client];
  const candidates = [
    shared,
    first,
    { ...second, requires: [ref('unused')] },
    ref('unused'),
    { ...client, requires: [version('runtime', '^01.04')] },
  ];
  const plan = solvePackages({ roots, candidates });
  expect(plan.status).toBe('resolved');
  expect(plan.lock).toEqual({ version: 1, releases: [runtime, kit, client] });
  expect(plan.edges.filter((row) => row.to?.packageId === 'runtime').map((row) => row.from)).toEqual([kit, client]);
  expect(plan.edges.some((row) => row.to?.packageId === 'unused')).toBe(false);
  expect(plan.issues).toEqual([]);
  expect(solvePackages({ roots, candidates: candidates.toReversed() })).toEqual(plan);

  const later = [...candidates, { ...ref('runtime', 'later'), version: '1.9.9' }];
  expect(solvePackages({ roots, candidates: later }).lock?.releases[0]).toEqual(ref('runtime', 'later'));
  expect(solvePackages({ roots, candidates: later, pins: plan.lock!.releases }).lock).toEqual(plan.lock);
  const pinned = solvePackages({ roots, candidates, pins: [ref('runtime', 'two')] });
  expect(pinned.status).toBe('blocked');
  expect(pinned.lock).toBeUndefined();
  expect(pinned.selected).toEqual([]);
  expect(pinned.issues.some((row) => row.code === 'pinned')).toBe(true);
});

test('versions distinguish a partial numeric release, an explicit label and an unsupported expression', () => {
  const choose = (constraint: string, label: string) =>
    solvePackages({ roots: [version('kit', constraint)], candidates: [{ ...kit, version: label }] });
  expect(choose('=1.4.0', 'v01.04').status).toBe('resolved');
  expect(choose('>=1.2 <2 || ^3.0', '3.1').status).toBe('resolved');
  expect(choose('^1.0', '1.2.0-preview.1').status).toBe('blocked');
  expect(choose('=Summer Build #4', 'Summer Build #4').status).toBe('resolved');
  expect(choose('=1.2.0+linux', '1.2.0+mac').status).toBe('blocked');
  expect(choose('stable', 'nightly').status).toBe('blocked');
  expect(choose('>=1', '2026-10-01').status).toBe('incomplete');
  expect(choose('~> nightly', 'nightly').issues[0]?.code).toBe('unsupported-constraint');
  expect(choose('^2 ||', '1.0').status).toBe('incomplete');
  expect(solvePackages({ roots: [version('kit', '>=1')], candidates: [kit] }).issues[0]?.code).toBe('unknown-version');
});

test('one SCC reports a cycle and still orders its external prerequisite first', () => {
  const candidates = [{ ...kit, requires: [client] }, { ...client, requires: [kit, runtime] }, runtime];
  const result = solvePackages({ roots: [kit], candidates });
  expect(result.status).toBe('resolved');
  expect(result.cycles).toEqual([[client, kit]]);
  expect(result.lock?.releases).toEqual([runtime, client, kit]);
  expect(result.edges).toHaveLength(4);

  const conflict = solvePackages({
    roots: [kit],
    candidates: [candidates[0]!, { ...client, requires: [ref('kit', 'two')] }],
  });
  expect(conflict.status).toBe('blocked');
  expect(conflict.issues[0]).toMatchObject({ code: 'release', chain: [kit, client], requirement: ref('kit', 'two') });
});

test('a capability can have a version independent of its provider, but cannot stand in for a pin', () => {
  const provider = { ...client, version: '9.1', provides: [version('runtime', '1.5')] };
  const request = { roots: [kit], candidates: [shared, provider] };
  const result = solvePackages(request);
  expect(result.lock?.releases).toEqual([client, kit]);
  expect(result.edges[1]).toMatchObject({ from: kit, to: client, via: 'provides' });
  expect(solvePackages({ ...request, pins: [runtime] }).status).toBe('blocked');
  expect(solvePackages({ ...request, roots: [runtime] }).status).toBe('blocked');
  expect(
    solvePackages({ ...request, candidates: [shared, { ...provider, provides: [{ packageId: 'runtime' }] }] }).status,
  ).toBe('incomplete');

  const replacement = { ...client, replacesPackage: [version('runtime', '1.5')] };
  const alternatives = { ...request, candidates: [shared, replacement] };
  expect(solvePackages(alternatives).status).toBe('blocked');
  expect(solvePackages({ ...alternatives, allowReplacements: true }).edges[1]?.via).toBe('replacesPackage');
  expect(
    solvePackages({
      roots: [client, runtime],
      candidates: [replacement, { ...runtime, version: '1.5.2' }],
      allowReplacements: true,
    }).issues[0]?.code,
  ).toBe('replaced');
});

test('a conflict declared on the earlier release forces a new choice, regardless of root order', () => {
  const blocked = { ...second, conflictsWith: [kit] };
  const candidates = [kit, first, blocked];
  for (const roots of [
    [kit, { packageId: 'runtime' }],
    [{ packageId: 'runtime' }, kit],
  ]) {
    const choice = solvePackages({ roots, candidates });
    expect(choice.status).toBe('resolved');
    expect(choice.selected.find((row) => row.packageId === 'runtime')).toEqual(first);
  }
});

test('an optional package that cannot complete leaves no partial graph and does not change a required release', () => {
  const extra = ref('extra');
  const request = {
    roots: [kit],
    candidates: [
      { ...shared, recommends: [client], suggests: [extra] },
      { ...client, requires: [ref('abandoned'), runtime] },
      first,
      second,
      ref('abandoned'),
      extra,
    ],
  };
  expect(solvePackages(request).skipped.map((row) => row.code)).toEqual(['optional-disabled', 'optional-disabled']);
  const resolved = solvePackages({ ...request, optional: 'all' });
  expect(resolved.lock?.releases).toEqual([ref('runtime', 'two'), extra, kit]);
  expect(resolved.skipped).toMatchObject([{ from: kit, requirement: client, code: 'release' }]);
  expect(resolved.edges.map((edge) => edge.to)).toEqual([kit, ref('runtime', 'two'), extra]);
});

test('a partial pool or missing work is not proof of incompatibility and a work never becomes a package', () => {
  const direct = { roots: [kit], candidates: [shared] };
  expect(solvePackages(direct).status).toBe('blocked');
  expect(solvePackages({ ...direct, incomplete: ['runtime'] }).status).toBe('incomplete');
  const game = { packageId: 'game', external: true, constraint: '>=1.1' };
  const request = { roots: [kit], candidates: [shared, { ...first, requires: [game] }, ref('game')] };
  const missing = solvePackages(request);
  expect(missing.status).toBe('incomplete');
  expect(missing.issues[0]).toMatchObject({ code: 'missing-external', chain: [kit, runtime] });
  const present = solvePackages({ ...request, external: [{ packageId: 'game', version: '1.2' }] });
  expect(present.edges.at(-1)).toMatchObject({ requirement: game, via: 'external', to: null });
  expect(present.lock?.releases).toEqual([runtime, kit]);
  const incompatible = { roots: [kit], candidates: [{ ...kit, conflictsWith: [game] }] };
  expect(solvePackages(incompatible).status).toBe('incomplete');
  expect(solvePackages({ ...incompatible, external: [] }).status).toBe('resolved');
  expect(solvePackages({ ...incompatible, external: [{ packageId: 'game', version: '1.3' }] }).status).toBe('blocked');
});

test('ambiguous identities and exhausted budgets cannot publish a partial lock', () => {
  expect(solvePackages({ roots: [kit], candidates: [kit, kit] }).status).toBe('invalid');
  expect(solvePackages({ roots: [kit], candidates: [kit], pins: [kit, ref('kit', 'other')] }).status).toBe('invalid');
  const candidates: PackageCandidate[] = Array.from({ length: solverLimits.selected + 1 }, (_, i) => ({
    ...ref(String(i)),
    requires: i === solverLimits.selected ? [] : [ref(String(i + 1))],
  }));
  const limit = solvePackages({ roots: [ref('0')], candidates });
  expect(limit.status).toBe('limit');
  expect(limit.edges).toEqual([]);
  expect(limit.lock).toBeUndefined();
});
