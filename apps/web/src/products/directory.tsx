import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { cn } from '@rezics/ui/utils';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, ArrowUpRight, ChevronDown, CircleHelp, LockKeyhole } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { CopyLink } from '../media/copy-link';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { useSession } from '../session/query';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { PageHeading } from '../shell/page-heading';
import { ShellPathLink } from '../shell/path-link';
import { productIcons } from '../shell/product-icons';
import { productIds, productName, productPaths, type ProductId } from '../shell/product-navigation';
import { directoryCopy } from './copy';
import { DirectoryFind, Pinned, startAddress, useDirectoryFilters } from './find';
import { m } from '../paraglide/messages.js';
import { directoryChoices, TaskLinks, taskAddresses } from './tasks';
import { importChoices } from './import-choices';
import { ImportLinks } from './imports';
import { TopicGuides } from './guides';
import { ProductShortcuts } from './shortcuts';
import { useProductShortcuts } from './shortcut-store';
import type { ProductSites } from './sites';

// Group related tasks in reading order, with one link and one example per product.
const accents = {
  notes: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  studio: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  dialogue: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  research: 'bg-indigo-100 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200',
  compare: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200',
  cite: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  lists: 'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200',
  rank: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  worlds: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200',
} satisfies Record<ProductId, string>;

type StartChoice = { locale: Locale; initial: string | undefined };

function DirectLink({ locale, initial }: StartChoice) {
  const items = [
    ...productIds.map((id) => ({ value: productPaths[id], label: productName(id, locale) })),
    ...taskAddresses(locale),
  ];
  // A matching importer can suggest an existing start. Only a directory choice may supply a link.
  const [address, select] = useState<string>(
    () => items.find((item) => item.value === initial)?.value ?? productPaths.notes,
  );
  const href = localizeHref(address, { locale });
  return (
    <div className="grid min-w-0 gap-2">
      <ChoiceField label={directoryCopy[locale].directLink} items={items} value={address} onValueChange={select} wrap />
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
        <bdi dir="ltr" className="min-w-0 flex-auto font-mono text-sm wrap-anywhere">
          {href}
        </bdi>
        <CopyLink key={href} href={href} />
      </div>
    </div>
  );
}

function DirectoryHeader({ locale, title, initial }: StartChoice & { title: string }) {
  const copy = directoryCopy[locale];
  return (
    <Dialog>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <PageHeading tabIndex={-1}>{title}</PageHeading>
        <DialogTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              className="group ui-control max-w-full whitespace-normal [@media(scripting:none)]:hidden"
            />
          }
        >
          <CircleHelp aria-hidden />
          {copy.help}
        </DialogTrigger>
      </div>
      <DialogContent className="@container gap-4 sm:max-w-3xl">
        <DialogTitle>{copy.help}</DialogTitle>
        <div className="grid min-w-0 items-start gap-4 @min-[44rem]:grid-cols-[1.45fr_1fr] @min-[44rem]:gap-10">
          <div className="space-y-2 text-sm/6">
            <p>{copy.returning}</p>
            <p className="text-muted-foreground">{copy.access}</p>
          </div>
          <DirectLink key={initial} locale={locale} initial={initial} />
        </div>
      </DialogContent>
      <noscript>
        <p className="mt-3 text-sm text-muted-foreground">{copy.access}</p>
      </noscript>
    </Dialog>
  );
}

function Website({ origin, product, locale }: { origin: string; product: ProductId; locale: Locale }) {
  const website = new URL(origin);
  website.pathname = localizeHref(productPaths[product], { locale });
  const { href, hostname } = website;
  return (
    <div
      role="group"
      aria-label={productName(product, locale) + ' · ' + hostname}
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1.5 pb-1 @min-[50rem]:px-4"
    >
      <a
        href={href}
        rel="noreferrer"
        className="ui-touch-target inline-flex min-w-0 flex-[1_1_8rem] items-center gap-1 text-sm font-medium underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-foreground"
      >
        <bdi dir="ltr" className="min-w-0 wrap-anywhere">
          {hostname}
        </bdi>
        <ArrowUpRight aria-hidden className="size-4 shrink-0" />
      </a>
      <div className="min-w-0 max-w-full [@media(scripting:none)]:hidden">
        <CopyLink key={href} href={href} />
      </div>
    </div>
  );
}

function ProductLink({
  product,
  heading,
  locale,
  guest,
  origins,
  pinned,
}: {
  product: ProductId;
  heading: string | undefined;
  locale: Locale;
  guest: boolean;
  origins: string[] | undefined;
  pinned: boolean;
}) {
  const router = useRouter();
  const path = productPaths[product];
  const Icon = productIcons[product];
  // Dialogue admits a local review only at its bare start. Private draft links retain the Studio guard.
  const signIn = guest && product !== 'dialogue' && isSignedInPath(path);
  const copy = directoryCopy[locale];
  return (
    <li className="flex min-w-0 flex-col border-t py-1">
      <ShellPathLink
        path={path}
        href={localizeHref(path, { locale })}
        data-history-return-key={product}
        onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
        className="group grid min-w-0 only:grow grid-cols-[auto_1fr_auto] content-start items-center gap-x-3 gap-y-1 rounded-lg px-1.5 py-2.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground @min-[50rem]:p-4"
      >
        <span
          className={cn(
            'row-span-2 grid size-10 shrink-0 place-items-center self-start rounded-xl @min-[50rem]:row-span-1',
            accents[product],
          )}
        >
          <Icon aria-hidden className="size-5" />
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3">
          <span className="text-lg/6 font-semibold tracking-tight underline-offset-4 group-hover:underline">
            {productName(product, locale)}
          </span>
          {heading && <span className="text-sm font-medium">{heading}</span>}
          {pinned && <Pinned locale={locale} />}
          {signIn && (
            <span className="flex items-center gap-1 text-xs/5 text-muted-foreground">
              <LockKeyhole aria-hidden className="size-3.5 shrink-0" />
              {copy.signIn}
            </span>
          )}
        </span>
        <ArrowRight aria-hidden className="size-4 text-muted-foreground group-hover:text-foreground" />
        <span className="col-span-2 col-start-2 text-sm/5 text-muted-foreground @min-[50rem]:col-span-full @min-[50rem]:mt-1 @min-[50rem]:leading-6">
          {copy.tasks[product]}
        </span>
      </ShellPathLink>
      {origins?.map((origin) => (
        <Website key={origin} product={product} locale={locale} origin={origin} />
      ))}
    </li>
  );
}

