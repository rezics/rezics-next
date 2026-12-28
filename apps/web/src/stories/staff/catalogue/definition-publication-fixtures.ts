import { CATALOGUE_FORMAT, KIND_FORMAT, KIND_REDUCTION } from '@rezics/definitions/catalogue';
import { closedPublicationOperations, grantedPublicationOperations } from '@rezics/definitions';
import type {
  CatalogueBuildStatus,
  PublicationPreview,
  PublicationRead,
  PublicationTransport,
} from '../../../features/catalogue/definition-publication/model';

export type PublicationScenario =
  | 'review'
  | 'readback'
  | 'signed-out'
  | 'inspect'
  | 'build'
  | 'reconciliation'
  | 'completed'
  | 'closed'
  | 'denied'
  | 'invalid'
  | 'uncertain';

const digest = `sha256:${'ab'.repeat(32)}`;
const previous = `sha256:${'cd'.repeat(32)}`;
const intervening = { digest: `sha256:${'ef'.repeat(32)}`, head: 5 };
const operations = grantedPublicationOperations();

function preview(kind: PublicationPreview['kind'] = 'release'): PublicationPreview {
  return {
    kind,
    identity: { digest, version: '1.1.0', format: 'https://rezics.com/definitions/release/1' },
    diagnostics: [],
    comparison: {
      addedTypes: ['ex:BoardGame'],
      removedTypes: ['ex:TabletopPrototype'],
      changedTypes: ['ex:GameExpansion'],
      addedProperties: ['ex:playerCount'],
      removedProperties: [],
      changedProperties: ['ex:recommendedAgeForIndependentPlay'],
    },
    types: [{ id: 'ex:BoardGame' }, { id: 'ex:GameExpansion' }],
    current: { digest: previous, head: 4 },
    reconciliation: { intended: digest, current: { digest: previous, head: 4 }, stale: false },
    operations,
    document: {
      format: 'https://rezics.com/definitions/release/1',
      types: {
        'ex:BoardGame': { labels: { en: 'Board game' }, properties: ['ex:playerCount'] },
        'ex:GameExpansion': { labels: { en: 'Game expansion' }, properties: ['ex:recommendedAgeForIndependentPlay'] },
      },
      properties: {
        'ex:playerCount': {
          labels: { en: 'Number of players' },
          datatype: 'quantity',
          multivalued: false,
          qualifiers: [],
          value: {},
        },
        'ex:recommendedAgeForIndependentPlay': {
          labels: { en: 'Recommended age for independent play' },
          datatype: 'quantity',
          multivalued: false,
          qualifiers: [],
          value: {},
        },
      },
    },
  };
}

function buildStatus(state: CatalogueBuildStatus['state'] = 'building'): CatalogueBuildStatus {
  return {
    pin: { rootDigest: digest },
    state,
    phase: 'release',
    steps: '12',
    missing_digest: null,
    error: null,
  };
}

export function definitionPublicationFixture(scenario: PublicationScenario = 'review'): {
  initial: PublicationRead;
  preview: PublicationPreview;
  build: CatalogueBuildStatus | null;
  transport: PublicationTransport;
} {
  const closed: PublicationRead = {
    ok: true,
    phase: 'closed',
    scope: 'platform',
    operations: closedPublicationOperations(),
    current: null,
  };
  const ready: PublicationRead = {
    ok: true,
    phase: 'idle',
    scope: 'platform',
    operations,
    current: { digest: previous, head: 4 },
  };
  const denied: PublicationRead = { ok: false, reason: scenario === 'signed-out' ? 'signed-out' : 'denied' };
  const review = preview();
  if (scenario === 'build') {
    review.kind = 'catalogue';
    review.identity = { digest, version: null, format: CATALOGUE_FORMAT };
    review.document = {
      format: CATALOGUE_FORMAT,
      rootDigest: digest,
      kindSpec: KIND_FORMAT,
      reduction: KIND_REDUCTION,
    };
    review.types = [];
    review.comparison = null;
  }
  if (scenario === 'inspect') review.operations = { ...operations, publish: false, activate: false, build: false };
  const initial = scenario === 'closed' ? closed : scenario === 'denied' || scenario === 'signed-out' ? denied : ready;
  let calls = 0;
  let activations = 0;
  let reads = 0;
  let built = false;
  let createdType = '';
  const transport: PublicationTransport = {
    open: async () =>
      scenario === 'reconciliation' && activations ? { ...ready, current: intervening } : initial,
    preview: async () => {
      if (scenario === 'invalid')
        return {
          ...preview(),
          kind: 'invalid',
          identity: null,
          diagnostics: [{ pointer: '/release/types/ex:BoardGame/labels/en', code: 'required', file: null }],
        };
      if (scenario === 'reconciliation' && activations)
        return {
          ...review,
          current: intervening,
          comparison: {
            addedTypes: [],
            changedTypes: ['ex:GameExpansion'],
            removedTypes: ['ex:TabletopPrototype', 'ex:CooperativeGame'],
            addedProperties: [],
            changedProperties: ['ex:recommendedAgeForIndependentPlay'],
            removedProperties: ['ex:minimumTeamSize'],
          },
          reconciliation: { intended: digest, current: intervening, stale: false },
        };
      return review;
    },
    submit: async (command) => {
      calls += 1;
      if (scenario === 'uncertain' && calls === 1) return { ok: false, reason: 'uncertain' };
      if (scenario === 'reconciliation' && command.operation === 'activate' && ++activations === 1)
        return { ok: false, reason: 'stale', expectedHead: 5 };
      if (command.operation === 'step') built = true;
      if (command.operation === 'step' || command.operation === 'build')
        return { ok: true, status: 200, result: { digest, pin: { rootDigest: digest } } };
      if (command.operation === 'activate')
        return { ok: true, status: 200, result: { digest, head: scenario === 'reconciliation' ? 6 : 5 } };
      return { ok: true, status: 201, result: { digest } };
    },
    readRelease: async (value) =>
      scenario === 'readback' && reads++ === 0 ? { ok: false, reason: 'unavailable' } : { ok: true, digest: value },
    readExtension: async (_context, value) => ({ ok: true, digest: value }),
    readBuild: async () =>
      scenario === 'build' ? buildStatus(built ? 'ready' : 'building') : { ok: false, reason: 'missing' },
    createSubject: async (type) => {
      createdType = type;
      return { ok: true, id: '019a1b2c-3d4e-7f00-8a00-def000000001' };
    },
    readSubject: async (id) => ({ ok: true, id, type: createdType }),
  };
  return {
    initial,
    preview: review,
    build: scenario === 'build' ? buildStatus() : null,
    transport,
  };
}
