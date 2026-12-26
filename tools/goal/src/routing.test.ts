import { expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBrief, pathsOverlap, readRiskOwnership } from './briefs.ts';
import {
  admissionProfiles,
  checkAutomaticRouting,
  classifyTask,
  parseRouting,
  readRouting,
  routeTask,
} from './routing.ts';
import { agentAdapter } from './agents.ts';
import { resolverFallbacks, resolverProfile } from './train-resolver.ts';
import { checkLiveConfiguration } from '../scripts/cp-config-smoke.ts';
import { brief, fixturePool, markdown, temporaryDirectory } from './test-support.ts';

const ownership = readRiskOwnership(join(import.meta.dir, '../risk-areas.json'));
const table = readRouting(join(import.meta.dir, '../routing.json'));
test('risk ownership intersects declared globs, including a broad claim and zero-directory **', () => {
  expect(() => parseBrief(markdown.replace('[result.txt]', '[src/auth/token.ts]'), ownership)).toThrow('authorization');
  expect(() => parseBrief(markdown.replace('[result.txt]', '[src/**]'), ownership)).toThrow('risk area');
  expect(() => parseBrief(markdown.replace('[result.txt]', '[auth/**]'), ownership)).toThrow('authorization');
  expect(pathsOverlap('src/a*.ts', 'src/*b.ts')).toBe(true);
  expect(pathsOverlap('src/*.ts', 'src/auth/**')).toBe(false);
  expect(() => parseBrief(markdown.replace('[result.txt]', '[../auth/**]'), ownership)).toThrow('invalid');
  const risk = parseBrief(
    markdown.replace('[result.txt]', '[src/auth/token.ts]').replace('riskAreas: []', 'riskAreas: [authorization]'),
    ownership,
  );
  expect(classifyTask(risk)).toBe('claim');
});

test('tracked routes leave reasoning effort to Codex for all automatic Astra work', () => {
  const astra = { cli: 'codex', model: 'gpt-6.3-astra', poolClass: 'codex' };
  expect(table.version).toBe('9');
  expect(() => checkAutomaticRouting(table)).not.toThrow();
  expect(table.experiments).toEqual([]);
  expect(table.consultation).toEqual(astra);
  expect(agentAdapter('codex').supportsConsultation!(table.consultation)).toBe(true);
  expect(resolverProfile).toEqual(astra);
  expect(resolverFallbacks(table)).toEqual([]);
  for (const kind of Object.keys(table.classes) as (keyof typeof table.classes)[]) {
    const contract =
      kind === 'critical-path'
        ? { ...brief(), criticalPath: true, inseparable: true, waiting: ['dependent'] }
        : { ...brief(), kind };
    expect(admissionProfiles(contract, table)).toEqual({ first: astra, fallbacks: [] });
    expect(table.classes[kind].fallbacks ?? []).toEqual([]);
  }
  expect(admissionProfiles({ ...brief(), kind: 'verification' }, table)).toEqual({ first: astra, fallbacks: [] });
  expect(() => routeTask({ ...brief(), kind: 'mechanical' }, 1, table)).toThrow('without a model');
});

test('live policy detects stale overrides while versioned tables retain experiment and pin semantics', () => {
  const legacy = { ...table.classes.implementation.first, model: 'gpt-6-luna' };
  const current = table.classes.implementation.first;
  const experiment = { name: 'past', class: 'implementation', open: true, profiles: [current, legacy] };
  const prior = parseRouting({ ...table, version: 7, experiments: [experiment] });
  expect(routeTask(brief(), 2, prior)).toMatchObject({ profile: legacy, experiment: 'past', tableVersion: '7' });
  expect(routeTask(brief(), 3, prior).profile).toEqual(current);
  expect(routeTask({ ...brief(), model: 'gpt-6.1-sol' }, 2, prior).experiment).toBeNull();
  expect(() => checkAutomaticRouting(prior)).toThrow('experiments[0].profiles[1]');
  prior.experiments[0]!.open = false;
  expect(() => checkAutomaticRouting(prior)).not.toThrow();
  prior.classes.research.first = legacy;
  expect(() => checkAutomaticRouting(prior)).toThrow('classes.research.first');
  prior.classes.research.first = current;
  prior.classes.claim.fallbacks = [{ ...current, cli: 'cursor' }];
  expect(() => checkAutomaticRouting(prior)).toThrow('classes.claim.fallbacks[0]');
  expect(() => checkAutomaticRouting({ ...table, consultation: legacy })).toThrow('consultation');
  const pinned = parseRouting({ ...table, consultation: { ...current, effort: 'high' } });
  expect(() => checkAutomaticRouting(pinned)).not.toThrow();
  expect(agentAdapter('codex').supportsConsultation!(pinned.consultation)).toBe(true);
});

