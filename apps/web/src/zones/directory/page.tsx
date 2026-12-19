import type { ZoneDirectoryPage as DirectoryPage } from '@rezics/client';
import { UI_LOCALES, type ZoneLanguage } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ClientOnly, Link, useRouter } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { PublicResultWindow } from '../../search/public-result-window';
import { ClosedErrorPage } from '../../shell/closed';
import { restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { PageHeading } from '../../shell/page-heading';
import { zoneRouteHref } from '../visit';
import { DiscoveryHomeLink, DiscoverySpotlight } from '../../discovery/discovery-spotlight';
import { ZoneDirectoryCard } from './card';
import { validDirectoryLanguage } from './role';
import './page.css';

type DirectoryAddress = {
  locale: Locale;
  zoneId?: string;
  compositionCursor?: string;
  primaryLanguage?: ZoneLanguage;
};
type LanguageChange = (language: ZoneLanguage | undefined) => void;

function DirectoryLanguage({
  locale,
  zoneId,
  compositionCursor,
  primaryLanguage,
  onLanguageChange,
}: DirectoryAddress & { onLanguageChange: LanguageChange }) {
  const id = useId();
  const messages = { locale };
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  const items = [
    { value: null, label: m.zone_directory_all_languages({}, messages) },
    ...UI_LOCALES.map((value) => ({ value, label: names.of(value) ?? value })),
  ];
  return (
    <Field className="w-full min-w-0 gap-1.5 @min-[34rem]:w-56 @min-[34rem]:shrink-0">
      <FieldLabel htmlFor={id}>{m.rw_zones_language({}, messages)}</FieldLabel>
      <ClientOnly
        fallback={
          <form
            action={zoneId ? zoneRouteHref(locale, zoneId) : `/${locale}/zones`}
            method="get"
            className="flex min-w-0 flex-wrap items-center gap-2"
          >
            <input type="hidden" name="view" value="all" />
            {compositionCursor && <input type="hidden" name="cursor" value={compositionCursor} />}
            <NativeSelect
              id={id}
              className="min-w-0 max-w-full flex-1"
              name="primaryLanguage"
              defaultValue={primaryLanguage ?? ''}
            >
              {items.map(({ value, label }) => (
                <NativeSelectOption key={value ?? ''} value={value ?? ''}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline" className="ui-control">
              {m.editor_apply({}, messages)}
            </Button>
          </form>
        }
      >
        <Select
          items={items}
          value={primaryLanguage ?? null}
          onValueChange={(value) => onLanguageChange(validDirectoryLanguage(value) ? value : undefined)}
        >
          <SelectTrigger id={id} className="w-full min-w-0">
            <SelectValue className="min-w-0 truncate" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map(({ value, label }) => (
                <SelectItem key={value ?? ''} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </ClientOnly>
    </Field>
  );
}

export function ZoneDirectoryPage({
  page,
  cursor,
  heading,
  catalogue,
  onLanguageChange,
  ...directory
}: DirectoryAddress & {
  page: DirectoryPage;
  cursor?: string;
  heading?: string;
  catalogue: boolean;
  onLanguageChange: LanguageChange;
}) {
  const router = useRouter();
  const root = useRef<HTMLElement>(null);
  const { locale, zoneId, primaryLanguage } = directory;
  useLayoutEffect(() => {
    if (root.current) restoreHistoryReturnFocus(router, 'zone-directory', root.current);
  }, [router, page]);
  const messages = { locale };
  const home = !catalogue && !cursor && !primaryLanguage;
  const title = heading ?? (home ? m.following_kind_zone({}, messages) : m.zone_directory_heading({}, messages));
  const entries = page.zones.map((zone) => (
    <li key={zone.id} className="min-w-0 py-2">
      <ZoneDirectoryCard zone={zone} locale={locale} />
    </li>
  ));
  const empty =
    page.next || cursor
      ? m.zone_directory_empty_page({}, messages)
      : primaryLanguage
        ? m.zone_directory_empty_language({}, messages)
        : m.zone_directory_empty({}, messages);
  return (
    <section
      ref={root}
      id="directory"
      className="@container mx-auto flex w-full min-w-0 max-w-6xl scroll-mt-32 flex-col pb-8"
      data-slot="zone-directory"
    >
      <header className="flex flex-col gap-4 pb-5 @min-[34rem]:flex-row @min-[34rem]:items-end @min-[34rem]:justify-between">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <PageHeading
            data-history-return-heading
            tabIndex={-1}
            className={zoneId ? 'sr-only focus:not-sr-only' : undefined}
          >
            {title}
          </PageHeading>
          {home ? (
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{m.zone_directory_intro({}, messages)}</p>
          ) : (
            <DiscoveryHomeLink kind="zones" locale={locale} zoneId={zoneId} />
          )}
        </div>
        <DirectoryLanguage {...directory} onLanguageChange={onLanguageChange} />
      </header>
      <PublicResultWindow
        locale={locale}
        headingLevel={2}
        state={
          page.zones.length
            ? {
                kind: 'results',
                rows: home ? (
                  <DiscoverySpotlight kind="zones" locale={locale} zoneId={zoneId} items={entries} />
                ) : (
                  <ul
                    role="list"
                    aria-label={title}
                    className="grid gap-x-10 @min-[54rem]:grid-cols-2 [&>li]:border-t [&>li]:border-border/80"
                  >
                    {entries}
                  </ul>
                ),
              }
            : {
                kind: page.next ? 'sparse' : 'empty',
                title: empty,
                actions: primaryLanguage && (
                  <DirectoryPageLink
                    {...(zoneId ? { zoneId } : {})}
                    {...(directory.compositionCursor ? { compositionCursor: directory.compositionCursor } : {})}
                  >
                    {m.rw_zones_all({}, messages)}
                  </DirectoryPageLink>
                ),
              }
        }
        navigation={
          cursor || page.next ? (
            <nav aria-label={title} className="mt-3 flex flex-wrap gap-2 border-t border-border pt-5">
              {cursor ? <ZoneDirectoryFirstPage {...directory} /> : null}
              {page.next ? (
                <DirectoryPageLink {...directory} cursor={page.next}>
                  {m.zone_directory_next_page({}, messages)}
                  <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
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
  compositionCursor,
  cursor,
  primaryLanguage,
  children,
}: Omit<DirectoryAddress, 'locale'> & {
  cursor?: string;
  children: ReactNode;
}) {
  const className = buttonVariants({
    variant: cursor ? 'default' : 'outline',
    className: 'ui-control',
  });
  const filter = primaryLanguage ? { primaryLanguage } : cursor ? {} : { view: 'all' as const };
  return zoneId ? (
    <Link
      to="/zones/$id"
      params={{ id: zoneId }}
      search={{
        ...(compositionCursor ? { cursor: compositionCursor } : {}),
        ...(cursor ? { directoryCursor: cursor } : {}),
        ...filter,
      }}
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

function ZoneDirectoryFirstPage({ locale, ...directory }: DirectoryAddress) {
  return <DirectoryPageLink {...directory}>{m.zone_directory_first_page({}, { locale })}</DirectoryPageLink>;
}

export function ZoneDirectoryError({
  error,
  reset,
  cursor,
  ...directory
}: DirectoryAddress & {
  error: unknown;
  reset?: (() => void) | undefined;
  cursor?: string | undefined;
}) {
  const messages = { locale: directory.locale };
  if (
    cursor &&
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    'code' in error &&
    ((error.status === 409 && error.code === 'stale_cursor') ||
      (error.status === 400 && error.code === 'invalid_cursor'))
  ) {
    return (
      <section className="mx-auto max-w-3xl space-y-4 py-6">
        <PageHeading>{m.zone_directory_heading({}, messages)}</PageHeading>
        <p role="alert" className="max-w-prose leading-7">
          {m.rw_zones_expired({}, messages)}
        </p>
        <ZoneDirectoryFirstPage {...directory} />
      </section>
    );
  }
  return (
    <>
      <ClosedErrorPage error={error} {...(reset ? { reset } : {})} />
      {cursor ? <ZoneDirectoryFirstPage {...directory} /> : null}
    </>
  );
}
