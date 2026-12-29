import { pickText } from '@rezics/composition';
import { notFound, redirect } from '@tanstack/react-router';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { candidateContext } from '../features/catalogue/candidate-context';
import { projectReleaseHref, readProjectRelease } from '../open-source-market/project-release-data';
import { m } from '../paraglide/messages.js';
import type { canonicalReleaseInput } from './release-address';
import { canonicalRedirect, subjectHref } from './subject-href';

export async function loadCanonicalRelease({ data }: { data: ReturnType<typeof canonicalReleaseInput> }) {
  setResponseHeader('cache-control', 'private, no-store');
  // A Realm is not a native Context override. Let the mounted reader explain its unsupported address.
  if (data.realm) return { id: data.id };
  const { subjectKernelClient } = await import('../features/pages/subject-queries');
  const { client, authorization } = await subjectKernelClient(data.locale, data.context);
  const read = (id: string) =>
    client.subjects({ id }).get({
      query: { context: data.context, language: data.locale },
      headers: authorization ? { authorization } : {},
      fetch: { redirect: 'manual' },
    });
  let current = await read(data.id);
  if (current.status === 308) {
    const body = current.data ?? current.error?.value;
    const target = body && 'redirect' in body ? body.redirect : undefined;
    if (!target || target.from !== data.id || typeof target.to !== 'string') throw notFound();
    current = await read(target.to);
  }
  if (current.status !== 200 || !current.data) return { id: data.id };
  if (current.data.subject.context !== data.context) return { id: data.id };
  const canonical = subjectHref(
    { id: current.data.subject.id, label: pickText(current.data.subject.labels, data.locale).text },
    data.locale,
  );
  if (canonical.params.id !== data.id || canonical.params.slug !== data.slug)
    throw redirect(canonicalRedirect(`${canonical.href}/release`, data.search, data.hash));
  const { id, type } = current.data.subject;
  // Only an anonymous public reading may supply the guest heading.
  const identity =
    authorization || data.context !== candidateContext
      ? undefined
      : {
          id,
          href: canonical.href,
          typeId: type,
          summary: current.data.summary,
          label:
            pickText(current.data.subject.labels, data.locale).text ||
            m.subject_value_unlabelled({}, { locale: data.locale as never }),
        };
  if (!data.launcher || data.context !== candidateContext) return { id, identity };
  // Distribution uses a separate anonymous client after the Global Subject is canonical.
  const { kernelClient } = await import('../kernel/client');
  const selected = await readProjectRelease(kernelClient(data.locale), id, data.launcher, getRequest().signal);
  const alternatives =
    selected?.state === 'unavailable'
      ? selected.alternatives.map(({ ref, version }) => ({
          id: ref.releaseId,
          href: projectReleaseHref(canonical, ref, data.search, data.hash),
          version,
        }))
      : [];
  return {
    id,
    identity,
    projectRelease: selected?.state === 'published' ? selected.data : undefined,
    alternatives,
    type,
  };
}
