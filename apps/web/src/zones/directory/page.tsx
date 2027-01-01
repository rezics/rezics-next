import type { ZoneDirectoryPage as DirectoryPage } from '@rezics/client';
import { UI_LOCALES, type ZoneLanguage } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { GetChoiceField } from '../../search/get-choice-field';
import { Link, useRouter } from '@tanstack/react-router';
import { useAdmittedWindow } from '../../search/use-admitted-page-trail';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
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
    { value: '', label: m.zone_directory_all_languages({}, messages) },
    ...UI_LOCALES.map((value) => ({ value, label: names.of(value) ?? value })),
  ];
  return (
    <Field className="w-full min-w-0 gap-1.5 @min-[34rem]:w-56 @min-[34rem]:shrink-0">
      <FieldLabel htmlFor={id}>{m.rw_zones_language({}, messages)}</FieldLabel>
      <GetChoiceField
        id={id}
        name="primaryLanguage"
        items={items}
        defaultValue={primaryLanguage ?? ''}
        onValueChange={(value) => onLanguageChange(validDirectoryLanguage(value) ? value : undefined)}
        fallbackForm={(field) => (
          <form
            action={zoneId ? zoneRouteHref(locale, zoneId) : `/${locale}/zones`}
            method="get"
            className="flex min-w-0 flex-wrap items-center gap-2"
          >
            <input type="hidden" name="view" value="all" />
            {compositionCursor && <input type="hidden" name="cursor" value={compositionCursor} />}
            <div className="min-w-0 flex-1">{field}</div>
            <Button type="submit" variant="outline" className="ui-control">
              {m.editor_apply({}, messages)}
            </Button>
          </form>
        )}
      />
    </Field>
  );
}

// A section can be withdrawn independently of its Zone. Only use links in the new public window.
function directoryReturnTarget(root: HTMLElement, key: string) {
  const [id, href] = key.split(':', 2);
  const home = Array.from(root.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key][href]')).find(
    (link) => link.dataset.historyReturnKey === id,
  );
  if (!home) return root.querySelector<HTMLElement>('[data-history-return-heading]') ?? undefined;
  if (!href) return home;
  const card = home.closest('[data-zone-directory-entry]');
  const links = card?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [];
  return Array.from(links).find((link) => link.getAttribute('href') === href) ?? home;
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
  const { trail, pending, cycle } = useAdmittedWindow(
    JSON.stringify([locale, zoneId, directory.compositionCursor, primaryLanguage]),
    cursor,
    page.next,
    'ready',
    'zone-directory',
    page.zones.length
      ? undefined
      : (target) => {
          if (router.state.status === 'pending') return;
          void router.navigate({ ...directoryLocation(directory, target), replace: true, resetScroll: false });
        },
  );
  useLayoutEffect(() => {
    const directory = root.current;
    if (directory)
      restoreHistoryReturnFocus(router, 'zone-directory', directory, undefined, (key) =>
        directoryReturnTarget(directory, key),
      );
  }, [router, page]);
  const messages = { locale };
  const home = !catalogue && !cursor && !primaryLanguage;
  const title = home ? m.following_kind_zone({}, messages) : m.zone_directory_heading({}, messages);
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
            {heading ?? title}
          </PageHeading>
          {zoneId && !home && heading !== title && <h2 className="text-xl font-semibold">{title}</h2>}
          {home ? (
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">{m.zone_directory_intro({}, messages)}</p>
          ) : (
            <DiscoveryHomeLink kind="zones" locale={locale} zoneId={zoneId} />
          )}
        </div>
        <DirectoryLanguage {...directory} onLanguageChange={onLanguageChange} />
      </header>
      {cycle ? (
        <div className="space-y-3">
          <p role="alert">{m.search_window_repeated({}, messages)}</p>
          <ZoneDirectoryFirstPage {...directory} />
        </div>
      ) : (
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
                  title: pending ? m.public_read_preparing({}, messages) : empty,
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
              <VisitedPageNavigation
                section={title}
                locale={locale}
                trail={trail}
                current={cursor}
                offered={page.next}
                href={(target) => router.buildLocation(directoryLocation(directory, target)).publicHref}
                onMove={(_, target) => void router.navigate(directoryLocation(directory, target))}
              />
            ) : undefined
          }
        />
      )}
    </section>
  );
}

function directoryLocation(
  { zoneId, compositionCursor, primaryLanguage }: Omit<DirectoryAddress, 'locale'>,
  cursor?: string,
) {
  const filter = primaryLanguage ? { primaryLanguage } : cursor ? {} : { view: 'all' as const };
  return zoneId
    ? {
        to: '/zones/$id' as const,
        params: { id: zoneId },
        search: {
          ...(compositionCursor ? { cursor: compositionCursor } : {}),
          ...(cursor ? { directoryCursor: cursor } : {}),
          ...filter,
        },
      }
    : {
        to: '/zones' as const,
        search: { ...(cursor ? { cursor } : {}), ...filter },
      };
}

function DirectoryPageLink({ children, ...directory }: Omit<DirectoryAddress, 'locale'> & { children: ReactNode }) {
  return (
    <Link
      {...directoryLocation(directory)}
      preload={false}
      className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
    >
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
