import { createRatingCounter, type RatingCounter } from '../access/rating-counter.ts';
import type { Pool } from 'pg';
import { startPageService, type WorkContext, type WorkModule, type WorkService } from '../work/registry.ts';
import { SUBJECT_MERGED } from '../semantic/events.ts';
import { advanceDeliveryPage, nativeRatingEffect, singleRatingDelivery, type RatingDelivery } from './delivery.ts';
import type { RatingCapabilities } from './contract/capabilities.ts';
import { createNativeRatingCapabilities } from './adapters/native.ts';
import { createRatingAggregateEffect } from './aggregate-effect.ts';
import { advanceRatingErasure, startRatingErasure } from './erasure-worker.ts';
import { advanceRatingTerminalDispatch } from './erasure-dispatch.ts';
import { createClassificationBallotRelay } from './classification-ballot-projector.ts';
import { createVoterEligibilityEffect } from './eligibility.ts';
import { createPopulationTotalEffect } from './population-total.ts';
import { createPublicFigureDrainEffect, resumeRealmRankPublication } from './public-figure.ts';
import { advanceRatingSegment } from './segment-job.ts';
import { createVoterRealmsEffect } from './voter-realms.ts';
import { advanceRatingMerge } from './merge-job.ts';
import { startRelays } from '../events/relays.ts';

export { createRatingIdentityRepairCommands } from './identity-repair.ts';
export { createIdentityRepairRead } from './identity-repair-read.ts';
export {
  admitIdentityRepairGeneration,
  continueIdentityRepairGeneration,
  runIdentityRepairGeneration,
} from './identity-repair-run.ts';
export { createInstalledIdentityRepairCommands, createNativeIdentityRepairHost } from './adapters/identity-repair.ts';
export const RATING_COUNTER_SECRET_ENV = 'KERNEL_RATING_COUNTER_SECRET';

type Runtime = Readonly<{ pool: Pool; counter: RatingCounter; capabilities: RatingCapabilities }>;
type EffectDeclaration = Readonly<{ name: string; create(runtime: Runtime): RatingDelivery }>;
type ServiceDeclaration = Readonly<{
  name: string;
  servesOriginals?: true;
  start(runtime: Runtime & { deliveries: readonly RatingDelivery[] }): WorkService | Promise<WorkService>;
}>;

/** Descriptions and factories are collected before the work host starts any service. */
export function ratingWorkDeclarations() {
  const effects: readonly EffectDeclaration[] = [
    {
      name: 'rating_aggregate',
      create: ({ pool, counter, capabilities }) =>
        singleRatingDelivery(createRatingAggregateEffect(pool, counter, capabilities)),
    },
    {
      name: 'rating_population_total',
      create: ({ pool, capabilities }) => singleRatingDelivery(createPopulationTotalEffect(pool, capabilities)),
    },
    {
      name: 'rating_public_figure',
      create: ({ pool, capabilities }) => createPublicFigureDrainEffect(pool, capabilities),
    },
    {
      name: 'rating_voter_realms',
      create: ({ pool, capabilities }) => singleRatingDelivery(createVoterRealmsEffect(pool, capabilities)),
    },
    {
      name: 'rating_voter_eligibility',
      create: ({ pool, capabilities }) => singleRatingDelivery(createVoterEligibilityEffect(pool, capabilities)),
    },
    {
      name: 'rating_segment_job',
      create: ({ pool, counter, capabilities }) => ({
        name: 'rating_segment_job',
        types: [
          'com.rezics.rating.voter-realm.changed.v1',
          'com.rezics.rating.eligibility.changed.v1',
          'com.rezics.access.rating-counter.changed.v1',
        ],
        advance: (event, progress) => advanceRatingSegment(pool, event, progress, counter, capabilities),
      }),
    },
    {
      name: 'rating_subject_merge_job',
      create: ({ pool, capabilities }) => ({
        name: 'rating_subject_merge_job',
        types: [SUBJECT_MERGED],
        advance: (event, progress, turn) => advanceRatingMerge(pool, event, progress, capabilities, turn),
      }),
    },
  ];
  const services: readonly ServiceDeclaration[] = [
    {
      name: 'rating.delivery',
      servesOriginals: true,
      start: ({ pool, deliveries }) =>
        startPageService(pool, { consumer: 'rating.delivery', activeMs: 0, idleMs: 250 }, () =>
          advanceDeliveryPage(pool, deliveries),
        ),
    },
    {
      name: 'rating.realm-rank-publication',
      async start({ pool, capabilities }) {
        await resumeRealmRankPublication(pool, capabilities);
        return { async stop() {} };
      },
    },
    {
      name: 'rating.erasure',
      start: ({ pool, capabilities, counter }) => startRatingErasure(pool, capabilities, counter),
    },
    {
      name: 'rating.classification-ballot-relay',
      start: ({ pool, capabilities }) =>
        startRelays(pool, [createClassificationBallotRelay(pool, capabilities.clock, capabilities)]),
    },
  ];
  return { effects, services };
}

