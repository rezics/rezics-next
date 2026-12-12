import { createServerFn } from '@tanstack/react-start';
import { kernelClient } from '../../kernel/client';
import { candidateAuthorization } from '../../subject/candidate-admission';
import type { CandidateViewerActions } from '../../subject/candidate-contract';
import { originalReaderInput } from './editor-reader-input';
import { readCorrectionActions } from './statement-editor';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** One operation projection for the already-read Subject and Global Context. Commands reauthorize separately. */
export const loadProfileCorrectionActions = createServerFn({ method: 'POST', strict: false })
  .validator(
    originalReaderInput((input: { id: string }) => {
      if (typeof input.id !== 'string' || !uuid.test(input.id) || Object.keys(input).length !== 1)
        throw new Error('Invalid profile identity');
      return { id: input.id };
    }),
  )
  .handler(async ({ data }): Promise<CandidateViewerActions> => {
    const authorization = await candidateAuthorization(data.expectedReader);
    return readCorrectionActions(kernelClient(), authorization ?? undefined, data.id);
  });
