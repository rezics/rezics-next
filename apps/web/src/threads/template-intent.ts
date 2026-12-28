import type { TemplateSource } from '@rezics/document/template-library';
import { detailAddress, templateId } from '../templates/address';

export type TemplateInvitation = { source: TemplateSource; inputs?: Record<string, unknown> };

/** A fragment is a request to open a preview. It never supplies a document or authorizes a command. */
export function templateIntent(hash: string): TemplateSource | null {
  const match = /^#?template=([a-f0-9-]{36})\.([1-9][0-9]{0,9})$/.exec(hash);
  if (!match || !templateId.test(match[1]!)) return null;
  const { revision } = detailAddress({ revision: match[2] });
  return revision ? { id: match[1]!, revision: Number(revision) } : null;
}
