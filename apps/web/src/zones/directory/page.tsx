import type { ZoneDirectoryPage as DirectoryPage } from '@rezics/client';
import { UI_LOCALES, type ZoneLanguage } from '@rezics/composition';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Link, useRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { getLocale } from '../../paraglide/runtime.js';
import { PublicResultWindow } from '../../search/public-result-window';
import { ClosedErrorPage } from '../../shell/closed';
import { PageHeading } from '../../shell/page-heading';
import { ZoneDirectoryCard } from './card';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { validDirectoryLanguage } from './role';

export function ZoneDirectoryPage({
  page,
  locale,
  cursor,
  zoneId,
  heading,
  primaryLanguage,
  onLanguageChange,
}: {
  page: DirectoryPage;
  locale: ReturnType<typeof getLocale>;
  cursor?: string;
  zoneId?: string;
  heading?: string;
  primaryLanguage?: ZoneLanguage;
  onLanguageChange: (language: ZoneLanguage | undefined) => void;
}) {
  const router = useRouter();
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (root.current) restoreHistoryReturnFocus(router, 'zone-directory', root.current);
  }, [router, page]);
  const messages = { locale };
  const title = heading ?? m.zone_directory_heading({}, messages);
  const languageFieldId = useId();
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const directory = {
    ...(zoneId ? { zoneId } : {}),
    ...(primaryLanguage ? { primaryLanguage } : {}),
  };
  const empty =
    page.next || cursor
      ? m.zone_directory_empty_page({}, messages)
      : primaryLanguage
        ? m.zone_directory_empty_language({}, messages)
        : m.zone_directory_empty({}, messages);
  return (
    <section
      ref={root}
      className="mx-auto w-full min-w-0 max-w-5xl flex flex-col gap-6 pb-8"
      data-slot="zone-directory"
    >
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-4">
        <PageHeading data-history-return-heading tabIndex={-1}>
          {title}
        </PageHeading>
        <div className="flex min-w-0 max-w-full flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor={languageFieldId}>
            {m.zone_name_language({}, messages)}
          </label>
          <NativeSelect
            id={languageFieldId}
            className="max-w-full"
            value={primaryLanguage ?? ''}
            onChange={({ currentTarget: { value } }) =>
              onLanguageChange(validDirectoryLanguage(value) ? value : undefined)
            }
          >
            <NativeSelectOption value="">{m.zone_directory_all_languages({}, messages)}</NativeSelectOption>
            {UI_LOCALES.map((language) => (
              <NativeSelectOption key={language} value={language}>
                {names.of(language) ?? language}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </header>
      <PublicResultWindow
        locale={locale}
        headingLevel={2}
        state={
          page.zones.length
            ? {
                kind: 'results',
                rows: (
                  <ul role="list" aria-label={title} className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                    {page.zones.map((zone) => (
                      <li key={zone.id} className="min-w-0">
                        <ZoneDirectoryCard zone={zone} locale={locale} />
                      </li>
                    ))}
                  </ul>
                ),
              }
            : { kind: page.next ? 'sparse' : 'empty', title: empty }
        }
        navigation={
          cursor || page.next ? (
            <nav aria-label={title} className="flex flex-wrap gap-2">
              {cursor ? <ZoneDirectoryFirstPage locale={locale} {...directory} /> : null}
              {page.next ? (
                <DirectoryPageLink {...directory} cursor={page.next}>
                  {m.zone_directory_next_page({}, messages)}
                </DirectoryPageLink>
              ) : null}
            </nav>
          ) : undefined
        }
      />
    </section>
  );
}

function DirectoryPageLink({
  zoneId,
  cursor,
  primaryLanguage,
  children,
}: {
  zoneId?: string;
  cursor?: string;
  primaryLanguage?: ZoneLanguage;
  children: ReactNode;
}) {
  const className = buttonVariants({ variant: 'outline' });
  const filter = primaryLanguage ? { primaryLanguage } : {};
  return zoneId ? (
    <Link
      to="/zones/$id"
      params={{ id: zoneId }}
      search={{ ...(cursor ? { directoryCursor: cursor } : {}), ...filter }}
      preload={false}
      className={className}
    >
      {children}
    </Link>
  ) : (
    <Link to="/zones" search={{ ...(cursor ? { cursor } : {}), ...filter }} preload={false} className={className}>
      {children}
    </Link>
  );
}

function ZoneDirectoryFirstPage({
  locale,
  ...directory
}: {
  locale: ReturnType<typeof getLocale>;
  zoneId?: string;
  primaryLanguage?: ZoneLanguage;
}) {
  return <DirectoryPageLink {...directory}>{m.zone_directory_first_page({}, { locale })}</DirectoryPageLink>;
}

export function ZoneDirectoryError({
  error,
  reset,
  cursor,
  ...directory
}: Parameters<typeof ZoneDirectoryFirstPage>[0] & {
  error: unknown;
  reset?: (() => void) | undefined;
  cursor?: string | undefined;
}) {
  return (
    <>
      <ClosedErrorPage error={error} {...(reset ? { reset } : {})} />
      {cursor ? <ZoneDirectoryFirstPage {...directory} /> : null}
    </>
  );
}
