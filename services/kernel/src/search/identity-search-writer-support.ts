import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { CommandUnavailableError, type CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import projectionBuild from '../semantic/public-filter-projection-build-read.sql';
import { readPartition, type Partition } from '../partition/partition.ts';
import { IdentityEpochStoreError } from '../semantic/contract/identity-errors.ts';
import { readRelease } from '../semantic/definitions.ts';
import type {
  IdentityChange,
  IdentityFrontier,
  IdentityJobRef,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import {
  EMPTY_IDENTITY_SEARCH_TERMS_DIGEST,
  readIdentitySearchIndexTermSlot,
  readIdentitySearchIndexTerms,
} from '../semantic/identity-search-index-terms.ts';
import { createPublicFilterSourceBinding } from '../semantic/public-filter-source-binding.ts';
import { readPublicFilterSourceDefinition } from '../semantic/source-binding-application.ts';
import type { PublicFilterProjectionFrontier } from '../semantic/public-filter-source-contract.ts';
import { publicFilterSource } from '../semantic/public-filter-source.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { prepareRetainedIdentitySourceProjections, readIdentitySourceProjection } from '../semantic/search-source.ts';
import { snapshotSearchIdentityReceivingFrontier } from './identity-receiving-native-contract.ts';
import type { SearchReceivingConfiguration } from './identity-receiving-native.ts';
import { readSearchIdentityWriterSupportSql } from './identity-search-receiving-directory-sql.ts';
import { subjectPartition } from './source.ts';

const unavailable = (message: string) => new IdentityEpochStoreError('identity_epoch_unavailable', message);

type CanonicalTermInput = (tx: CommandTransaction) => Promise<{
  home: Partition;
  terms: NonNullable<Awaited<ReturnType<typeof readIdentitySearchIndexTerms>>>;
} | null>;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const releaseDigest = /^sha256:[a-f0-9]{64}$/;
const marker = 'search-writer-support';

type Phase = 'definition' | 'original' | 'terminal' | 'terms';
type Definition = Readonly<{ transactionId: string; id: string; release: string }>;
type Projection = Readonly<{
  transactionId: string;
  state: 'progress' | 'complete' | 'withheld' | 'restart' | 'retiring';
  frontier: PublicFilterProjectionFrontier | null;
}>;
type Basis = Readonly<{
  job: IdentityJobRef;
  change: Pick<IdentityChange, 'original' | 'terminal'>;
  request: string;
  scope: string;
  release: string;
}>;

async function retained(tx: CommandTransaction, basis: Basis, phase: Phase) {
  const row = (
    await tx.query<{ transaction_id: string; frontier: unknown; proven: boolean }>(readSearchIdentityWriterSupportSql, [
      subjectPartition(basis.change.original),
      basis.job.jobId,
      String(basis.job.epoch),
      basis.request,
      phase,
      basis.scope,
    ])
  ).rows[0];
  if (!row) return null;
  const frontier = snapshotSearchIdentityReceivingFrontier(row.frontier);
  if (
    !row.proven ||
    !frontier ||
    (phase !== 'terms' && frontier.segment !== 0) ||
    !isDeepStrictEqual(frontier.after.slice(0, 3), [marker, basis.request, phase])
  )
    throw unavailable('Search writer support changed at its retained owner');
  return { transactionId: row.transaction_id, ...frontier };
}

function decodeDefinition(row: Awaited<ReturnType<typeof retained>>, expectedRelease: string): Definition | null {
  if (!row) return null;
  const [, , , id, release] = row.after;
  if (row.after.length !== 5 || typeof id !== 'string' || !uuid.test(id) || release !== expectedRelease)
    throw unavailable('Retained Search Source definition differs from the admitted release');
  return { transactionId: row.transactionId, id, release: expectedRelease };
}

function decodeProjection(row: Awaited<ReturnType<typeof retained>>): Projection | null {
  if (!row) return null;
  const [, , , state, build, generation, continuation] = row.after;
  if (
    row.after.length === 7 &&
    state === 'retiring' &&
    typeof build === 'string' &&
    uuid.test(build) &&
    typeof generation === 'string' &&
    /^[1-9][0-9]*$/.test(generation) &&
    typeof continuation === 'number' &&
    Number.isInteger(continuation) &&
    continuation >= 0 &&
    continuation <= 4095
  )
    return { transactionId: row.transactionId, state, frontier: null };
  if (row.after.length === 4 && (state === 'withheld' || state === 'restart'))
    return { transactionId: row.transactionId, state, frontier: null };
  if (
    row.after.length !== 7 ||
    (state !== 'progress' && state !== 'complete') ||
    typeof build !== 'string' ||
    !uuid.test(build) ||
    typeof generation !== 'string' ||
    !/^[1-9][0-9]*$/.test(generation) ||
    typeof continuation !== 'string' ||
    !continuation
  )
    throw unavailable('Invalid Search writer support projection frontier');
  return { transactionId: row.transactionId, state, frontier: { build, generation: BigInt(generation), continuation } };
}

function closed(value: Projection | null): value is Projection & { state: 'complete' | 'withheld' } {
  return value?.state === 'complete' || value?.state === 'withheld';
}

function termCursor(row: Awaited<ReturnType<typeof retained>>, support: PublicFilterProjectionFrontier) {
  // A replacement build starts at its first term even when an older generation left a durable cursor.
  const priorGeneration = row?.after[5];
  const replaced =
    row?.after[4] !== support.build &&
    typeof priorGeneration === 'string' &&
    /^[1-9][0-9]*$/.test(priorGeneration) &&
    BigInt(priorGeneration) < support.generation;
  if (!row || row.segment === 0 || replaced)
    return { after: null, digest: EMPTY_IDENTITY_SEARCH_TERMS_DIGEST, points: 0, state: 'progress' as const };
  const [, , , state, build, generation, after, digest] = row.after;
  if (
    row.after.length !== 8 ||
    (state !== 'progress' && state !== 'complete') ||
    build !== support.build ||
    generation !== String(support.generation) ||
    (after !== null && (typeof after !== 'string' || !uuid.test(after))) ||
    (after === null && (state !== 'complete' || digest !== EMPTY_IDENTITY_SEARCH_TERMS_DIGEST)) ||
    typeof digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(digest)
  )
    throw unavailable('Search writer term cursor changed with its Source build');
  return { after, digest, points: row.segment, state };
}

export function createSearchIdentityWriterSupport(configuration: SearchReceivingConfiguration) {
  const { pool } = configuration;
  const source = publicFilterSource(configuration);
  const routeDigest = createHash('sha256').update(configuration.routeKey).digest('hex');
  return async (
    basis: Basis,
    deadline: number,
  ): Promise<
    | Readonly<{ state: 'progress'; advance(tx: CommandTransaction): Promise<IdentityFrontier> }>
    | Readonly<{
        state: 'ready';
        definition: string;
        release: string;
        originalSupport: PublicFilterProjectionFrontier | null;
        terminalSupport: PublicFilterProjectionFrontier | null;
        canonical: CanonicalTermInput | null;
        compare(tx: CommandTransaction): Promise<void>;
      }>
  > => {
    if (!releaseDigest.test(basis.release)) throw unavailable('Invalid admitted Search release');
    const saved = await withReadTransaction(
      pool,
      async (tx) => {
        const savedDefinition = decodeDefinition(await retained(tx, basis, 'definition'), basis.release);
        if (!savedDefinition) return { definition: null, phase: 'definition' as const, projection: null };
        const original = decodeProjection(await retained(tx, basis, 'original'));
        if (!closed(original)) return { definition: savedDefinition, phase: 'original' as const, projection: original };
        const sameDocument = basis.change.original === basis.change.terminal;
        const terminal = sameDocument ? original : decodeProjection(await retained(tx, basis, 'terminal'));
        if (!closed(terminal)) return { definition: savedDefinition, phase: 'terminal' as const, projection: terminal };
        const terms = sameDocument && original.frontier ? await retained(tx, basis, 'terms') : null;
        if (terms && original.frontier) {
          const result = await nativeSourceQuery(tx, projectionBuild, {
            partition_no: subjectPartition(basis.change.original),
            route: routeOf(basis.change.original)!,
            subject_id: basis.change.original,
            meaning_digest: basis.release,
          });
          const build = Array.isArray(result) ? result[0] : result;
          if (
            !build ||
            build.build_id !== original.frontier.build ||
            String(build.generation) !== String(original.frontier.generation)
          ) {
            return {
              definition: savedDefinition,
              phase: 'original' as const,
              projection: { ...original, state: 'restart' as const, frontier: null },
            };
          }
        }
        const home =
          terms?.after[3] === 'complete' ? await readPartition(tx, subjectPartition(basis.change.original)) : null;
        return { phase: 'ready' as const, definition: savedDefinition, original, terminal, sameDocument, terms, home };
      },
      deadline,
    );
    if (saved.phase === 'ready') {
      const { definition, original, terminal, sameDocument, terms } = saved;
      async function compare(tx: CommandTransaction) {
        const retainedDefinition = await retained(tx, basis, 'definition');
        const retainedOriginal = await retained(tx, basis, 'original');
        const retainedTerminal = sameDocument ? retainedOriginal : await retained(tx, basis, 'terminal');
        if (
          retainedDefinition?.transactionId !== definition.transactionId ||
          retainedOriginal?.transactionId !== original.transactionId ||
          retainedTerminal?.transactionId !== terminal.transactionId
        )
          throw unavailable('Search writer Source support changed before preparation');
      }
      const support = original.frontier;
      let canonical: CanonicalTermInput | null = null;
      if (sameDocument && support) {
        const cursor = termCursor(terms, support);
        const verify = await prepareRetainedIdentitySourceProjections(configuration, {
          job: basis.job,
          ...basis.change,
          release: definition.release,
          originalSupport: support,
          terminalSupport: support,
          deadline,
        });
        if (!verify) throw unavailable('Search writer canonical terms lost their Source build');
        if (cursor.state === 'progress') {
          return {
            state: 'progress',
            async advance(tx) {
              await compare(tx);
              if ((await retained(tx, basis, 'terms'))?.transactionId !== terms?.transactionId || !(await verify(tx)))
                throw unavailable('Search writer canonical terms lost their Source build');
              const next = await readIdentitySearchIndexTermSlot(
                tx,
                basis.change.original,
                cursor.after,
                cursor.digest,
              );
              return {
                after: [
                  marker,
                  basis.request,
                  'terms',
                  next.state,
                  support.build,
                  String(support.generation),
                  next.after,
                  next.digest,
                ],
                segment: cursor.points + next.points,
              };
            },
          };
        }
        canonical = async (tx) => {
          const home = (await verify(tx))?.get(subjectPartition(basis.change.original));
          if (!home) throw unavailable('Search writer canonical terms lost their Source build');
          // The retained step IDs and the completed term cursor came from an earlier
          // snapshot of this actual home. The unchanged position joins both observations.
          if (saved.home?.writeState !== 'active' || saved.home.epoch !== home.epoch) return null;
          if (saved.home.position !== home.position) throw new CommandUnavailableError('contention', home.partitionNo);
          const terms = await readIdentitySearchIndexTerms(tx, basis.change.original, cursor);
          return terms ? { home, terms } : null;
        };
      }
      return {
        state: 'ready',
        definition: definition.id,
        release: definition.release,
        originalSupport: original.frontier,
        terminalSupport: terminal.frontier,
        canonical,
        compare,
      };
    }

    const { phase } = saved;
    const after: (string | number | null)[] = [marker, basis.request, phase];
    if (saved.phase === 'definition') {
      const release = await readRelease(pool, basis.release);
      if (!release) throw unavailable('Search writer could not load the admitted Source release');
      const resolved = await createPublicFilterSourceBinding(
        pool,
        configuration.routeKey,
        configuration.access,
      ).resolve(
        {
          source,
          meaning: { digest: basis.release, release },
          capture: { sort: 'id', size: 20, filterDocument: undefined, text: undefined },
        },
        { deadline },
      );
      if (resolved.status !== 'resolved') throw unavailable('Search writer could not retain its Source definition');
      after.push(resolved.definition.readDefinition, basis.release);
    } else {
      const { definition: own, projection: prior } = saved;
      const { definition } = await readPublicFilterSourceDefinition(own.id, pool, routeDigest, 20480);
      if (definition.meaning.digest !== basis.release) throw unavailable('Search writer Source definition changed');
      const observed = await readIdentitySourceProjection(configuration, source, {
        job: basis.job,
        original: basis.change[saved.phase],
        terminal: basis.change.terminal,
        meaning: definition.meaning,
        frontier: prior?.frontier ?? null,
        inputLimit: 1,
        context: { deadline },
      });
      if (observed.status === 'unready' && observed.retirement) {
        const { build, generation, partition } = observed.retirement;
        after.push('retiring', build, generation, partition);
      } else if (observed.status === 'changed' && prior?.state === 'progress') after.push('restart');
      else if (observed.status !== 'projected') throw unavailable('Search writer Source projection is unavailable');
      else if (!observed.projection) after.push('withheld');
      else {
        const { status, frontier } = observed.projection;
        if (status === 'progress' && isDeepStrictEqual(frontier, prior?.frontier))
          throw unavailable('Search writer Source projection made no progress');
        after.push(status, frontier.build, String(frontier.generation), frontier.continuation);
      }
    }
    const frontier = snapshotSearchIdentityReceivingFrontier({ after, segment: 0 });
    if (!frontier) throw unavailable('Search writer Source support exceeds its retained frontier bound');
    const expected = saved.projection?.transactionId ?? null;
    return {
      state: 'progress',
      async advance(tx) {
        if (((await retained(tx, basis, phase))?.transactionId ?? null) !== expected)
          throw unavailable('Search writer Source support was superseded');
        return frontier;
      },
    };
  };
}
