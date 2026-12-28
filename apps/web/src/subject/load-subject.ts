import type { KernelClient, SubjectRead } from '@rezics/client';
import { pickText, type SubjectOverviewAddress } from '@rezics/composition';
import type { PagePaths } from '../shell/head';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import { originalLanguage } from './language';
import type { Subject } from './read-contract';
import { accountHref, subjectHref } from './subject-href';
export {
  accountHref,
  canonicalRedirect,
  keepSearch,
  subjectHref,
  subjectUrlForView,
  subjectViewHref,
  subjectViewPaths,
} from './subject-href';

const agentRoots = new Set(['schema:Person', 'schema:Organization']);

export type LoadedSubject = {
  id: string;
  subject: Subject;
  read: SubjectRead;
  label: string;
  slug: string;
  href: string;
  paths: PagePaths;
};

export type SubjectLoad = { kind: 'missing' } | { kind: 'subject'; value: LoadedSubject };

export function subjectAddressPaths(address: SubjectOverviewAddress, locale: Locale) {
  const labelFor = (lang: Locale) =>
    pickText(address.labels, lang, address.originalLanguage).text || m.subject_value_unlabelled({}, { locale: lang });
  const label = labelFor(locale);
  const canonical = subjectHref({ id: address.id, label }, locale);
  const paths = Object.fromEntries(
    locales.map((lang) => [
      lang,
      subjectHref({ id: address.id, label: labelFor(lang) }, lang).href.slice(`/${lang}`.length),
    ]),
  ) as PagePaths;
  return { id: address.id, label, slug: canonical.params.slug, href: canonical.href, paths };
}

function isAgentType(read: SubjectRead): boolean {
  return agentRoots.has(read.subject.type) || (read.summary?.types.some((type) => agentRoots.has(type)) ?? false);
}

export async function verifiedHandle(
  client: KernelClient,
  read: SubjectRead,
  signal?: AbortSignal,
): Promise<string | undefined> {
  signal?.throwIfAborted();
  const subject = read.subject;
  if (!read.account && !isAgentType(read)) return undefined;
  try {
    const result = await client.accounts.get({
      query: { agent: subject.id },
      ...(signal ? { fetch: { signal } } : {}),
    });
    signal?.throwIfAborted();
    const accounts = result.data?.accounts;
    if (result.error || !accounts || accounts.length !== 1) return undefined;
    const account = accounts[0];
    const handle = account && 'handle' in account ? account.handle : undefined;
    return typeof handle === 'string' && handle.length > 0 ? handle : undefined;
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}

/**
 * Reads the subject before page data. The kernel follows a merged id's single 308 to its survivor; verified agents
 * use their account address. Optional account failures leave the catalogue subject address in place.
 */
export async function loadSubject(
  client: KernelClient,
  id: string,
  locale: Locale,
  signal?: AbortSignal,
): Promise<SubjectLoad> {
  signal?.throwIfAborted();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return { kind: 'missing' };

  let expected = id;
  let result = await client.subjects({ id }).get({
    fetch: { redirect: 'manual', ...(signal ? { signal } : {}) },
  });
  signal?.throwIfAborted();
  if (result.status === 308) {
    // Eden reports a 308 body through `error.value`, since it is not a successful response.
    const body = result.data ?? result.error?.value;
    const redirect = body && 'redirect' in body ? body.redirect : undefined;
    if (
      redirect?.from !== id ||
      typeof redirect.to !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(redirect.to) ||
      redirect.to === id
    )
      throw new Error('Subject redirect was invalid');
    signal?.throwIfAborted();
    expected = redirect.to;
    result = await client.subjects({ id: expected }).get({
      fetch: { redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    signal?.throwIfAborted();
  }
  if (result.status === 404) return { kind: 'missing' };
  if (result.status !== 200 || result.error || !result.data?.subject) throw new Error('Subject read failed');

  const subject = result.data.subject as Subject;
  if (subject.id !== expected || (result.data.summary && result.data.summary.id !== expected))
    throw new Error('Subject identity mismatch');
  const original = originalLanguage(subject);
  const address = subjectAddressPaths(
    { id: subject.id, labels: subject.labels, ...(original && { originalLanguage: original }) },
    locale,
  );
  signal?.throwIfAborted();
  const handle = await verifiedHandle(client, result.data, signal);
  signal?.throwIfAborted();
  const href = handle ? accountHref(locale, handle) : address.href;
  return {
    kind: 'subject',
    value: {
      id: subject.id,
      subject,
      read: result.data,
      label: address.label,
      slug: address.slug,
      href,
      paths: handle
        ? (Object.fromEntries(
            locales.map((language) => [language, accountHref(language, handle).slice(`/${language}`.length)]),
          ) as PagePaths)
        : address.paths,
    },
  };
}
