import { partitionOf, routeOf } from '../../src/route/route.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';

/** An empty inbox alone cannot prove a new human activation. Require the
 * original completed delivery, its public graph identity and no open update. */
export function personActivationRead(accountId: string) {
  const route = routeOf(accountId)!;
  return {
    text: `SELECT 1 FROM core.outbox o
           JOIN core.history_event_consumer c USING(partition_no,position,event_seq)
           JOIN semantic.account_agent_subject a ON a.account_route=$3 AND a.account_id::text=o.subject
             AND a.route=$3 AND a.subject_id=$4 AND a.agent_id=$4
           JOIN semantic.subject s ON s.route=a.route AND s.subject_id=a.subject_id
           WHERE o.partition_no=$1 AND o.subject=$2 AND o.type='com.rezics.access.actor-activated.v1'
             AND c.consumer='account_agent' AND c.state='completed' AND c.coordinate_only
             AND c.workflow_id='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':account_agent'
             AND s.type='schema:Person' AND s.visibility='visible'
             AND NOT EXISTS (
               SELECT FROM core.history_event_consumer pending
               JOIN core.outbox event USING(partition_no,position,event_seq)
               WHERE pending.partition_no=$1 AND pending.consumer='account_agent'
                 AND event.subject=$2 AND pending.state='open'
             ) LIMIT 1`,
    values: [partitionOf(route), accountId, route, accountAgentId(accountId)],
  };
}