export function ProductDirectory({ sites }: { sites: ProductSites }) {
  const router = useRouter();
  const locale = getLocale();
  const session = useSession();
  const root = useRef<HTMLDivElement>(null);
  const title = productName('products', locale);
  const copy = directoryCopy[locale];
  const { query, source, find, filterImports } = useDirectoryFilters(locale);
  const { matches, products, sections, tasksFirst, firstAddress } = directoryChoices(locale, query);
  const store = useProductShortcuts();
  const pinned = query ? store.selection : [];
  const shortcuts =
    store.key && (!query || products.length || sections.length) ? (
      <ProductShortcuts key={store.key} locale={locale} store={store} initialQuery={query} />
    ) : null;
  const guest = session.state === 'signed-out';
  const tasks = <TaskLinks locale={locale} guest={guest} sections={sections} filtered={!!query} pinned={pinned} />;
  const imports = importChoices(locale, query || source, guest);
  const initial =
    (source || !firstAddress) && imports.length === 1
      ? startAddress(imports[0]!.path, imports[0]!.search)
      : firstAddress;
  // Match Zone actions by name. Help examples can mention unrelated tasks like scheduling a book club.
  const guides = matches(
    copy.guides,
    copy.shortGuides,
    m.discover_zones({}, { locale }),
    m.zones_owner_create({}, { locale }),
    directoryCopy.en.guides,
    m.discover_zones({}, { locale: 'en' }),
    m.zones_owner_create({}, { locale: 'en' }),
  );
  const groups = [
    ...sections.map((section) => section.group),
    ...(!query || imports.length ? ['imports' as const] : []),
    ...(guides ? ['guides' as const] : []),
  ];
  const found = !!(products.length || groups.length);
  const choices = products.length + imports.length + sections.reduce((count, { rows }) => count + rows.length, 0);
  const showJumps = !query || (groups.length > 1 && choices > 8);
  useLayoutEffect(() => {
    const page = root.current;
    if (!page) return;
    restoreHistoryReturnFocus(router, 'products', page, undefined, (key) =>
      Array.from(page.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')).find(
        (link) => link.dataset.historyReturnKey === key,
      ),
    );
  }, [router]);
  return (
    <div
      className="@container mx-auto w-full min-w-0 max-w-6xl scroll-mt-[var(--shell-header-height)] space-y-5 py-3 pb-10 wrap-anywhere [&_a]:scroll-mb-[calc(var(--bottom-nav-height)+1rem)] [&_a]:scroll-mt-[calc(var(--shell-header-height)+1rem)]"
      ref={root}
    >
      <DirectoryHeader locale={locale} title={title} initial={initial} />
      <DirectoryFind
        locale={locale}
        query={query}
        find={(text) => {
          find(text);
          // Search can start from Imports far down the page. Leave Back free to restore the original row.
          root.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
        }}
        found={found}
        shortcuts={shortcuts}
        showAll={() => {
          find('');
          root.current?.querySelector('h1')?.focus();
        }}
      />
      {showJumps && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium @min-[30rem]:gap-x-5">
          {!query && shortcuts}
          {groups.map((group) => (
            <a
              key={group}
              href={`#${group}`}
              onClick={(event) => {
                if (
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey
                )
                  return;
                const heading = root.current?.querySelector<HTMLElement>(`#${group}`);
                if (!heading) return;
                // A native fragment history entry would detach the router's return target.
                event.preventDefault();
                heading.focus({ preventScroll: true });
                heading.scrollIntoView({ block: 'start' });
              }}
              className="ui-touch-target inline-flex items-center gap-1 underline-offset-4 hover:underline"
            >
              {group === 'guides' ? directoryCopy[locale].shortGuides : directoryCopy[locale][group]}{' '}
              <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
            </a>
          ))}
        </div>
      )}
      {tasksFirst && tasks}
      {products.some(({ product }) => sites[product]?.length) && (
        <p className="max-w-3xl text-sm/6 text-muted-foreground">{directoryCopy[locale].sites}</p>
      )}
      {!!products.length && (
        <nav aria-label={title}>
          <ul className="grid min-w-0 gap-x-5 @min-[36rem]:grid-cols-2 @min-[50rem]:grid-cols-3">
            {products.map(({ product, heading }) => (
              <ProductLink
                key={product}
                product={product}
                heading={heading}
                origins={sites[product]}
                pinned={pinned.includes(productPaths[product])}
                locale={locale}
                guest={guest}
              />
            ))}
          </ul>
        </nav>
      )}
      {!tasksFirst && tasks}
      <ImportLinks
        locale={locale}
        guest={guest}
        filtered={!!query}
        query={source}
        setQuery={filterImports}
        results={imports}
      />
      <div hidden={!guides}>
        <TopicGuides locale={locale} guest={guest} />
      </div>
    </div>
  );
}
