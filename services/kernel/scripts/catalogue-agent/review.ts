import { createHash } from 'node:crypto';
import type { SubjectRead } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { routeOf } from '../../src/route/contract.ts';
import { seal, unseal, type KeyRing } from '../../src/tokens/seal.ts';
import { profile, requireReview, type Deployment, type Target } from './deployment.ts';

const pageSize = 8;
const lifetime = 15 * 60 * 1000;
const release = /^sha256:[0-9a-f]{64}$/;
const revision = (n: number) => Number.isSafeInteger(n) && n > 0;
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function inspect(data: SubjectRead, target: Target, index: number, offset: number) {
  const { subject, collection, summary } = data;
  requireReview(
    subject?.id === target.subject &&
    subject.context === PAGE_GLOBAL_CONTEXT &&
    release.test(subject.release) &&
    revision(subject.revision) &&
    collection?.subjectOwner !== 'library' &&
    (!summary || (summary.id === subject.id && summary.type === subject.type)) &&
    subject.statements &&
    typeof subject.statements === 'object' &&
    !Array.isArray(subject.statements),
  );
  const group = Object.hasOwn(subject.statements, target.property) ? subject.statements[target.property] : [];
  requireReview(Array.isArray(group) && (offset === 0 || offset < group.length));
  const observed = group.slice(offset, offset + pageSize);
  const candidates = observed.flatMap((statement) => {
    const { id, rank, property, references, rezics, value } = statement;
    requireReview(
      routeOf(id) !== null &&
      property.id === target.property &&
      ['normal', 'preferred', 'deprecated'].includes(rank) &&
      ['value', 'somevalue', 'novalue'].includes(value.type) &&
      Array.isArray(references) &&
      release.test(rezics.release) &&
      revision(rezics.revision),
    );
    if (references.length || rank === 'deprecated' || value.type !== 'value' || property.data_type === 'document')
      return [];
    return [{
      statement: id,
      rank,
      revision: rezics.revision,
      release: rezics.release,
      visibleReferences: 0,
      suggestion: 'check_for_citation',
    }];
  });
  const evidence = {
    scope: 'public_global_subject_preview',
    source: 'subject.get',
    context: PAGE_GLOBAL_CONTEXT,
    language: 'en',
    subject: target.subject,
    property: target.property,
    revision: subject.revision,
    release: subject.release,
    index,
    offset,
    inspected: observed.length,
    previewSize: group.length,
    candidates,
  };
  // Bind the whole selected preview across offsets. Free text, values and source URLs stay out of the packet.
  const snapshot = digest([subject.id, subject.type, subject.revision, subject.release, target.property, group]);
  return { evidence, snapshot, more: offset + observed.length < group.length };
}

export type Operation =
  | { kind: 'prepare'; resume?: string }
  | { kind: 'follow-up' | 'dismiss'; ticket: string; evidence: unknown };

export type ReviewHost = {
  deployment: Deployment;
  keys: KeyRing;
  authorize: (accountId: string) => Promise<string>;
  read: (id: string) => Promise<SubjectRead>;
  now: () => number;
};

type Receipt = { index: number; offset: number; snapshot?: string; expires: number; evidence?: string };

/** Exactly one page and one authenticated human per invocation. A receipt never supplies authority. */
export async function reviewPage(host: ReviewHost, operation: Operation) {
  const { deployment: batch, keys, now } = host;
  const preparing = operation.kind === 'prepare';
  const actor = preparing ? batch.operator : batch.editor;
  const authority = await host.authorize(actor);
  const scope = 'catalogue-review/v1/' + digest([profile, batch, authority]);
  const token = preparing ? operation.resume : operation.ticket;
  let receipt: Receipt | undefined;
  if (token !== undefined) {
    const purpose = preparing ? '/continue' : '/editor';
    receipt = unseal(keys, scope + purpose, token) as Receipt | undefined;
    requireReview(receipt && receipt.expires > now());
    if (!preparing) requireReview(receipt.evidence === digest(operation.evidence));
  }
  requireReview(preparing || receipt?.snapshot);
  const { index, offset } = receipt ?? { index: 0, offset: 0 };
  const target = batch.targets[index];
  requireReview(target);
  const { evidence, snapshot, more } = inspect(await host.read(target.subject), target, index, offset);
  requireReview(!receipt?.snapshot || receipt.snapshot === snapshot);
  requireReview((await host.authorize(actor)) === authority);
  const at = now();
  requireReview(!receipt || receipt.expires > at);
  const expires = at + lifetime;
  if (preparing) {
    const ticket = seal(keys, scope + '/editor', { index, offset, snapshot, evidence: digest(evidence), expires });
    return { state: 'awaiting_editor' as const, evidence, ticket, expires };
  }
  requireReview(receipt?.evidence === digest(evidence));
  const next = more ? { index, offset: offset + pageSize, snapshot } : { index: index + 1, offset: 0 };
  return {
    state: 'reviewed' as const,
    evidence,
    disposition: operation.kind,
    resume: next.index === batch.targets.length ? null : seal(keys, scope + '/continue', { ...next, expires }),
  };
}
