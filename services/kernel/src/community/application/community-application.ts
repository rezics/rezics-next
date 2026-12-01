import type { CommunityApplication, CommunityApplicationPorts } from '../contract/index.ts';
import { deadlineElapsed, remainingBudgetMs } from '../core/index.ts';
import { readPublicationPreparation } from './publication-preparation.ts';

/** Use cases over Community-owned ports. Downstream implementations are never imported here. */
export function createCommunityApplication(ports: CommunityApplicationPorts): CommunityApplication {
  return Object.freeze({
    ports,
    ambient: ports.ambient,
    elapsed: (deadline) => deadlineElapsed(ports.ambient.deadlineNow(), deadline),
    remainingBudgetMs: (deadline) => remainingBudgetMs(ports.ambient.deadlineNow(), deadline),
    effects: (operands) => ports.effects.effects(operands),
    readPublicationPreparation: (input) => readPublicationPreparation(ports.publicationPreparation, input),
    stageCrossHomePublication: (input) => ports.publicationCustody.stage(input),
    finalizeCrossHomePublication: (input) => ports.publicationCustody.finalize(input),
    publishCrossHomePublication: async (input) => {
      // Recover a Realm receipt or finish an existing dispatch before asking Work to stage again.
      const current = await ports.publicationCustody.finalize(input);
      if (current.kind !== 'preparing') return current;
      const staged = await ports.publicationCustody.stage(input);
      if (staged.kind !== 'recorded') return staged;
      return ports.publicationCustody.finalize(input);
    },
    abortCrossHomePublication: (input) => ports.publicationCustody.abort(input),
    createMembership: (dependencies) => ports.access.createMembership(dependencies),
    createParticipation: (input) => ports.access.createParticipation(input),
  });
}
