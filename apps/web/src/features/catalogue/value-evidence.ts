import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { subjectViewHref } from '../../subject/subject-href';
import { candidateContext } from './candidate-context';
import type { SourcesPageData } from './subject-sources';
import { valueExplanationHref, type ValueAddress, type ValuePage } from './value-explanation';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const field = /^[a-zA-Z][\w-]*:[\w.-]+$/;
const prefix = '#field-evidence=';
export const valueCitations = '#value-citations';

// A navigation hint only. Never use a fragment to request a statement or to infer disclosure.
async function fingerprint(address: ValueAddress, locale: string, realm?: string) {
  const { id, property, context, statement } = address;
  const bytes = new TextEncoder().encode(JSON.stringify([id, locale, realm, context, property, statement]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function valueEvidenceHref(
  page: { id: string; title: { text: string }; context: string; statement?: { id: string; property: { id: string } } },
  locale: string,
  realm?: string,
) {
  const selected = page.statement;
  if (!selected || !uuid.test(page.id) || !uuid.test(selected.id) || !uuid.test(page.context)) return;
  if (realm === undefined ? page.context !== candidateContext : !uuid.test(realm)) return;
  const property = selected.property.id;
  if (property.length > 256 || !field.test(property)) return;
  const address = { id: page.id, property, context: page.context, statement: selected.id };
  const hash = await fingerprint(address, locale, realm);
  const sources = subjectViewHref(
    { id: page.id, label: page.title.text },
    locale,
    'sources',
    realm ? `realm=${realm}` : '',
  );
  return `${sources}${prefix}${property}~${hash}`;
}

export async function resolveValueEvidence(page: SourcesPageData, locale: string, hash: string, signal?: AbortSignal) {
  if (!hash.startsWith(prefix) || hash.length > prefix.length + 256 + 65 || page.selectedSynopsis) return;
  const [property, token, extra] = hash.slice(prefix.length).split('~');
  if (!property || !field.test(property) || !token || !/^[a-f0-9]{64}$/.test(token) || extra !== undefined) return;
  const { id, realm, context } = page;
  if (!uuid.test(id)) return;
  if (realm !== undefined) {
    if (!uuid.test(realm) || context?.population.kind !== 'realm' || context.population.id !== realm) return;
  } else if (context && (context.population.kind !== 'global' || context.id !== candidateContext)) return;
  const scope = context?.id ?? candidateContext;
  if (!uuid.test(scope)) return;
  const selected = page.fields.find((item) => item.property === property);
  if (!selected) return;
  for (const fact of selected.facts) {
    if (signal?.aborted) return;
    if (!fact.statement || !uuid.test(fact.statement) || fact.snak.property.id !== property) continue;
    const address = { id, property, context: scope, statement: fact.statement };
    if ((await fingerprint(address, locale, realm)) !== token) continue;
    const href = valueExplanationHref({ ...address, title: page.title.text }, locale, realm);
    return { fact, href: `${href}${valueCitations}` };
  }
}

function subscribe(update: () => void) {
  window.addEventListener('hashchange', update);
  window.addEventListener('popstate', update);
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('popstate', update);
  };
}

function useAddress() {
  return useSyncExternalStore(
    subscribe,
    () => window.location.href,
    () => '',
  );
}

export function useValueEvidence(page: ValuePage | undefined, locale: string) {
  const address = useAddress();
  const scope = useMemo(() => ({}), [page, locale, address]);
  const [link, setLink] = useState<{ scope: object; href: string }>();
  const url = address ? new URL(address) : undefined;
  const current = page && url && url.pathname === new URL(`${page.href}/value`, url).pathname ? url : undefined;
  const selectors = current?.searchParams.getAll('realm') ?? [];
  const realm = selectors.length === 1 ? selectors[0] : undefined;
  const invalid = selectors.length > 1 || realm !== page?.realm || (realm !== undefined && !uuid.test(realm));
  useEffect(() => {
    if (!page?.statement || invalid || !address) return;
    let live = true;
    void valueEvidenceHref(page, locale, realm)
      .then((href) => {
        if (live && href) setLink({ scope, href });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [page, locale, realm, invalid, address, scope]);
  return {
    href: link?.scope === scope ? link.href : undefined,
    realm: invalid ? undefined : realm,
    returning: current?.hash === valueCitations && !invalid,
  };
}

export function useEvidenceReturn(page: SourcesPageData | undefined, locale: string, fragment?: string) {
  const address = useAddress();
  const hash = fragment ?? (address ? new URL(address).hash : '');
  const scope = useMemo(() => ({}), [page, locale, address, hash]);
  const [target, setTarget] = useState<{
    scope: object;
    match: Awaited<ReturnType<typeof resolveValueEvidence>>;
  }>();
  useEffect(() => {
    setTarget(undefined);
    if (!page || !hash.startsWith(prefix)) return;
    const attempt = new AbortController();
    void resolveValueEvidence(page, locale, hash, attempt.signal)
      .catch(() => undefined)
      .then((match) => {
        if (!attempt.signal.aborted) setTarget({ scope, match });
      });
    return () => attempt.abort();
  }, [page, locale, scope, hash]);
  return target?.scope === scope ? target : undefined;
}