test('config smoke checks the effective local routing override without rewriting it', () => {
  const temp = temporaryDirectory();
  try {
    const localFile = join(temp.path, 'local.json');
    const routingFile = join(temp.path, 'routing.json');
    writeFileSync(localFile, JSON.stringify({ version: 1, pools: [fixturePool()], routingFile }));
    const check = () => checkLiveConfiguration({ localFile, env: { GOAL_MAIN_CHECKOUT: temp.path } });
    const local = { ...table, version: 24 };
    writeFileSync(routingFile, JSON.stringify(local));
    expect(check().routingFile).toBe(routingFile);
    const stale = JSON.stringify({ ...local, consultation: { ...table.consultation, model: 'gpt-6.1-sol' } });
    writeFileSync(routingFile, stale);
    expect(check).toThrow(`${routingFile}: consultation must select Codex gpt-6.3-astra`);
    expect(readFileSync(routingFile, 'utf8')).toBe(stale);
  } finally {
    temp.close();
  }
});

test('routing uses observable features', () => {
  expect(classifyTask({ ...brief(), hostileInput: true })).toBe('claim');
  expect(classifyTask({ ...brief(), citesSources: true })).toBe('claim');
  expect(classifyTask({ ...brief(), criticalPath: true, inseparable: true, waiting: ['dependent'] })).toBe(
    'critical-path',
  );
  for (const kind of ['interface', 'bulk-text', 'specification', 'research', 'mechanical'] as const)
    expect(classifyTask({ ...brief(), kind })).toBe(kind);
  expect(classifyTask({ ...brief(), estimate: { lines: 4001, files: 8 } })).toBe('implementation');
  expect(classifyTask({ ...brief(), estimate: { lines: 2500, files: 61 } })).toBe('implementation');
  expect(classifyTask({ ...brief(), estimate: { lines: 4000, files: 60 } })).toBe('implementation');
  expect(() => classifyTask({ ...brief(), acceptance: { ...brief().acceptance, failing: false } })).toThrow('manager');
});

test('a brief can pin the Codex model and effort independently', () => {
  const pinned = routeTask({ ...brief(), model: 'gpt-6.1-sol', effort: 'max' }, 1, table);
  expect(pinned.profile.cli).toBe('codex');
  expect(pinned.profile.model).toBe('gpt-6.1-sol');
  expect(pinned.profile.effort).toBe('max');
  expect(pinned.experiment).toBeNull();
  expect(routeTask({ ...brief(), model: 'gpt-6.1-terra' }, 1, table).profile.effort).toBeUndefined();
  expect(admissionProfiles({ ...brief(), effort: 'low' }, table)).toEqual({
    first: { ...table.classes.implementation.first, effort: 'low' },
    fallbacks: [],
  });
  expect(() => routeTask({ ...brief(), effort: 'unknown' }, 1, table)).toThrow('invalid brief effort');
  expect(() => routeTask({ ...brief(), model: 'grok-4.7' }, 1, table)).toThrow('Codex model');
});

test('a brief parses its pinned model and effort from front matter', () => {
  const parsed = parseBrief(
    markdown.replace('waiting: []', 'waiting: []\nmodel: gpt-6.1-sol\neffort: xhigh'),
    ownership,
  );
  expect(parsed.model).toBe('gpt-6.1-sol');
  expect(parsed.effort).toBe('xhigh');
});

test('a research brief stays research when it cites sources or names risk areas', () => {
  expect(classifyTask({ ...brief(), kind: 'research', citesSources: true } as never)).toBe('research');
  expect(classifyTask({ ...brief(), kind: 'research', riskAreas: ['disclosure'] } as never)).toBe('research');
});

test('malformed routing fails with the responsible field named', () => {
  const valid = JSON.parse(readFileSync(join(import.meta.dir, '../routing.json'), 'utf8'));
  valid.classes.implementation.fallbacks = [{ ...valid.classes.implementation.first }];
  valid.experiments = [{ name: 'example', class: 'claim', open: true, profiles: [valid.classes.claim.first] }];
  const cases: [string, (table: Record<string, any>) => void][] = [
    ['classes.implementation.maxMs', (table) => (table.classes.implementation.maxMs = Infinity)],
    ['classes.implementation.maxSteps', (table) => (table.classes.implementation.maxSteps = '300')],
    ['classes.research', (table) => delete table.classes.research],
    ['classes.implementation.fallbacks', (table) => (table.classes.implementation.fallbacks = {})],
    ['classes.implementation.first.effort', (table) => (table.classes.implementation.first.effort = 'extreme')],
    ['classes.implementation.first.effort', (table) => (table.classes.implementation.first.cli = 'cursor')],
    ['classes.implementation.fallbacks[0].model', (table) => (table.classes.implementation.fallbacks[0].model = 1)],
    ['experiments[0].profiles', (table) => (table.experiments[0].profiles = [])],
    ['experiments[0].open', (table) => (table.experiments[0].open = 'yes')],
    ['experiments[0].class', (table) => (table.experiments[0].class = 'mechanical')],
    ['consultation.cli', (table) => (table.consultation.cli = 'unknown')],
    ['version', (table) => (table.version = 0)],
    ['experiments', (table) => (table.experiments = {})],
    ['classes.implementation.paced', (table) => (table.classes.implementation.paced = 'yes')],
  ];
  for (const [field, mutate] of cases) {
    const table = structuredClone(valid);
    mutate(table);
    expect(() => parseRouting(table)).toThrow(field);
  }
  // Live routing files number their versions.
  expect(parseRouting({ ...structuredClone(valid), version: 24 }).version).toBe('24');
});
