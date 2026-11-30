import type { ReviewedPersonRead } from '@rezics/client';
import {
  personComparison,
  type PersonReviewCommand,
  type PersonReviewPair,
  type PersonPublicationRequest,
  type PersonReviewTransport,
} from '../../../features/import-review/person-identity';
import { candidateFixture } from '../../../kernel/fake/subject-candidates';

const originals: PersonReviewPair = [
  { subject: '019a1100-0000-7000-8000-000000000018', source: 'bangumi', externalId: 'person:18' },
  { subject: '019a1100-0000-7000-8000-000000000027', source: 'vndb', externalId: 's27' },
];
const labels = ['Ren Akiyama', 'Akiyama Ren'] as const;
const operation = '019a1100-0000-7000-8000-000000000099';
const location = `/v1/subjectIdentityOperations/${operation}`;

export function personComparisonFixture(canConfirm: boolean) {
  const { publicRead, candidate } = candidateFixture();
  function read(index: 0 | 1): ReviewedPersonRead {
    const original = originals[index];
    const property = index === 0 ? 'wdt:P6298' : 'wdt:P3180';
    const value = index === 0 ? '18' : 's27';
    const identifier = {
      ...candidate.statement,
      id: original.subject,
      property: { id: property, data_type: 'string' as const },
      value: { type: 'value' as const, content: value },
      qualifiers: [],
      references: [],
    };
    return {
      ...publicRead,
      subject: {
        ...publicRead.subject,
        id: original.subject,
        type: 'schema:Person',
        labels: { en: labels[index] },
        statements: { [property]: [identifier] },
      },
      related: {},
      viewerActions: { state: 'available', actions: [{ action: 'subject:merge', operations: ['subject.merge'] }] },
      reviewedIdentity: canConfirm
        ? {
            ...original,
            property,
            value,
            revision: 1,
            securityRevision: '1',
            claimTransactionId: original.subject,
          }
        : null,
    };
  }
  const compared: PersonReviewPair[] = [];
  const merged: PersonReviewCommand[] = [];
  const publicationReads: PersonPublicationRequest[] = [];
  const reads = [read(0), read(1)] satisfies [ReviewedPersonRead, ReviewedPersonRead];
  const transport: PersonReviewTransport = {
    async compare(pair) {
      compared.push(pair);
      return personComparison(pair, reads);
    },
    async merge(command) {
      merged.push(command);
      return { ok: true, admission: { operation: { id: operation } }, location };
    },
    async publication(request) {
      publicationReads.push(request);
      if (publicationReads.length === 1) return { ok: true, state: 'pending' };
      return {
        ok: true,
        state: 'published',
        read: {
          ...reads[0],
          subject: {
            ...reads[0].subject,
            statements: { ...reads[0].subject.statements, ...reads[1].subject.statements },
          },
        },
      };
    },
  };
  return { originals, labels, transport, compared, merged, publicationReads };
}
