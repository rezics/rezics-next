import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { candidateAuthorization, expectedCandidateReader } from '../../subject/candidate-admission';
import { readRelationEvidence, type RelationEvidenceRead } from './relation-evidence';
import { relationEvidenceSlot, relationEvidenceUuid } from './relation-evidence-address';

/** Explicitly opened evidence stays private to this visit, including anonymous reads. */
export const loadRelationEvidence = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid relation evidence address');
    const value = input as Record<string, unknown>;
    const slot = relationEvidenceSlot(value.property, value.target, value.key);
    if (
      typeof value.subject !== 'string' ||
      !relationEvidenceUuid.test(value.subject) ||
      typeof value.locale !== 'string' ||
      value.locale.length > 35 ||
      !slot ||
      (value.cursor !== undefined && (typeof value.cursor !== 'string' || !value.cursor || value.cursor.length > 8192))
    )
      throw new Error('Invalid relation evidence address');
    return {
      ...slot,
      subject: value.subject,
      locale: value.locale,
      expectedReader: value.expectedReader === null ? null : expectedCandidateReader(value),
      ...(typeof value.cursor === 'string' ? { cursor: value.cursor } : {}),
    };
  })
  .handler(async ({ data }): Promise<RelationEvidenceRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const authorization = data.expectedReader === null ? undefined : await candidateAuthorization(data.expectedReader);
    if (authorization === null) return { kind: 'denied' };
    const { kernelClient } = await import('../../kernel/client');
    return readRelationEvidence(kernelClient(data.locale), data, authorization, getRequest().signal);
  });
