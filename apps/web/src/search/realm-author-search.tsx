import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useCriteriaQuery } from './header-search/criteria-query';
import { useRouter } from '@tanstack/react-router';
import { captureSearchResultReturn, settleSearchResultReturn } from './search-window/result-return';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search } from 'lucide-react';
import { PageHeading } from '../shell/page-heading';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import { browserSessionOwner, type BrowserSession } from '../session/browser-state';
import { searchSessionOwner } from './search-session-owner';
import { parseRealmAuthor, realmAuthorHref, realmIdPattern } from './realm-author';
import { RealmAuthorResults } from './realm-author-results';
import { readRealmAuthor } from './realm-author-server';

export function RealmAuthorSearchEntry({ locale, realmId }: { locale: string; realmId?: string }) {
  const activeLocale = locales.find((value) => value === locale) ?? 'en';
  return (
    <a
      className="inline-flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-2"
      href={realmAuthorHref(locale, realmId ? { realm: realmId } : {})}
    >
      {m.search_realm_author_title({}, { locale: activeLocale })}
      <ArrowRight className="size-4" aria-hidden="true" />
    </a>
  );
}

export function RealmAuthorSearchPage({
  locale,
  parsed,
  session,
}: {
  locale: Locale;
  parsed: ReturnType<typeof parseRealmAuthor>;
  session: BrowserSession;
}) {
  const { fields, valid } = parsed;
  const owner = searchSessionOwner(session);
  const { revision } = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const active = valid && !!fields.author && !!fields.realm;
  const rows = useQuery({
    queryKey: ['realm-author', locale, owner, revision, fields],
    enabled: active && owner !== null,
    queryFn: ({ signal }) => readRealmAuthor({ data: { ...fields, locale, owner: owner! }, signal }),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const options = { locale };
  const router = useRouter({ warn: false });
  const results = useRef<HTMLDivElement>(null);
  const reader = JSON.stringify([owner, revision]);
  useLayoutEffect(() => {
    if (router && owner && active)
      settleSearchResultReturn(router, reader, fields.cursor ?? null, locale, !rows.isFetching, results.current);
  }, [router, owner, reader, fields.cursor, locale, active, rows.isFetching]);
  const committed = fields.author && '@' + fields.author;
  const [author, setAuthor] = useState(committed);
  const { form, inHeader } = useCriteriaQuery({
    label: m.draft_preview_account({}, options),
    scopeLabel: m.realm_question_author({}, options),
    query: committed,
    maxLength: 65,
    onChange: setAuthor,
  });
  const [realm, setRealm] = useState(fields.realm);
  const [editing, setEditing] = useState(false);
  const realmTitle = rows.data?.state === 'ready' && realm === fields.realm ? rows.data.realmTitle : undefined;
  const showError =
    active && (session.state === 'unavailable' || (owner && (rows.isError || rows.data?.state === 'unavailable')));
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-4 sm:px-8">
      <PageHeading>{m.search_realm_author_title({}, options)}</PageHeading>
      <form
        ref={form}
        key={JSON.stringify([locale, fields.realm, fields.author, fields.kind])}
        action={realmAuthorHref(locale)}
        method="get"
        className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
      >
        {fields.order && <input type="hidden" name="order" value={fields.order} />}
        <label className="col-span-2 min-w-0 text-sm font-medium sm:col-span-1">
          {realmTitle && !editing ? m.realm_resource_label({}, options) : m.search_realm_author_realm({}, options)}
          <input type="hidden" name="realm" value={realm} />
          <Input
            className="ui-touch-target mt-1 block"
            required
            maxLength={64}
            value={editing ? realm : realmTitle || (realmIdPattern.test(realm) ? shortenIdentifier(realm) : realm)}
            onFocus={(event) => {
              setEditing(true);
              const input = event.currentTarget;
              requestAnimationFrame(() => {
                if (input === document.activeElement) input.select();
              });
            }}
            onBlur={() => setEditing(false)}
            onChange={(event) => setRealm(event.currentTarget.value)}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        {inHeader ? (
          <input type="hidden" name="author" value={author} />
        ) : (
          <label className="col-span-2 min-w-0 text-sm font-medium sm:col-span-1">
            {m.draft_preview_account({}, options)}
            <Input
              className="ui-touch-target mt-1 block"
              required
              name="author"
              maxLength={65}
              value={author}
              onChange={(event) => setAuthor(event.currentTarget.value)}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
        )}
        <label className="min-w-0 text-sm font-medium">
          {m.search_result_kind({}, options)}
          <NativeSelect className="mt-1 w-full [&>select]:ui-touch-target" name="kind" defaultValue={fields.kind}>
            <NativeSelectOption value="discussion">{m.board_directory_discussion({}, options)}</NativeSelectOption>
            <NativeSelectOption value="review">{m.board_directory_reviews({}, options)}</NativeSelectOption>
            <NativeSelectOption value="reply">{m.search_realm_author_replies({}, options)}</NativeSelectOption>
          </NativeSelect>
        </label>
        <Button type="submit" className="ui-touch-target self-end">
          <Search className="size-4" aria-hidden="true" />
          {m.search_submit({}, options)}
        </Button>
      </form>
      {!valid && <p role="alert">{m.search_realm_author_invalid({}, options)}</p>}
      {showError ? (
        <div role="status">
          <p>{m.search_reader_results_unavailable({}, options)}</p>
          {owner && (
            <Button type="button" variant="link" className="ui-touch-target px-0" onClick={() => void rows.refetch()}>
              {m.public_account_retry({}, options)}
            </Button>
          )}
        </div>
      ) : (
        active &&
        (owner && rows.data ? (
          <div
            ref={results}
            tabIndex={-1}
            onClick={(event) => {
              if (
                !router ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-author-result]');
              if (!link || link.origin !== window.location.origin || rows.isFetching) return;
              captureSearchResultReturn(router, reader, fields.cursor ?? null, locale, link);
              event.preventDefault();
              void router.navigate({ href: link.pathname + link.search + link.hash });
            }}
          >
            <RealmAuthorResults locale={locale} fields={fields} result={rows.data} />
          </div>
        ) : (
          <p role="status">{m.candidate_loading({}, options)}</p>
        ))
      )}
    </div>
  );
}
