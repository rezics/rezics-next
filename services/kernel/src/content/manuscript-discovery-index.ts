import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { noEffect, runCommand } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import type { Effect } from '../events/effects.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { admitWorkEventEnvelope } from './core/index.ts';
import { HOSTED_CHAPTER_EVENTS } from './hosted-chapters-events.ts';
import { discoveryChanged } from './manuscript-discovery-events.ts';
import project from './manuscript-discovery-project.sql';
import source from './manuscript-discovery-source.sql';
import committed from './read-outbox-event-index.sql';

/** Read only the exact consent on its writer. A delayed activation either
 * observes retirement here or loses to its tombstone on the locator writer. */
export function createManuscriptDiscoveryEffect(pool: Pool): Effect {
  return {
    name: 'content_manuscript_discovery',
    types: [discoveryChanged],
    async run(event) {
      if (event.type !== discoveryChanged || !Value.Check(HOSTED_CHAPTER_EVENTS[discoveryChanged], event.data))
        throw new TypeError('Invalid discovery event');
      const { catalogueId, decisionId } = event.data;
      const identity = admitWorkEventEnvelope(event);
      const home = routeOf(catalogueId);
      if (!identity || home === null || event.subject !== catalogueId || partitionOf(home) !== identity.partition)
        throw new TypeError('Invalid discovery source');
      if (decisionId === null) return;
      const route = routeOf(decisionId);
      if (route === null) throw new TypeError('Invalid discovery decision');
      const { value: key } = await runCommand(
        pool,
        { maintenance: true, partition: identity.partition },
        async (tx) => {
          const events = await committed.run(tx, {
            partition_no: identity.partition,
            epoch: identity.epoch,
            position: identity.position,
            id: event.id,
            type: discoveryChanged,
            subject: catalogueId,
            data: jsonParameter(event.data),
          });
          if (events.length !== 1) throw new Error('Missing committed discovery decision');
          const row = await source.run(tx, { route: home, catalogue_id: catalogueId, decision_id: decisionId });
          return noEffect(row?.title_key ?? null);
        },
      );
      await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
        const written = await project.run(tx, {
          route,
          decision_id: decisionId,
          catalogue_id: key ? catalogueId : null,
          title_key: key,
        });
        if (!written) return noEffect(null);
        return {
          value: null,
          events: [
            { type: 'com.rezics.content.manuscript.discovery.projected.v1', subject: decisionId, data: { decisionId } },
          ],
        };
      });
    },
  };
}
