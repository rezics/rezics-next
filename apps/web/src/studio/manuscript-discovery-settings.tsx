import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLinkIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { bookDiscoveryHref } from '../search/search-params';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { discoverySettings, type DiscoverySetting } from './manuscript-discovery';
import { manuscriptDiscoveryCopy } from './manuscript-discovery-copy';
import { manuscriptCopy } from './manuscript-editor-copy';

type Props = {
  catalogueId: string;
  revisionId: string;
  title: string | null;
  locale: Locale;
  current(): boolean;
  unavailable(): void;
};

export function DiscoverySettings({ catalogueId, revisionId, title, locale, current, unavailable }: Props) {
  const copy = manuscriptDiscoveryCopy[locale];
  const book = manuscriptCopy[locale];
  const accessId = useId();
  const [setting, setSetting] = useState<DiscoverySetting | null>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);

  async function refresh(previous?: DiscoverySetting) {
    if (!current() || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const change = previous && {
      expectedViewer: previous.viewer,
      key: crypto.randomUUID(),
      etag: previous.etag,
      enabled: !previous.enabled,
    };
    setBusy(true);
    const next = await readWithin(
      (signal) => discoverySettings.send({ catalogueId, revisionId, change }, signal),
      controller.signal,
      8000,
    ).catch(() => null);
    if (controller.signal.aborted || !current()) return;
    request.current = null;
    setBusy(false);
    if (!next || next.title !== title) {
      unavailable();
      setSetting(next && !next.title && next.enabled ? next : null);
    } else setSetting(next);
    status.current?.focus();
  }

  let message: string | null = null;
  let action: string | null = copy.settings;
  if (setting === null) {
    message = copy.reload;
    action = null; // The share dialog owns rechecking an unconfirmed opening.
  } else if (setting?.enabled) {
    message = title ? copy.on : null;
    action = copy.disable;
  } else if (setting) {
    message = !setting.independent ? copy.linked : title ? copy.off + ' ' + copy.explain : copy.off;
    action = setting.independent && title ? copy.enable : null;
  }
  const explainAccess = !busy && setting?.independent;
  return (
    <div className="grid min-w-0 justify-items-start gap-2 border-t pt-3 text-sm">
      <p
        role="status"
        tabIndex={-1}
        ref={status}
        className="text-muted-foreground empty:hidden focus-visible:outline-offset-4"
      >
        {busy ? m.candidate_loading({}, { locale }) : message}
        {explainAccess ? (
          <span id={accessId} className="mt-1 block text-foreground">
            {copy.linkAccess(book.opening, book.reviewWithdrawal)}
          </span>
        ) : null}
      </p>
      {action ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control h-auto max-w-full whitespace-normal"
          aria-describedby={explainAccess ? accessId : undefined}
          disabled={busy}
          onClick={() => void refresh(setting ?? undefined)}
        >
          {action}
        </Button>
      ) : null}
      {title && (
        <a
          className="ui-touch-target inline-flex items-center gap-1.5 text-primary underline underline-offset-4"
          target="_blank"
          rel="noopener noreferrer"
          href={bookDiscoveryHref(locale, 'schema:Book', title)}
        >
          {copy.catalogue}
          <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
          <span className="sr-only">{m.books_catalogue_new_tab({}, { locale })}</span>
        </a>
      )}
    </div>
  );
}
