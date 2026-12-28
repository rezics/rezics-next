import type { QueryClient } from '@tanstack/react-query';
import * as v from 'valibot';
import { readRealmSetup } from './realm-actions';
import { captureRealmSetupInitialAdmission, type RealmSetupInitialAdmission } from './realm-setup-lifetime';
import { setupReadSchema } from './realm-setup';

type SetupReadDependencies = v.InferOutput<typeof setupReadSchema>;

export function realmSetupSearch(search: Record<string, unknown>) {
  return v.parse(setupReadSchema, typeof search.realmId === 'string' ? { realmId: search.realmId } : {});
}

/** Capture the original cache observation before the unchanged server reader starts. */
export async function loadRealmSetupRoute(
  queryClient: QueryClient,
  deps: SetupReadDependencies,
): Promise<{ initial: Awaited<ReturnType<typeof readRealmSetup>>; admission: RealmSetupInitialAdmission }> {
  const admission = captureRealmSetupInitialAdmission(queryClient);
  const initial = await readRealmSetup({ data: deps });
  return { initial, admission };
}
