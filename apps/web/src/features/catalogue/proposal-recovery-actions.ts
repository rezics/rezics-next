import { createServerFn } from '@tanstack/react-start';
import { kernelClient } from '../../kernel/client';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { originalReaderInput } from './editor-reader-input';
import { proposalRecoveryInput, readWithdrawnProposals, type ProposalRecoveryRead } from './proposal-recovery';

export const readOwnWithdrawnProposals = createServerFn({ method: 'POST', strict: false })
  .validator(originalReaderInput(proposalRecoveryInput))
  .handler(async ({ data }): Promise<ProposalRecoveryRead> => {
    const authorization = await candidateAuthorization(data.expectedReader);
    if (!authorization) return { kind: 'denied' };
    return readWithdrawnProposals(kernelClient(), data.expectedReader, authorization, data);
  });
