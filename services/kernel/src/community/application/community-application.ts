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
    createMembership: (dependencies) => ports.access.createMembership(dependencies),
    createParticipation: (input) => ports.access.createParticipation(input),
  });
}
