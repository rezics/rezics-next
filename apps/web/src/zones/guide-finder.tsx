import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { useShellZoneHeader } from '../shell/zone-header';
import type { ZonePublic } from './appearance';
import { guideMatches, readGuide, type GuideScan } from './guide-search';
import { zoneLabel } from './zone-title';

const windowSize = 8;

function GuideResults({ scan, locale, query }: { scan: GuideScan; locale: string; query: string }) {
  const matches = useMemo(() => guideMatches(scan.entries, query, locale), [scan.entries, query, locale]);
  const [limit, setLimit] = useState(windowSize);
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    if (limit > windowSize) {
      const firstNew = list.current?.children[limit - windowSize]?.querySelector('summary');
      firstNew?.focus({ preventScroll: true });
      firstNew?.scrollIntoView({ block: 'nearest' });
    }
  }, [limit]);
  return (
    <div className="min-w-0 wrap-anywhere">
      <p role="status" className="pb-2 text-sm text-muted-foreground">
        {matches.length ? m.zone_find_matches({ count: matches.length }) : m.zone_find_empty()}
      </p>
      <ol ref={list} className="divide-y border-t">
        {matches.slice(0, limit).map(({ entry, excerpt }) => {
          const { href, route, page, heading, paragraphs } = entry;
          const title = heading ?? page;
          return (
            <li key={href}>
              <NativeDisclosure
                label={
                  <span className="min-w-0 flex-1 space-y-1 text-start wrap-anywhere">
                    <span className="block font-normal text-muted-foreground">
                      <bdi dir="ltr">/{route}</bdi>
                      {heading && (
                        <>
                          {' '}
                          · <bdi lang={page.lang}>{page.text}</bdi>
                        </>
                      )}
                    </span>
                    <bdi className="block text-base font-semibold" lang={title.lang}>
                      {title.text}
                    </bdi>
                    {excerpt.text && (
                      <bdi lang={excerpt.lang} className="block font-normal group-open/disclosure:hidden">
                        {excerpt.text}
                      </bdi>
                    )}
                  </span>
                }
              >
                <div className="flex flex-wrap items-start gap-2 pb-3">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonVariants({ className: 'ui-control h-auto whitespace-normal' })}
                  >
                    {m.zone_find_open()} <ArrowUpRight aria-hidden />
                  </a>
                  <CopyLink href={href} />
                </div>
                {paragraphs.map(({ text, lang }, index) => (
                  <p key={index} lang={lang} dir="auto" className="mb-2 text-base leading-7 whitespace-pre-wrap">
                    {text}
                  </p>
                ))}
              </NativeDisclosure>
            </li>
          );
        })}
      </ol>
      {limit < matches.length && (
        <Button className="ui-control" variant="outline" onClick={() => setLimit(limit + windowSize)}>
          {m.disclosure_show_more()}
        </Button>
      )}
    </div>
  );
}

// An upward jump brings the Zone masthead back, including wrapped page links on a phone.
export function GuideReading({ tools, children }: { tools: ReactNode; children: ReactNode }) {
  const shell = useShellZoneHeader();
  const masthead = shell?.origin?.mode === 'auto-hide' ? shell.origin.masthead : undefined;
  const column = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = column.current;
    if (!node || !masthead) return;
    const measure = () => node.style.setProperty('--guide-masthead', masthead.offsetHeight + 'px');
    const observer = new ResizeObserver(measure);
    observer.observe(masthead);
    measure();
    return () => {
      observer.disconnect();
      node.style.removeProperty('--guide-masthead');
    };
  }, [masthead]);
  return (
    <div ref={column} className="min-w-0">
      <div
        data-hidden={shell?.state === 'hidden' || undefined}
        className="sticky top-[calc(var(--shell-rail-top,0px)+var(--guide-masthead,0px))] z-20 mb-3 flex flex-wrap items-start justify-between gap-x-2 border-b bg-background data-[hidden=true]:top-0 has-[details[open]]:max-h-[50dvh] has-[details[open]]:overflow-y-auto"
      >
        {tools}
      </div>
      {children}
    </div>
  );
}

