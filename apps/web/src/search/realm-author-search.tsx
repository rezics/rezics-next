import { useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { locales, type Locale } from '../paraglide/runtime.js';
import { browserSessionOwner, type BrowserSession } from '../session/browser-state';
import { searchSessionOwner } from './search-session-owner';
import { parseRealmAuthor, realmAuthorHref, type RealmAuthorFields, type RealmAuthorResult } from './realm-author';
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

function Results({ locale, fields, result }: { locale: Locale; fields: RealmAuthorFields; result: RealmAuthorResult }) {
  const options = { locale };
  if (result.state !== 'ready') {
    const copy =
      result.state === 'missing-author'
        ? m.access_lookup_failed({}, options)
        : result.state === 'missing-realm'
          ? m.search_realm_author_missing({}, options)
          : result.state === 'restart'
            ? m.realm_bans_cursor_invalid({}, options)
            : m.search_reader_results_unavailable({}, options);
    return (
      <div role="status">
        <p>{copy}</p>
        {result.state === 'restart' && (
          <a
            className="mt-2 inline-flex min-h-11 items-center text-primary underline"
            href={realmAuthorHref(locale, { realm: fields.realm, author: fields.author, kind: fields.kind })}
          >
            {m.discovery_restart_action({}, options)}
          </a>
        )}
      </div>
    );
  }
  return (
    <section aria-label={m.search_results({}, options)} className="space-y-4">
      <h2 className="break-words text-xl font-semibold">
        {m.search_realm_author_results({ handle: result.handle, realm: result.realmTitle }, options)}
      </h2>
      {result.entries.length ? (
        <ul className="divide-y border-y">
          {result.entries.map((entry) => (
            <li key={entry.id}>
              <a
                href={entry.href}
                className="group grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 focus-visible:outline-2"
              >
                <span className="min-w-0 break-words text-lg font-semibold group-hover:underline">
                  {entry.title || m.threads_untitled({}, options)}
                </span>
                <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
                {entry.excerpt && (
                  <span className="col-span-2 line-clamp-2 break-words text-sm text-muted-foreground">
                    {entry.excerpt}
                  </span>
                )}
                <time dateTime={entry.at} className="col-span-2 text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(entry.at))}
                </time>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p role="status">
          {result.next ? m.search_realm_author_page_empty({}, options) : m.search_no_results({}, options)}
        </p>
      )}
      {result.next && (
        <a
          className="inline-flex min-h-11 items-center gap-2 text-primary underline"
          href={realmAuthorHref(locale, {
            ...fields,
            realm: result.realmId,
            author: result.handle,
            cursor: result.next,
          })}
        >
          {m.public_account_next({}, options)}
          <ArrowRight className="size-4" aria-hidden="true" />
        </a>
      )}
    </section>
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
  const fieldClass = 'mt-1 block h-11 w-full rounded-md border border-input bg-background px-3 text-base';
  const showError =
    active && (session.state === 'unavailable' || (owner && (rows.isError || rows.data?.state === 'unavailable')));
  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-semibold tracking-tight">{m.search_realm_author_title({}, options)}</h1>
      <form
        action={realmAuthorHref(locale)}
        method="get"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto] lg:items-end"
      >
        <label className="text-sm font-medium">
          {m.search_realm_author_realm({}, options)}
          <input
            className={fieldClass}
            required
            name="realm"
            maxLength={64}
            defaultValue={fields.realm}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="text-sm font-medium">
          {m.draft_preview_account({}, options)}
          <input
            className={fieldClass}
            required
            name="author"
            maxLength={65}
            defaultValue={fields.author && `@${fields.author}`}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <label className="text-sm font-medium">
          {m.search_result_kind({}, options)}
          <select className={fieldClass} name="kind" defaultValue={fields.kind}>
            <option value="discussion">{m.board_directory_discussion({}, options)}</option>
            <option value="review">{m.board_directory_reviews({}, options)}</option>
            <option value="reply">{m.search_realm_author_replies({}, options)}</option>
          </select>
        </label>
        <Button type="submit" className="self-end">
          <Search className="size-4" aria-hidden="true" />
          {m.search_submit({}, options)}
        </Button>
      </form>
      {!valid && <p role="alert">{m.search_realm_author_invalid({}, options)}</p>}
      {showError ? (
        <div role="status">
          <p>{m.search_reader_results_unavailable({}, options)}</p>
          {owner && (
            <button className="min-h-11 text-primary underline" onClick={() => void rows.refetch()}>
              {m.public_account_retry({}, options)}
            </button>
          )}
        </div>
      ) : (
        active &&
        (owner && rows.data ? (
          <Results locale={locale} fields={fields} result={rows.data} />
        ) : (
          <p role="status">{m.candidate_loading({}, options)}</p>
        ))
      )}
    </div>
  );
}
