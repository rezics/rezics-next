import type { KernelClient } from '@rezics/client';
import { pickText, subjectOriginalLanguage } from '@rezics/composition';
import { unavailable, type Result } from './model';

export type SubjectChoice = { id: string; context: string; title: string; lang: string | null; type: string };
export type SubjectChoiceReader = (id: string, signal: AbortSignal) => Promise<SubjectChoice | null>;

/** One current Context reading. A redirect, different identity or withheld label cannot supply a choice. */
export async function readSubjectChoice(
  client: KernelClient,
  authorization: string,
  { id, context, locale, session }: { id: string; context: string; locale: string; session?: string },
  signal: AbortSignal,
): Promise<Result<SubjectChoice>> {
  try {
    signal.throwIfAborted();
    const response = await client.subjects({ id }).get({
      query: { context },
      headers: { authorization, ...(session ? { 'rezics-session-token': session } : {}) },
      fetch: { signal, redirect: 'manual', cache: 'no-store' },
    });
    signal.throwIfAborted();
    if (response.status !== 200 || response.error || !response.data) return unavailable;
    const subject = response.data.subject;
    if (
      subject.id !== id ||
      subject.context !== context ||
      !subject.labels ||
      typeof subject.labels !== 'object' ||
      Array.isArray(subject.labels) ||
      typeof subject.type !== 'string' ||
      !subject.type
    )
      return unavailable;
    const { text, lang } = pickText(subject.labels, locale, subjectOriginalLanguage(subject.statements));
    if (typeof text !== 'string' || !text.trim()) return unavailable;
    return { kind: 'ready', value: { id, context, title: text, lang, type: subject.type } };
  } catch {
    return unavailable;
  }
}
