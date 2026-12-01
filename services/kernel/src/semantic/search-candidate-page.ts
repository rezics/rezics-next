import { relationFacetProperty } from '@rezics/filter';
import type { Pool } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readPartitions } from '../partition/partition.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SUBJECT_CANDIDATE_BATCH, type IndexedSubject, type SubjectSource } from '../search/source.ts';
import { activeRelease, readBaseReleases, readRelease } from './definition-release-read.ts';
import { withoutFencedEntries } from './fences.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import { indexedStatement, selectedRank } from './scope-leaf-selection.ts';
import { currentTerms } from './search-source-terms.ts';
import { withoutErasedStatementAgents } from './search-statement-attribution.ts';
import anchors from './search-candidate-anchors.sql';
import terms from './search-candidate-terms.sql';
import statements from './search-candidate-statements.sql';

const textProperties = ['schema:name', 'schema:alternateName', 'schema:inLanguage'];
const bookFilterProperties = [...textProperties, 'schema:wordCount'];
const termLimit = 257;
const statementLimit = 65;

export function searchCandidatePage(
  pool: Pool,
  routeKey: Uint8Array | undefined,
  resume: (deadline: number, key: { route: number; id: string }) => Promise<void>,
) {
  async function read(
    input: readonly string[],
    properties: readonly string[] | undefined,
    deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
  ) {
    if (input.length > SUBJECT_CANDIDATE_BATCH) throw new RangeError('Subject candidate batch exceeds 256 keys');
    const ids = [...new Set(input)];
    const routes = ids.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new TypeError('Subject candidate must have a routed ID');
      return route;
    });
    const homes = [...new Set(routes.map(partitionOf))];
    if (!ids.length) return new Map<number, { partition: number; position: bigint; subjects: IndexedSubject[] }>();
    const inherited = currentReadSnapshot(pool);
    const result = await withReadTransaction(
      pool,
      async (client) => {
        // Keep all window statements on exact key seeks, including a narrow but
        // very dense home. An inherited snapshot keeps the owner's planner settings.
        if (!inherited) await client.query('SET LOCAL enable_seqscan = off');
        const partitions = new Map((await readPartitions(client, homes)).map((row) => [row.partitionNo, row]));
        const snapshots = new Map(
          homes.map((partition) => {
            const row = partitions.get(partition);
            if (!row) throw new CommandUnavailableError('fenced', partition);
            if (row.writeState === 'moved') throw new CommandUnavailableError('moved', partition, row.movedTo);
            return [partition, { partition, position: row.position, subjects: [] as IndexedSubject[] }] as const;
          }),
        );
        const headers = await nativeSourceQuery(client, anchors, { routes, subject_ids: ids });
        const pending = headers.find((row) => !row.ready);
        if (pending) return { pending } as const;

        const subjects = new Map<string, IndexedSubject>();
        for (const row of headers) {
          const subject: IndexedSubject = {
            id: row.id,
            type: row.type,
            visibility: row.redirect ? 'hidden' : (row.visibility as IndexedSubject['visibility']),
            redirect: row.redirect,
            securityRevision: Number(row.securityRevision),
            labels: [],
            aliases: [],
            descriptions: [],
            statements: [],
          };
          snapshots.get(partitionOf(row.route))!.subjects.push(subject);
          subjects.set(subject.id, subject);
        }
        if (!properties || !headers.length) return { snapshots } as const;

        // Relational names require the complete relation reader and its fences.
        const runtime = routeKey && (await activeRelease(client));
        if (runtime && properties.some((property) => relationFacetProperty(runtime.release, property))) return null;
        if (
          properties === bookFilterProperties &&
          (!runtime || !relationFacetProperty(runtime.release, 'schema:keywords'))
        )
          return null;
        const keys = { routes: headers.map(({ route }) => route), subject_ids: headers.map(({ id }) => id) };
        const facts = Map.groupBy(
          await nativeSourceQuery(client, terms, { ...keys, term_limit: termLimit }),
          (row) => row.id,
        );
        if ([...facts.values()].some((rows) => rows.length === termLimit)) return null;
        for (const [id, rows] of facts) {
          const subject = id === null ? undefined : subjects.get(id);
          if (!subject) throw new Error('Unexpected Subject candidate terms');
          Object.assign(subject, currentTerms(rows));
        }

        const selected = (
          await nativeSourceQuery(client, statements, {
            ...keys,
            properties: [...properties],
            property_limit: statementLimit,
          })
        ).map((row) => {
          const { route, subject_id, slot_id, candidate_id, property, ordinal, release, candidate_count } = row;
          if (
            route === null ||
            subject_id === null ||
            slot_id === null ||
            candidate_id === null ||
            property === null ||
            ordinal === null ||
            release === null ||
            candidate_count === null
          )
            throw new Error('Incomplete Subject candidate statement');
          return { ...row, route, subject_id, slot_id, candidate_id, property, ordinal, release, candidate_count };
        });
        if (selected.some((row) => Number(row.candidate_count) >= statementLimit)) return null;
        const visible: typeof selected = [];
        for (let offset = 0; offset < selected.length; offset += 256) {
          const batch = selected.slice(offset, offset + 256);
          visible.push(...(routeKey ? await withoutFencedEntries(client, routeKey, batch) : batch));
        }
        const digests = [...new Set(visible.map(({ release }) => release))];
        const releases = await readBaseReleases(client, digests);
        for (const digest of digests)
          if (!releases.has(digest)) releases.set(digest, await readRelease(client, digest));
        const normalized = visible.flatMap((row) => {
          const release = releases.get(row.release);
          if (!release) throw new Error(`Statement definition release ${row.release} is missing`);
          const rank = selectedRank(row.rank) ?? selectedRank((row.body as { rank?: unknown } | null)?.rank);
          const statement = rank && indexedStatement({ ...row, rank }, release);
          return statement ? [{ row, release, statement }] : [];
        });
        for (const { row, statement } of await withoutErasedStatementAgents(client, normalized))
          subjects.get(row.subject_id)!.statements.push(statement);
        return { snapshots } as const;
      },
      deadline,
    );
    if (result?.pending) {
      if (!inherited) await resume(deadline, result.pending);
      throw new CommandUnavailableError('contention', partitionOf(result.pending.route));
    }
    return result?.snapshots ?? null;
  }

  const readAnchors: NonNullable<SubjectSource['readAnchors']> = async (ids, deadline) => {
    const result = (await read(ids, undefined, deadline))!;
    return new Map(
      [...result].map(([partition, { position, subjects }]) => [
        partition,
        {
          partition,
          position,
          subjects: subjects.map(({ id, type, visibility, redirect, securityRevision }) => ({
            id,
            type,
            visibility,
            redirect,
            securityRevision,
          })),
        },
      ]),
    );
  };
  const readCandidateTerms: NonNullable<SubjectSource['readCandidateTerms']> = (ids, deadline) =>
    read(ids, textProperties, deadline);
  const readBookFilterCandidates: NonNullable<SubjectSource['readBookFilterCandidates']> = (ids, deadline) =>
    read(ids, bookFilterProperties, deadline);
  return { readAnchors, readCandidateTerms, readBookFilterCandidates };
}
