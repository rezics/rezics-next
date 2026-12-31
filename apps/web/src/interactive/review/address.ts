import type { InteractiveRequest } from '@rezics/operations/interactive-post';
import * as v from 'valibot';
import { localizeHref } from '../../paraglide/runtime.js';

export type Role = InteractiveRequest['list']['role'];

export const studioAddress = v.strictObject({
  role: v.exactOptional(v.picklist(['author', 'reviewer'])),
  approvalId: v.exactOptional(v.pipe(v.string(), v.uuid())),
});
export type StudioAddress = v.InferOutput<typeof studioAddress>;

export function interactiveStudioHref(role: Role = 'author', approvalId?: string) {
  const params = new URLSearchParams({ role });
  if (approvalId) params.set('approvalId', approvalId);
  return localizeHref('/studio/interactive?' + params);
}
