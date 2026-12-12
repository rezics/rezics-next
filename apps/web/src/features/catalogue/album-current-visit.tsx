import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import {
  albumCurrentVisitFromReturnHash,
  albumCurrentVisitMatches,
  albumCurrentVisitReturnHref,
  type AlbumCurrentReading,
  type AlbumCurrentVisitOrigin,
} from './album-current-visit-model';

const publicLinkClass =
  'inline-flex max-w-full items-center whitespace-normal underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export function AlbumCurrentVisitGate({
  id,
  slug,
  locale,
  origin,
  token,
  renderCorrection,
}: {
  id: string;
  slug: string;
  locale: string;
  origin: AlbumCurrentVisitOrigin;
  token: string;
  renderCorrection: () => ReactNode;
}) {
  const [chosenGlobal, setChosenGlobal] = useState(false);
  const returnLink = useRef<HTMLAnchorElement>(null);
  const o = { locale: locale as never };
  const returnHref = albumCurrentVisitReturnHref(origin, token);
  if (!returnHref) return <AlbumCurrentVisitUnsupported id={id} slug={slug} locale={locale} />;
  const context =
    origin.context.population === 'global'
      ? m.ctxw_global({}, o)
      : origin.context.label || m.library_following_kind_realm({}, o);
  return (
    <div
      data-album-current-visit={origin.subject.id}
      className="mx-auto w-full min-w-0 max-w-4xl pt-5 [overflow-wrap:anywhere]"
    >
      <header className="space-y-3 px-4 sm:px-6">
        {!chosenGlobal && (
          <>
            <PageHeading className="font-sans">{m.album_current_visit_title({}, o)}</PageHeading>
            <p className="text-lg font-medium" dir="auto">
              {m.album_current_origin({ subject: origin.subject.label, context }, o)}
            </p>
            <p className="max-w-prose text-sm text-muted-foreground">{m.album_current_global_boundary({}, o)}</p>
          </>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {!chosenGlobal && (
            <Button
              type="button"
              className="h-auto min-h-11 max-w-full whitespace-normal break-words"
              onClick={(event) => {
                // Transfer keyboard focus while both controls are still mounted.
                if (event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget)
                  returnLink.current?.focus();
                setChosenGlobal(true);
              }}
            >
              {m.album_current_global_choice({}, o)}
            </Button>
          )}
          <a
            ref={returnLink}
            className={`${publicLinkClass} min-h-11`}
            href={chosenGlobal ? returnHref : origin.address}
          >
            {m.album_current_return_original({}, o)}
          </a>
        </div>
      </header>
      {chosenGlobal && renderCorrection()}
    </div>
  );
}

export function AlbumCurrentVisitUnsupported({ id, slug, locale }: { id: string; slug: string; locale: string }) {
  const o = { locale: locale as never };
  const restart = `/${locale}/subjects/${id}/${slug}/album`;
  return (
    <article className="mx-auto w-full max-w-4xl space-y-5 px-4 py-8 sm:px-6">
      <PageHeading className="font-sans">{m.album_current_visit_title({}, o)}</PageHeading>
      <p role="status" className="max-w-prose text-muted-foreground">
        {m.album_current_origin_unsupported({}, o)}
      </p>
      <a
        className={buttonVariants({ variant: 'outline', className: 'h-auto min-h-11 max-w-full whitespace-normal' })}
        href={restart}
      >
        {m.album_current_restart_global({}, o)}
      </a>
    </article>
  );
}

export function AlbumCurrentVisitReturn({
  locale,
  current,
  validateAddress,
}: {
  locale: string;
  current?: AlbumCurrentReading | undefined;
  validateAddress: (value: unknown, locale: string) => string | undefined;
}) {
  const [changed, setChanged] = useState(false);
  const handled = useRef('');
  const o = { locale: locale as never };
  const key = JSON.stringify([current ?? null, locale]);
  useEffect(() => {
    const marker = albumCurrentVisitFromReturnHash(window.location.hash, locale, validateAddress);
    if (!marker || handled.current === key) return;
    let cancelled = false;
    const cancel = () => {
      handled.current = key;
      cancelled = true;
    };
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('focusin', cancel, true);
    const frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      handled.current = key;
      const matches = !!marker.origin && !!current && albumCurrentVisitMatches(marker.origin, current);
      const address = matches ? marker.origin!.address : `${window.location.pathname}${window.location.search}`;
      window.history.replaceState(window.history.state, '', address);
      const heading = document.querySelector('main h1, h1');
      if (heading instanceof HTMLElement) heading.focus();
      if (!matches) setChanged(true);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('focusin', cancel, true);
    };
  }, [current, key, locale, validateAddress]);
  return changed ? (
    <p role="status" className="text-sm text-muted-foreground">
      {m.album_current_return_changed({}, o)}
    </p>
  ) : null;
}