function ratingDeliveries(runtime: Runtime, declarations = ratingWorkDeclarations()) {
  return declarations.effects.map((declaration) => {
    const delivery = declaration.create(runtime);
    if (delivery.name !== declaration.name) throw new Error('Rating delivery declaration mismatch');
    return delivery;
  });
}

export function advanceRatingDelivery(
  pool: Pool,
  counter: RatingCounter,
  capabilities = createNativeRatingCapabilities(),
) {
  return advanceDeliveryPage(pool, ratingDeliveries({ pool, counter, capabilities }));
}

/** The isolated owner can advance already admitted originals without starting a worker or a relay. */
export function createRatingRecoverySteps(pool: Pool, env: WorkContext['env']) {
  const counter = createRatingCounter({ secret: counterSecret(env[RATING_COUNTER_SECRET_ENV]) });
  const capabilities = createNativeRatingCapabilities();
  const deliveries = ratingDeliveries({ pool, counter, capabilities });
  return {
    delivery: () => advanceDeliveryPage(pool, deliveries),
    terminal: () => advanceRatingTerminalDispatch(pool, counter, capabilities),
    erasure: () => advanceRatingErasure(pool, capabilities),
  };
}

function counterSecret(value: string | undefined): Uint8Array {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new Error(`${RATING_COUNTER_SECRET_ENV} must be configured as base64url`);
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.toString('base64url') !== value || decoded.byteLength < 32)
    throw new Error(`${RATING_COUNTER_SECRET_ENV} must contain at least 32 bytes`);
  return new Uint8Array(decoded);
}

/** Pools, clients and process shutdown belong to the host. It starts and reverses our declared services. */
export function createRatingWorkModule(
  ratingCounter?: RatingCounter,
  capabilities?: RatingCapabilities,
  declarations = ratingWorkDeclarations(),
): WorkModule {
  return {
    name: 'rating',
    register(context) {
      if (!context.addNativeEffects) throw new Error('Native Rating admission is unavailable');
      const runtime: Runtime = {
        pool: context.pool,
        counter:
          ratingCounter ?? createRatingCounter({ secret: counterSecret(context.env[RATING_COUNTER_SECRET_ENV]) }),
        capabilities: capabilities ?? createNativeRatingCapabilities({ clock: context.clock }),
      };
      const deliveries = ratingDeliveries(runtime, declarations);
      context.addNativeEffects(deliveries.map(nativeRatingEffect));
      for (const service of declarations.services)
        context.addService(
          () => service.start({ ...runtime, deliveries }),
          service.servesOriginals ? { servesOriginals: true } : undefined,
        );
    },
  };
}

/** Compatibility registration is inert until its host supplies the runtime. */
export const ratingWorkModule: WorkModule = {
  name: 'rating',
  register: (context) => createRatingWorkModule().register(context),
};
