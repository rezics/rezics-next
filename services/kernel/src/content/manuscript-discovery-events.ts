import type { CommandEvent, CommandTransaction } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import retire from './manuscript-discovery-retire.sql';

export const discoveryChanged = 'com.rezics.content.manuscript.discovery.changed.v1';

export function discoveryEvent(catalogueId: string, decisionId: string | null): CommandEvent {
  return { type: discoveryChanged, subject: catalogueId, data: { catalogueId, decisionId } };
}

export async function retireDiscovery(tx: CommandTransaction, catalogueId: string, missingTitleOnly = false) {
  const row = await retire.run(tx, {
    route: routeOf(catalogueId)!,
    catalogue_id: catalogueId,
    missing_title_only: missingTitleOnly,
  });
  return row?.enabled ? [discoveryEvent(catalogueId, row.decision_id)] : [];
}
