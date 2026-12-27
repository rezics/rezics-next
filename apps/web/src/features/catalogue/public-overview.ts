import type { KernelClient } from '@rezics/client';
import { requestLanguages } from '../../kernel/languages';
import type { SubjectPageData } from '../pages/page-model';
import { cataloguePageBody } from '../pages/page-read-failure';
import { subjectBody } from '../pages/subject-read';
import { candidateContext } from './candidate-context';

/** Hosts provide a fresh anonymous client, an approved Subject and a bounded read lifetime. */
export async function readPublicOverview(
  client: KernelClient,
  id: string,
  locale: string,
  signal: AbortSignal,
): Promise<SubjectPageData | undefined> {
  if (
    signal.aborted ||
    typeof id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
  )
    return;
  const result = await client.pages.$read.post(
    { target: { subject: id }, languages: requestLanguages(locale) },
    { fetch: { credentials: 'omit', redirect: 'manual', cache: 'no-store', signal } },
  );
  if (signal.aborted || result.status !== 200 || !result.data || !('reads' in result.data)) return;
  const { account, viewer, context, subject } = result.data;
  if (
    account ||
    subject !== id ||
    (context && (context.id !== candidateContext || context.population.kind !== 'global')) ||
    !viewer ||
    viewer.account ||
    ('state' in viewer
      ? viewer.state !== 'anonymous' || viewer.context !== candidateContext
      : viewer.kind !== 'anonymous')
  )
    return;

  const page = cataloguePageBody(result.data) as SubjectPageData;
  const body = subjectBody(page);
  if (!body || body.account || body.subject.context !== candidateContext || body.subject.id !== id) return;
  return page;
}
