import type { KernelClient } from '@rezics/client';
import { requestLanguages } from '../../kernel/languages.ts';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type RouteDocument = {
  root: { props: { [key: string]: JsonValue } };
  content: { type: string; props: { id: string; [key: string]: JsonValue } }[];
};

export type RoutePageData = {
  route: string;
  subject?: string;
  profile: string;
  template: { scope: 'base' | 'generic' | 'route' | 'type'; key: string | null };
  document: RouteDocument;
  reads: Record<string, { status: number; body: JsonValue; headers?: Record<string, string> }>;
};

export type RoutePageLoad =
  | { kind: 'missing' }
  | { kind: 'page'; page: RoutePageData }
  | { kind: 'preparing'; status: number; code: string; retryAfter?: string }
  | { kind: 'rejected'; status: number; code: string; retryAfter?: string }
  | { kind: 'unavailable'; status?: number; code: string; retryAfter?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function problemCode(value: unknown): string {
  return isRecord(value) && typeof value.code === 'string' && value.code ? value.code : 'internal_error';
}

/** One `pages.read` for a route; an omitted locale leaves the read's labels available to the renderer. */
export async function loadRoutePage(client: KernelClient, route: string, locale?: string): Promise<RoutePageLoad> {
  let result: Awaited<ReturnType<typeof client.pages.$read.post>>;
  try {
    result = await client.pages.$read.post({
      target: { route },
      ...(locale === undefined ? {} : { languages: requestLanguages(locale) }),
    });
  } catch (error) {
    if (error instanceof TypeError) return { kind: 'unavailable', code: 'dependency_unavailable' };
    throw error;
  }
  if (result.status === 404) return { kind: 'missing' };
  if (result.status === 200 && result.data) {
    const page = result.data as Omit<RoutePageData, 'route'>;
    return { kind: 'page', page: { ...page, route } };
  }
  const code = problemCode(result.error?.value ?? result.data);
  const hint = new Headers(result.headers).get('retry-after');
  const failure = { status: result.status, code, ...(hint ? { retryAfter: hint } : {}) };
  if (result.status === 202 || code === 'presentation_not_ready') return { kind: 'preparing', ...failure };
  if (result.status >= 500) return { kind: 'unavailable', ...failure };
  if (result.status >= 400) return { kind: 'rejected', ...failure };
  throw new Error(`Unexpected pages.read response: ${result.status}`);
}
