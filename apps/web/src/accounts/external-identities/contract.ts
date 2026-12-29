export type Contribution = {
  postId: string;
  threadId: string;
  revisionId: string;
  title: string;
  text: string;
  createdAt: string;
};
export type Connection = { linkId: string; linkedAt: string };
export type Request =
  | { op: 'list' }
  | { op: 'link'; key: string; state: string }
  | { op: 'unlink'; key: string; linkId: string }
  | { op: 'page'; linkId: string; before?: string }
  | { op: 'claim'; key: string; linkId: string; postId: string; threadId: string; revisionId: string };
export type Response =
  | { kind: 'status'; telegram: Connection | null; authorizeUrl: string | null }
  | { kind: 'posts'; items: Contribution[]; next: string | null }
  | { kind: 'changed' }
  | { kind: 'failed' };
