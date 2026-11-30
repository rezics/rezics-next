import { relationFacetProperty } from '@rezics/filter';
import type { Pool, PoolClient } from 'pg';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { SUBJECT_CANDIDATE_BATCH, type IndexedSubject, type SubjectSource } from '../search/source.ts';
import { activeRelease, readBaseReleases, readRelease, verifiedBaseRelease } from './definition-release-read.ts';
import { withoutFencedEntries } from './fences.ts';
import { currentReadSnapshot, withReadTransaction } from './read.ts';
import { indexedStatement, selectedRank } from './scope-leaf-selection.ts';
import { currentTermTuples } from './search-source-terms.ts';
import { withoutErasedStatementAgents } from './search-statement-attribution.ts';
import anchors from './search-candidate-anchors.sql';
import statements from './search-candidate-statements.sql';

const textProperties = ['schema:name', 'schema:alternateName', 'schema:inLanguage'];
const termLimit = 257;
const statementLimit = 65;

export function searchCandidatePage(
  pool: Pool,
  routeKey: Uint8Array | undefined,
  resume: (deadline: number, key: { route: number; id: string }) => Promise<void>,
) {
  async function read(
    input: readonly string[],
    includeTerms: boolean,
    deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
  ) {
    if (input.length > SUBJECT_CANDIDATE_BATCH) throw new RangeError('Subject candidate batch exceeds 256 keys');
    const ids = [...new Set(input)];
    const routes = ids.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new TypeError('Subject candidate must have a routed ID');
      return route;
    });
    if (!ids.length) return new Map<number, { partition: number; position: bigint; subjects: IndexedSubject[] }>();
    const inherited = currentReadSnapshot(pool);
    // A lexical role can discover selected statements and their disclosure dependencies only
    // after reading the anchors. Capture both in its one owner snapshot, including native negatives.
    const readWindow = async (client: PoolClient) => {
      const rows = await nativeSourceQuery(
        client,
        anchors,
        {
          routes,
          subject_ids: ids,
          include_terms: includeTerms,
          require_release: Boolean(routeKey),
          properties: textProperties,
          term_limit: termLimit,
        },
        { name: 'semantic_candidate_anchor_terms_v1' },
      );
      const snapshots = new Map<number, { partition: number; position: bigint; subjects: IndexedSubject[] }>();
      if (rows.length !== ids.length) throw new Error('Missing Subject candidate home');
      const headers = rows.flatMap((row, index) => {
        if (row.requestedId !== ids[index] || row.route !== routes[index] || row.route === null)
          throw new Error('Unexpected Subject candidate home');
        const partition = partitionOf(row.route);
        if (row.writeState === null || row.position === null) throw new CommandUnavailableError('fenced', partition);
        if (row.writeState === 'moved') throw new CommandUnavailableError('moved', partition, row.movedTo);
        if (!snapshots.has(partition))
          snapshots.set(partition, { partition, position: BigInt(row.position), subjects: [] });
        if (row.id === null) return [];
        if (row.id !== row.requestedId || row.type === null || row.visibility === null || row.securityRevision === null)
          throw new Error('Incomplete Subject candidate anchor');
        return [
          {
            ...row,
            id: row.id,
            route: row.route,
            type: row.type,
            visibility: row.visibility,
            securityRevision: row.securityRevision,
          },
        ];
      });
      const pending = headers.find((row) => !row.ready);
      if (pending) return { pending } as const;

      const subjects = new Map<string, IndexedSubject>();
      for (const row of headers) {
        const tuples = (row.terms ?? []) as Parameters<typeof currentTermTuples>[0];
        if (tuples.length >= termLimit) return null;
        const subject: IndexedSubject = {
          id: row.id,
          type: row.type,
          visibility: row.redirect ? 'hidden' : (row.visibility as IndexedSubject['visibility']),
          redirect: row.redirect,
          securityRevision: Number(row.securityRevision),
          ...currentTermTuples(tuples),
          statements: [],
        };
        snapshots.get(partitionOf(row.route))!.subjects.push(subject);
        subjects.set(subject.id, subject);
      }
      if (!includeTerms || !headers.length) return { snapshots } as const;

      // Relational names require the complete relation reader and its fences.
      const digest = rows[0]?.digest;
      if (digest) {
        let release = verifiedBaseRelease(digest);
        if (!release) {
          release = (await activeRelease(client))?.release;
          if (!release) throw new Error('Active definition release is missing');
        }
        if (textProperties.some((property) => relationFacetProperty(release, property))) return null;
      }
      if (!headers.some((row) => row.hasStatements)) return { snapshots } as const;
      if (!inherited) await client.query('SET LOCAL enable_seqscan = off');
      const keys = { routes: headers.map(({ route }) => route), subject_ids: headers.map(({ id }) => id) };
      const selected = (
        await nativeSourceQuery(client, statements, {
          ...keys,
          properties: textProperties,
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
      for (const digest of digests) if (!releases.has(digest)) releases.set(digest, await readRelease(client, digest));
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
    };
    // Both projections seek the same routed keys. Reuse their parameterized
    // plan across batch sizes and limit the setting to this native snapshot.
    const result = await withReadTransaction(pool, readWindow, deadline, { genericPlans: true });
    if (result?.pending) {
      if (!inherited) await resume(deadline, result.pending);
      throw new CommandUnavailableError('contention', partitionOf(result.pending.route));
    }
    return result?.snapshots ?? null;
  }

  const readAnchors: NonNullable<SubjectSource['readAnchors']> = async (ids, deadline) => {
    const result = (await read(ids, false, deadline))!;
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
    read(ids, true, deadline);
  return { readAnchors, readCandidateTerms };
}
