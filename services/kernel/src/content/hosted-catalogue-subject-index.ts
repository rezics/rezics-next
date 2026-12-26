import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { HOSTED_CHAPTER_EVENTS } from './hosted-chapters-events.ts';
import openingSql from './hosted-catalogue-subject-opening.sql';
import upsertSql from './hosted-catalogue-subject-upsert.sql';

const visibility = 'com.rezics.content.manuscript.visibility.v1';
const projector = '00000000-0000-4000-8000-000000000001';
class UnchangedAssociation extends Error {}

function openingChange(event: CloudEvent) {
  if (event.type !== visibility || !Value.Check(HOSTED_CHAPTER_EVENTS[visibility], event.data))
    throw new TypeError('Invalid manuscript visibility event');
  const { catalogueId, revisionId, previousPublishedRevisionId, visibility: state } = event.data;
  const route = routeOf(catalogueId);
  const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const epoch = Number(source?.[2]);
  const position = /^\d{19}$/.test(event.sequence) ? BigInt(event.sequence) : 0n;
  if (
    route === null ||
    routeOf(revisionId) !== route ||
    (previousPublishedRevisionId !== null && routeOf(previousPublishedRevisionId) !== route) ||
    previousPublishedRevisionId === revisionId ||
    (state === 'draft' && previousPublishedRevisionId === null) ||
    event.subject !== catalogueId ||
    !source ||
    Number(source[1]) !== partitionOf(route) ||
    !Number.isSafeInteger(epoch) ||
    epoch > 2_147_483_647 ||
    position <= 0n ||
    position > 9_223_372_036_854_775_807n ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event.id)
  )
    throw new TypeError('Invalid manuscript visibility source');
  return {
    route,
    catalogueId,
    revisionId,
    previousPublishedRevisionId,
    active: state === 'published',
    epoch,
    position: position.toString(),
  };
}

/** Touch both sides of a switch. A withdrawal may copy a pending private
 * edit, so only the previously published opening can name its Subjects. */
async function openingSubjects(pool: Pool, change: ReturnType<typeof openingChange>) {
  return withConnection(pool, async (client) => {
    const home = await readPartition(client, partitionOf(change.route));
    if (!home || home.writeState === 'moved') throw new Error('Manuscript home is unavailable');
    const revisionIds = change.active ? [change.revisionId] : [];
    if (change.previousPublishedRevisionId) revisionIds.push(change.previousPublishedRevisionId);
    const rows = await openingSql.run(client, {
      route: change.route,
      catalogue_id: change.catalogueId,
      revision_ids: revisionIds,
    });
    if (rows.length !== revisionIds.length || rows.some((row) => row.subject_ids.length > 128))
      throw new Error('Invalid manuscript opening revision');
    const published = rows.find((row) => row.revision_id === change.revisionId);
    return {
      affected: [...new Set(rows.flatMap((row) => row.subject_ids))].sort(),
      active: new Set(published?.subject_ids),
    };
  });
}

/** One replayable command per Subject partition. The source checkout is
 * released before any projection write, including same-home delivery. */
export function createHostedCatalogueSubjectEffect(pool: Pool): Effect {
  return {
    name: 'content_hosted_catalogue_subject',
    types: [visibility],
    async run(event) {
      const change = openingChange(event);
      const groups = new Map<number, Map<number, string[]>>();
      const { affected, active } = await openingSubjects(pool, change);
      for (const subjectId of affected) {
        if (subjectId === null) throw new TypeError('Missing manuscript Subject');
        const route = routeOf(subjectId);
        if (route === null) throw new TypeError('Invalid manuscript Subject');
        const partition = partitionOf(route);
        const group = groups.get(partition) ?? new Map<number, string[]>();
        const subjects = group.get(route) ?? [];
        subjects.push(subjectId);
        group.set(route, subjects);
        groups.set(partition, group);
      }
      const digest = createHash('sha256').update(JSON.stringify(change)).digest();
      for (const [partition, group] of groups) {
        const receipt = {
          kind: 'content.hosted-catalogue-subject.project',
          key: `${event.id}:${partition}`,
          digest,
        };
        try {
          await runCommand(
            pool,
            { maintenance: true, principal: { kind: 'account', id: projector }, partition, receipt },
            async (tx) => {
              const written: string[] = [];
              for (const [route, subjectIds] of group) {
                const rows = await upsertSql.run(tx, {
                  route,
                  catalogue_id: change.catalogueId,
                  active: subjectIds.map((id) => active.has(id)),
                  source_epoch: change.epoch,
                  source_position: change.position,
                  subject_ids: subjectIds,
                });
                for (const row of rows) {
                  if (!row.subject_id) throw new Error('Missing projected Subject identity');
                  written.push(row.subject_id);
                }
              }
              if (!written.length) throw new UnchangedAssociation();
              return {
                value: null,
                events: written.map((subjectId) => ({
                  type: 'com.rezics.content.hosted-catalogue-subject.projected.v1',
                  subject: subjectId,
                  data: {
                    subjectId,
                    catalogueId: change.catalogueId,
                    sourceEpoch: change.epoch,
                    sourcePosition: change.position,
                  },
                })),
              };
            },
          );
        } catch (error) {
          if (!(error instanceof UnchangedAssociation)) throw error;
        }
      }
    },
  };
}
