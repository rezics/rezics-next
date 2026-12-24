import { AuthorOrder } from '../accounts/public-profile/contribution-windows/controls';
import { ArrowRight } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { realmAuthorHref, type RealmAuthorFields, type RealmAuthorResult } from './realm-author';
import { PublicResultWindow } from './public-result-window';

export function RealmAuthorResults({
  locale,
  fields,
  result,
}: {
  locale: Locale;
  fields: RealmAuthorFields;
  result: RealmAuthorResult;
}) {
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
            href={realmAuthorHref(locale, {
              realm: fields.realm,
              author: fields.author,
              kind: fields.kind,
              ...(fields.order ? { order: fields.order } : {}),
            })}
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
      <AuthorOrder
        locale={locale}
        oldest={fields.order === 'oldest'}
        destination={(oldest) =>
          realmAuthorHref(locale, {
            realm: result.realmId,
            author: result.handle,
            kind: fields.kind,
            ...(oldest ? { order: 'oldest' } : {}),
          })
        }
      />
      <PublicResultWindow
        locale={locale}
        state={
          result.entries.length
            ? { kind: 'results', rows: <RealmAuthorRows result={result} locale={locale} /> }
            : result.next
              ? { kind: 'sparse', title: m.search_realm_author_page_empty({}, options) }
              : { kind: 'empty' }
        }
        navigation={
          result.next && (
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
          )
        }
      />
    </section>
  );
}

function RealmAuthorRows({
  result,
  locale,
}: {
  result: Extract<RealmAuthorResult, { state: 'ready' }>;
  locale: Locale;
}) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <ul className="divide-y border-y">
      {result.entries.map((entry) => (
        <li key={entry.id}>
          <a
            data-author-result={entry.id}
            href={entry.href}
            className="group grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-4 focus-visible:outline-2"
          >
            <span className="min-w-0 break-words text-lg font-semibold group-hover:underline">
              {entry.title || m.threads_untitled({}, { locale })}
            </span>
            <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
            {entry.excerpt && (
              <span className="col-span-2 line-clamp-2 break-words text-sm text-muted-foreground">{entry.excerpt}</span>
            )}
            <time dateTime={entry.at} className="col-span-2 text-xs text-muted-foreground">
              {date.format(new Date(entry.at))}
            </time>
          </a>
        </li>
      ))}
    </ul>
  );
}
