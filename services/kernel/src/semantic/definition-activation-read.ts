import type { CommandTransaction } from '../command/command.ts';
import { sharedDefinitionActivationLock } from './definition-activation-admission.ts';

/** Hold the Global Terms head stable until the caller's publication transaction ends. */
export async function lockSharedDefinitionActivation(tx: CommandTransaction) {
  await tx.query(sharedDefinitionActivationLock);
}
