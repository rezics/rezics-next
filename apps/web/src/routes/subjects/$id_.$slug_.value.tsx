import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { loadValueExplanation } from '../../features/catalogue/value-explanation-actions';
import { ValueExplanationPage } from '../../features/catalogue/value-explanation-page';
import { ValueExplanationSession } from '../../features/catalogue/value-explanation-session';
import { valueExplanationHref } from '../../features/catalogue/value-explanation-href';
import { valueRequest } from '../../features/catalogue/value-address';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { canonicalRedirect, subjectHref } from '../../subject/subject-href';

export const Route = createFileRoute('/subjects/$id_/$slug_/value')({
  staticData: { publicCache: false },
  validateSearch: (search: Record<string, unknown>) => ({
    property: typeof search.property === 'string' ? search.property : '',
    statement: typeof search.statement === 'string' ? search.statement : '',
    ...(typeof search.context === 'string' ? { context: search.context } : {}),
    ...(search.relationCursor === undefined
      ? {}
      : { relationCursor: typeof search.relationCursor === 'string' ? search.relationCursor : '' }),
    ...(search.realm === undefined ? {} : { realm: typeof search.realm === 'string' ? search.realm : '' }),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ params, deps, location }) => {
    if (!deps.property || !deps.statement) return { kind: 'invalid' as const };
    const raw = new URLSearchParams(location.searchStr);
    if (
      raw.has('relationCursor') &&
      (!deps.relationCursor ||
        raw.getAll('relationCursor').length !== 1 ||
        raw.get('relationCursor') !== deps.relationCursor ||
        deps.relationCursor.length > 4096 ||
        !deps.context)
    )
      return { kind: 'invalid' as const };
    if (deps.realm !== undefined || raw.has('realm')) {
      if (['property', 'statement', 'context', 'realm'].some((key) => raw.getAll(key).length !== 1))
        return { kind: 'invalid-realm' as const };
      // Only the observed browser reader can start the private Realm read.
      if (!deps.realm || raw.get('realm') !== deps.realm) return { kind: 'invalid-realm' as const };
      try {
        valueRequest({ id: params.id, ...deps, locale: getLocale() });
      } catch {
        return { kind: 'invalid-realm' as const };
      }
      return { kind: 'realm-visit' as const };
    }
    const result = await loadValueExplanation({ data: { id: params.id, ...deps, locale: getLocale() } });
    if (result.kind === 'missing') throw notFound();
    if (result.kind === 'ready') {
      const identity = { id: result.page.id, label: result.page.title.text };
      if (subjectHref(identity, getLocale()).params.slug !== params.slug)
        throw redirect(
          canonicalRedirect(
            valueExplanationHref({ ...identity, title: identity.label, ...deps }, getLocale()),
            location.searchStr,
            location.hash,
          ),
        );
    }
    return result;
  },
  head: () => ({ meta: [{ title: m.value_why() }, { name: 'robots', content: 'noindex,nofollow' }] }),
  pendingComponent: () => <ValueExplanationPage locale={getLocale()} />,
  errorComponent: () => <ValueExplanationPage locale={getLocale()} result={{ kind: 'unavailable' }} />,
  component: ValueRoute,
});

function ValueRoute() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const initial = Route.useLoaderData();
  const locale = getLocale();
  if (!search.property || !search.statement || initial.kind === 'invalid-realm')
    return <ValueExplanationPage locale={locale} result={{ kind: 'invalid' }} />;
  return (
    <ValueExplanationSession
      key={JSON.stringify([
        id,
        locale,
        search.property,
        search.statement,
        search.context,
        search.realm,
        search.relationCursor,
      ])}
      id={id}
      address={search}
      locale={locale}
      episode={initial}
    />
  );
}
