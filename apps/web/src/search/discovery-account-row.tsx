import { ContentItem } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { subjectHref, type SubjectHrefInput } from '../subject/subject-href';
import { AccountBiography } from './account-context/biography';
import type { AccountDiscoverySummary } from './discovery';

/** Only a current native handle can address the supported public account route. */
export function discoveryAccountHref(account: AccountDiscoverySummary, locale: string): string | undefined {
  return account.handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(account.handle)
    ? `/${encodeURIComponent(locale)}/@${encodeURIComponent(account.handle)}`
    : undefined;
}

export function AccountResultRow({
  account,
  kind,
  locale,
  subjectHrefFor,
}: {
  account: AccountDiscoverySummary;
  kind: string;
  locale: string;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const title =
    account.displayName || (account.handle ? `@${account.handle}` : m.discovery_unnamed_account({}, options));
  const href = discoveryAccountHref(account, locale);
  const verified = account.verifiedAgent;
  return (
    <ContentItem
      as="div"
      data-discovery-account={account.id}
      title={title}
      {...(href !== undefined ? { href } : {})}
      visual={
        <div className="w-[72px] sm:w-24">
          <Cover
            subject={{ id: account.id, title, types: [] }}
            cover={account.avatar}
            ratio="1:1"
            size="fill"
            src={coverSrc}
            decorative
          />
        </div>
      }
      metadata={
        <div className="min-w-0 space-y-1">
          <p className="text-sm text-muted-foreground">{kind}</p>
          {account.handle && <p className="break-words text-sm text-muted-foreground">@{account.handle}</p>}
          <AccountBiography account={account} locale={locale} />
          {verified && (
            <a
              className="text-primary underline underline-offset-4"
              href={
                subjectHrefFor?.({ id: verified.id, label: verified.label }) ??
                subjectHref({ id: verified.id, label: verified.label }, locale).href
              }
            >
              {m.discovery_verified_as({ name: verified.label }, options)}
            </a>
          )}
        </div>
      }
    />
  );
}
