import type { ExternalContributionPage, ExternalIdentityStatus } from '@rezics/client';

export type { ExternalContribution as Contribution } from '@rezics/client';
export type Connection = NonNullable<ExternalIdentityStatus['telegram']>;
export type Request =
  | { op: 'list' }
  | { op: 'link'; key: string; state: string }
  | { op: 'unlink'; key: string; linkId: string }
  | { op: 'page'; linkId: string; before?: string }
  | { op: 'claim'; key: string; linkId: string; postId: string; threadId: string; revisionId: string };
export type Response =
  | ({ kind: 'status' } & ExternalIdentityStatus)
  | ({ kind: 'posts' } & ExternalContributionPage)
  | { kind: 'changed' }
  | { kind: 'unconfirmed' }
  | { kind: 'failed' };
