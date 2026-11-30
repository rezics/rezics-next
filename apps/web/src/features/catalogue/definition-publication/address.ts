import type { PublicationScope } from './model';

export function publicationAddress(value: unknown): { scope: PublicationScope; context?: string } {
  const input = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const context =
    typeof input.context === 'string' && /^[0-9a-f-]{36}$/i.test(input.context) ? input.context : undefined;
  return { scope: context ? 'context' : 'platform', ...(context ? { context } : {}) };
}
