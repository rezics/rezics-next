import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Share2Icon } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import * as v from 'valibot';
import { bookIdLabel } from '../books/book-id-label';
import { hostedOpeningHref } from '../books/reader/address';
import { readWithin } from '../kernel/read-deadline';
import { BookShareActions } from '../media/book-share-dialog';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { readPublicOpeningTitle } from './hosted-release-reader-link-public';
import { manuscriptInput } from './manuscript-contract';
import { DiscoverySettings } from './manuscript-discovery-settings';
import { manuscriptCopy } from './manuscript-editor-copy';

type Props = {
  catalogueId: string;
  openingRevisionId: string;
  hasRelease: boolean;
  current: () => boolean;
  locale: Locale;
  compact?: boolean;
};

export function ShareOpening(props: Props) {
  return <OpeningLink key={JSON.stringify([props.catalogueId, props.openingRevisionId, props.locale])} {...props} />;
}

function OpeningLink({ catalogueId, openingRevisionId, hasRelease, current, locale, compact = false }: Props) {
  const copy = manuscriptCopy[locale];
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState<string | null>();
  const copyButton = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);

  useLayoutEffect(() => {
    if (title !== undefined && document.activeElement === status.current) copyButton.current?.focus();
  }, [title]);

  async function confirmOpening(expected?: string) {
    if (!current()) return false;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (!expected) {
      if (document.activeElement === copyButton.current) status.current?.focus();
      setTitle(undefined);
    }
    const data = { catalogueId, openingRevisionId, hasRelease };
    const observed = await readWithin(
      (signal) => readPublicOpeningTitle({ data, signal }),
      controller.signal,
      5000,
    ).catch(() => null);
    if (controller.signal.aborted || !current()) return false;
    if (!v.is(manuscriptInput.entries.title, observed) || (expected && expected !== observed)) {
      if (document.activeElement === copyButton.current) status.current?.focus();
      setTitle(null);
      return false;
    }
    setTitle(observed);
    return true;
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next && !current()) return;
        setOpen(next);
        if (next) void confirmOpening();
        else request.current?.abort();
      }}
    >
      <DialogTrigger
        render={
          <Button
            type="button"
            variant={compact ? 'ghost' : 'outline'}
            className={compact ? 'ui-touch-target' : 'ui-control'}
            size={compact ? 'icon' : 'default'}
          />
        }
      >
        <Share2Icon data-icon="inline-start" />
        <span className={compact ? 'sr-only' : undefined}>{copy.shareOpening}</span>
      </DialogTrigger>
      <DialogContent
        initialFocus={() => copyButton.current ?? status.current}
        className="max-h-[calc(100dvh-2rem)] gap-4 overflow-auto sm:max-w-md"
      >
        <DialogHeader className="min-w-0 gap-2 pe-7">
          <DialogTitle>{copy.shareOpening}</DialogTitle>
          {open && title ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2">
              <span className="text-sm text-muted-foreground">{m.studio_books_published({}, { locale })}</span>
              <bdi className="text-lg font-semibold wrap-anywhere">{title}</bdi>
              <ResourceIdentifier value={catalogueId} label={bookIdLabel[locale]} locale={locale} />
            </div>
          ) : null}
          <DialogDescription ref={status} tabIndex={-1} className="text-sm" role="status">
            {title === undefined
              ? m.candidate_loading({}, { locale })
              : title === null
                ? copy.shareUnavailable
                : copy.shareHelp}
          </DialogDescription>
        </DialogHeader>
        {open && title ? (
          <BookShareActions
            copyButton={copyButton}
            title={title}
            href={new URL(hostedOpeningHref(catalogueId, locale), window.location.origin).href}
            beforeCopy={() => confirmOpening(title)}
          />
        ) : title === null ? (
          <Button
            ref={copyButton}
            type="button"
            variant="outline"
            className="ui-control w-fit"
            onClick={() => void confirmOpening()}
          >
            {copy.retryDetails}
          </Button>
        ) : null}
        {open && title !== undefined && current() ? (
          <DiscoverySettings
            catalogueId={catalogueId}
            revisionId={openingRevisionId}
            title={title}
            locale={locale}
            current={current}
            unavailable={() => setTitle(null)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
