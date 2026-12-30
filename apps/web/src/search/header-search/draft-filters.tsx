import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { useSession } from '../../session/query';
import { searchUsesSession } from '../scoped-search-lifetime';
import { searchSessionOwner } from '../search-session-owner';
import { searchUrlIntake, type SearchLoaderDeps } from '../search-params';
import { searchApplication, searchQueryOptions } from '../search-query-options';
import { SearchPage } from '../search';
import { SearchRecovery } from '../search-recovery-view';
import type { SearchEditor } from './filter-region';

type Props = { locale: string; href: string; editor: SearchEditor };

/** Pin initial metadata to the explicit opening. Editing text never issues a new field or hit request. */
export default function DraftFilters(props: Props) {
  const intake = useMemo(() => {
    const { search } = new URL(props.href, 'https://rezics.invalid');
    return searchUrlIntake(parseSearch(search), search, props.href);
  }, [props.href]);
  if (intake.kind !== 'ready')
    return (
      <a className="underline" href={props.href}>
        {m.search_input_recovery_title({}, { locale: props.locale as never })}
      </a>
    );
  return <EditorFields {...props} seed={intake.request} />;
}

function EditorFields({ locale, href, editor, seed }: Props & { seed: SearchLoaderDeps }) {
  const session = searchSessionOwner(useSession());
  const scoped = searchUsesSession(seed);
  const reader = scoped ? (session ?? undefined) : undefined;
  const fields = useQuery({
    ...searchQueryOptions(locale, seed, reader, [...searchApplication.queryKey(locale, seed, reader), 'editor'], {
      panel: 'editor',
    }),
    gcTime: 0,
    enabled: !scoped || session !== null,
  });
  const data =
    scoped && !session
      ? { ...searchApplication.unavailablePage(seed), recovery: { status: 'session' as const } }
      : fields.isError
        ? searchApplication.unavailablePage(seed)
        : fields.isFetchedAfterMount && fields.data
          ? fields.data
          : searchApplication.loadingPage(seed);
  const retry = () => {
    void fields.refetch();
  };
  return (
    <>
      {data.recovery && data.recovery.status !== 'ready' && (
        <SearchRecovery state={data.recovery} locale={locale} retryHref={href} restartHref={href} onRetry={retry} />
      )}
      <SearchPage
        filtersOnly
        editor={editor}
        data={data}
        query={seed.query}
        locale={locale}
        session={session}
        onRetry={retry}
      />
    </>
  );
}
