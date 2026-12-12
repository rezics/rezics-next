import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { CreatorEditionOriginReceipt, CreatorEditionOriginResolution } from './creator-edition-origin';

type OriginPanelProps = {
  resolution: CreatorEditionOriginResolution;
  occurrence?: 'checking' | 'present' | 'missing' | undefined;
  onReturn?: (() => void) | undefined;
  onRestart?: () => void;
  editionId?: string | null | undefined;
  sourceRevisionId?: string | null | undefined;
  children?: ReactNode;
};

export function CreatorEditionOriginPanel({
  resolution,
  occurrence,
  onReturn,
  onRestart,
  editionId,
  sourceRevisionId,
  children,
}: OriginPanelProps) {
  const isCurrent = resolution.kind === 'current';
  const text = !isCurrent
    ? m.creator_edition_origin_lost()
    : occurrence === 'checking'
      ? m.creator_edition_origin_checking()
      : occurrence === 'present'
        ? m.creator_edition_origin_present()
        : occurrence === 'missing'
          ? m.creator_edition_origin_missing()
          : m.creator_edition_origin_available();
  return (
    <section
      aria-label={m.creator_edition_origin_heading()}
      className="mb-5 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-b pb-4 text-sm wrap-anywhere"
      data-creator-edition-origin={isCurrent ? 'current' : 'lost'}
    >
      <h2 className="sr-only">{m.creator_edition_origin_heading()}</h2>
      <p aria-live="polite" className="max-w-prose text-muted-foreground">
        {text}
      </p>
      {editionId || sourceRevisionId ? (
        <details className="order-last w-full min-w-0 text-xs">
          <NativeDisclosureSummary className="min-h-10 cursor-pointer content-center font-medium">
            {m.creator_edition_origin_heading()}
          </NativeDisclosureSummary>
          <dl className="mt-1 grid min-w-0 gap-2 text-sm sm:grid-cols-2">
            {editionId ? (
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.creator_edition_origin_edition()}</dt>
                <dd className="break-all font-mono select-all">{editionId}</dd>
              </div>
            ) : null}
            {sourceRevisionId ? (
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.creator_edition_origin_source_revision()}</dt>
                <dd className="break-all font-mono select-all">{sourceRevisionId}</dd>
              </div>
            ) : null}
          </dl>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {isCurrent && onReturn ? (
          <Button className="ui-control" variant="outline" onClick={onReturn} type="button">
            {m.creator_edition_origin_return()}
          </Button>
        ) : null}
        {onRestart ? (
          <Button className="ui-control" variant="ghost" onClick={onRestart} type="button">
            {m.creator_edition_origin_restart()}
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function originReceiptHasEdition(
  receipt: CreatorEditionOriginReceipt,
  editionId: string | null | undefined,
): boolean {
  return Boolean(receipt.editionId && editionId && receipt.editionId === editionId);
}