export function GuideFinder({ zone, locale }: { zone: ZonePublic; locale: string }) {
  const [query, setQuery] = useState('');
  const [scan, setScan] = useState<GuideScan>();
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const name = zoneLabel(zone, locale);
  useLayoutEffect(() => () => request.current?.abort(), []);

  function begin() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    void readGuide(zone, locale, controller.signal, setScan);
  }
  return (
    <Dialog
      onOpenChange={(open, details) => {
        // The manual copy field owns its first Escape and returns focus to Copy link.
        if (details.reason === 'escape-key' && details.event.target instanceof HTMLTextAreaElement) {
          details.cancel();
          return;
        }
        if (open) begin();
        else {
          request.current?.abort();
          setScan(undefined);
          setQuery('');
        }
      }}
    >
      <DialogTrigger render={<Button variant="ghost" className="ui-control h-auto max-w-full whitespace-normal" />}>
        <Search aria-hidden /> {m.zone_find_title()}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        initialFocus={input}
        className="top-[6dvh] flex max-h-[88dvh] min-w-0 translate-y-0 flex-col gap-3 overflow-y-auto p-4 sm:max-w-xl sm:p-6"
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 space-y-1 wrap-anywhere">
            <DialogTitle className="text-lg font-semibold">{m.zone_find_title()}</DialogTitle>
            <DialogDescription>
              {name && (
                <>
                  <bdi lang={name.lang}>{name.text}</bdi> ·{' '}
                </>
              )}
              {zone.visibility === 'unlisted' && <>{m.zones_owner_unlisted()} · </>}
              {m.zone_find_scope({ count: zone.navigation.length })}
            </DialogDescription>
          </div>
          <DialogClose
            render={
              <Button
                size="icon"
                variant="ghost"
                className="ui-touch-target"
                aria-label={m.report_copy_recovery_close()}
              />
            }
          >
            <X aria-hidden />
          </DialogClose>
        </div>
        {scan?.state === 'changed' ? (
          <div role="alert" className="space-y-3">
            <p>{m.zone_find_changed()}</p>
            <Button className="ui-control" onClick={() => window.location.reload()}>
              {m.settings_reload()}
            </Button>
          </div>
        ) : (
          <>
            <Input
              ref={input}
              type="search"
              autoComplete="off"
              maxLength={120}
              className="ui-control shrink-0"
              aria-label={m.zone_find_title()}
              placeholder={m.zone_find_placeholder()}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {scan && scan.state !== 'done' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span role="status">
                  {scan.state === 'reading'
                    ? m.zone_find_progress({ checked: scan.checked, count: zone.navigation.length })
                    : m.library_bulk_recovery_phase_stopped()}
                </span>
                <Button
                  variant="outline"
                  className="ui-control"
                  onClick={() => {
                    if (scan.state === 'reading') {
                      request.current?.abort();
                      setScan({ ...scan, state: 'stopped' });
                    } else begin();
                  }}
                >
                  {scan.state === 'reading' ? m.zone_guide_stop() : m.zone_editor_retry()}
                </Button>
              </div>
            )}
            {scan?.state === 'done' && (
              <div key={query} className="min-h-0 overflow-y-auto overscroll-contain px-1">
                {!!scan.skipped.length && (
                  <div className="mb-2 space-y-2">
                    <NativeDisclosure label={m.zone_find_incomplete({ count: scan.skipped.length })}>
                      <ul>
                        {scan.skipped.map((path) => (
                          <li key={path}>
                            <bdi dir="ltr">/{path}</bdi>
                          </li>
                        ))}
                      </ul>
                    </NativeDisclosure>
                    <Button variant="outline" className="ui-control" onClick={begin}>
                      {m.zone_editor_retry()}
                    </Button>
                  </div>
                )}
                {scan.entries.length > 0 && <GuideResults scan={scan} locale={locale} query={query} />}
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
