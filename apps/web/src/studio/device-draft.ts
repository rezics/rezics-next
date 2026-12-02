import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import type { StudioRevision } from './contract';

export type DeviceDraftScope = Readonly<{
  accountId: string;
  authorizationEpoch: string;
  projectId: string;
  postId: string;
}>;

export type DeviceDraft = Readonly<{
  base: StudioRevision;
  local: Readonly<{ title: string; body: DocumentSnapshot; mediaIds: readonly string[] }>;
  current?: StudioRevision;
  receipt?: StudioRevision;
  submission?: 'unknown';
}>;

export type DeviceDraftEntry = Readonly<{ token: string; draft: DeviceDraft }>;

export const deviceDraftVersion = 1;
// Four native-sized Documents, working copy headroom, and revision metadata.
export const deviceDraftByteLimit = 16 * 1024 * 1024;

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(256));
const manuscript = {
  title: v.string(),
  body: v.custom<DocumentSnapshot>(checkDocument),
  mediaIds: v.array(id),
};
const revision = v.strictObject({
  ...manuscript,
  exact: v.strictObject({
    postId: id,
    revisionId: id,
    sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  }),
  savedAt: v.pipe(
    v.string(),
    v.check((value) => Number.isFinite(Date.parse(value))),
  ),
});
const payload = v.strictObject({
  base: revision,
  local: v.strictObject(manuscript),
  current: v.exactOptional(revision),
  receipt: v.exactOptional(revision),
  submission: v.exactOptional(v.literal('unknown')),
});

export function deviceDraftAddress(scope: DeviceDraftScope): string | null {
  const { accountId, authorizationEpoch, projectId, postId } = scope;
  const coordinates = [accountId, authorizationEpoch, projectId, postId];
  return coordinates.every((coordinate) => v.is(id, coordinate)) ? JSON.stringify(coordinates) : null;
}

export function parseDeviceDraft(value: unknown, postId: string): DeviceDraft | null {
  const parsed = v.safeParse(payload, value);
  if (!parsed.success) return null;
  const { base, current, receipt } = parsed.output;
  if ([base, current, receipt].some((value) => value && value.exact.postId !== postId)) return null;
  return parsed.output;
}
