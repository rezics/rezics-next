import type { AccountActor } from '../request/access.ts';
import type { AdmissionReceipt, ManageAdmissionInput, OwnAdmissionInput } from './admission-contract.ts';
import { type AdmissionDependencies, conflict } from './admission-source.ts';
import { changeAdmission } from './admission-write.ts';
import { dispatchAcceptedInvitation, prepareRealmAdmission } from './join.ts';

type Context = { deadline: number; idempotencyKey: string };

export async function respondRealmAdmission(
  deps: AdmissionDependencies,
  actor: AccountActor,
  realmId: string,
  input: OwnAdmissionInput,
  context: Context,
): Promise<AdmissionReceipt> {
  const { id, state, operationId, workflowId } = await changeAdmission(deps, actor, realmId, input, context);
  if (state === 'accepted') {
    if (!operationId || !workflowId) throw conflict();
    await dispatchAcceptedInvitation(
      { ...deps, client: await deps.workClient() },
      { realmId, accountId: actor.accountId, operationId, workflowId },
    );
  }
  return { id, state, workflowId };
}

export async function manageRealmAdmission(
  deps: AdmissionDependencies,
  actor: AccountActor,
  realmId: string,
  input: ManageAdmissionInput,
  context: Context,
): Promise<AdmissionReceipt> {
  if (input.action === 'approve' || input.action === 'invite') {
    return prepareRealmAdmission(
      deps,
      actor,
      {
        realmId,
        accountId: input.accountId,
        decision: input.action === 'invite' ? { action: 'invite' } : { action: 'approve', id: input.id },
      },
      context,
    );
  }
  return changeAdmission(
    deps,
    actor,
    realmId,
    { action: input.action, accountId: input.accountId, id: input.id },
    context,
  );
}
