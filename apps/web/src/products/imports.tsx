import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { ArrowRight, ListFilter, LockKeyhole, X } from 'lucide-react';
import { useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { websiteSignInHref } from '../session/return-target';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';
import { ShellPathLink } from '../shell/path-link';
import { directoryCopy } from './copy';
import type { ImportChoice } from './import-choices';

export function ImportLinks({
  locale,
  guest,
  filtered,
  query,
  setQuery,
  results,
}: {
  locale: Locale;
  guest: boolean;
  filtered: boolean;
  query: string;
  setQuery: (text: string) => void;
  results: ImportChoice[];
}) {
  const router = useRouter();
  const copy = directoryCopy[locale];
  const search = useRef<HTMLInputElement>(null);
  if (filtered && !results.length) return null;
  return (
    <section aria-labelledby="imports" className="min-w-0 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="imports"
          tabIndex={-1}
          className="scroll-mt-[calc(var(--shell-header-height)+1rem)] text-xl font-semibold tracking-tight"
        >
          {copy.openFile}
        </h2>
        {!filtered && (
          <div className="relative min-w-0 grow basis-full @min-[40rem]:max-w-80 @min-[40rem]:basis-72">
            <ListFilter
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={search}
              type="text"
              autoComplete="off"
              spellCheck={false}
              aria-label={copy.filter}
              placeholder={copy.filter}
              maxLength={80}
              value={query}
              className="ps-9 pe-11"
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && query && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  setQuery('');
                }
              }}
            />
            {query && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute end-0 top-1/2 -translate-y-1/2"
                aria-label={m.library_clear_state({}, { locale })}
                onClick={() => {
                  setQuery('');
                  search.current?.focus();
                }}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
        )}
      </div>
      <p className="my-3 text-sm/6 text-muted-foreground">{copy.pickSource}</p>
      <p role="status" className={results.length ? 'sr-only' : 'py-3 text-sm'}>
        {results.length ? copy.imports + ' (' + results.length + ')' : copy.noSource}
      </p>
      <ul className="grid gap-x-8 @min-[42rem]:grid-cols-2">
        {results.map(({ id, name, format, path, search, next, privateAction }) => {
          const href = search ? path + '?' + new URLSearchParams(search) : path;
          const destination = localizeHref(href, { locale });
          const needsSignIn = guest && (privateAction || (id !== 'dialogue' && isSignedInPath(path)));
          return (
            <li key={id} className="min-w-0 border-t">
              <ShellPathLink
                path={needsSignIn ? undefined : path}
                search={needsSignIn ? undefined : search}
                href={needsSignIn ? websiteSignInHref(destination) : destination}
                data-history-return-key={'import-' + id}
                onClick={(event) => rememberHistoryReturnFocus(router, 'products', event)}
                className="group flex min-h-11 items-center gap-3 rounded-lg px-1.5 py-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground"
              >
                <span className="min-w-0 grow">
                  <span className="flex flex-wrap items-center gap-x-2 font-medium">
                    <span className="underline-offset-4 group-hover:underline">{name}</span>
                    {needsSignIn && (
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        <LockKeyhole aria-hidden className="size-3.5 shrink-0" />
                        {copy.signIn}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block wrap-anywhere text-muted-foreground">{next}</span>
                </span>
                <bdi dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
                  {format}
                </bdi>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </ShellPathLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
