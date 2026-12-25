import { ResourceIdentifier } from '../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, type MouseEventHandler, type ReactNode } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';

/** Long labels wrap on the official control instead of a custom target size. */
export const moderationControl = 'ui-control';

export const moderationLink = 'ui-control inline-flex items-center gap-2 text-sm underline underline-offset-4';

export function ModerationReadNotice({
  message,
  role,
  busy,
  children,
}: {
  message: string;
  role: 'alert' | 'status';
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <ContentItemFrame
      as="div"
      role={role}
      aria-live={role === 'status' ? 'polite' : undefined}
      aria-busy={busy}
      className="min-w-0 space-y-3 p-4 sm:p-6"
    >
      <ContentItemHeading level={2} className="text-base font-semibold wrap-anywhere">
        {message}
      </ContentItemHeading>
      {children}
    </ContentItemFrame>
  );
}

export type ModerationReferenceField = { label: string; value: ReactNode };

export function ModerationDisclosure({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details className={cn('min-w-0 border-t pt-2', className)}>
      <NativeDisclosureSummary className="w-fit max-w-full cursor-pointer rounded-sm text-sm font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {label}
      </NativeDisclosureSummary>
      {children}
    </details>
  );
}

/** References remain selectable without competing with the retained human evidence. */
export function ModerationReference({
  fields,
  label = m.reporter_status_reference(),
  stacked = false,
  children,
}: {
  fields: readonly ModerationReferenceField[];
  label?: string;
  stacked?: boolean;
  children?: ReactNode;
}) {
  return (
    <ModerationDisclosure label={label}>
      <dl className={cn('grid min-w-0 gap-4 py-3 text-sm', stacked ? 'relative z-20' : 'sm:grid-cols-2')}>
        {fields.map((field) => (
          <div key={field.label} className="min-w-0 space-y-1">
            <dt className="text-muted-foreground">{field.label}</dt>
            <dd dir="ltr" className="select-text break-all font-mono leading-6">
              {field.value}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </ModerationDisclosure>
  );
}

export function ModerationScope({
  compact = false,
  kind,
  id,
  label,
}: {
  compact?: boolean;
  kind: 'board' | 'catalogue' | 'realm';
  id?: string;
  label?: string | null | undefined;
}) {
  const scopeLabel = {
    board: m.moderation_queue_board,
    catalogue: m.moderation_scope_catalogue,
    realm: m.moderation_scope_realm_reports,
  }[kind];
  return (
    <div
      className={cn(
        'min-w-0 space-y-2 border-l-2 border-primary pl-4',
        compact && 'max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:space-y-0',
      )}
    >
      <p className={cn('text-xs font-medium text-muted-foreground', compact && 'max-sm:sr-only')}>
        {m.moderation_scope_label()}
      </p>
      <p className="min-w-0 text-base font-semibold wrap-anywhere">{label || scopeLabel()}</p>
      {id && <ResourceIdentifier value={id} />}
    </div>
  );
}

/** One flat review region follows the evidence; command owners supply their own controls. */
export function ModerationActionRegion({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-4 border-t pt-5">
      <h3 id={heading} className="text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Keep dangerous operands visible even when the current target cannot be opened. */
export function ModerationActionTarget({
  kind,
  id,
  reference,
}: {
  kind: string;
  id: string;
  reference?: { label: string; value: string };
}) {
  return (
    <div className="min-w-0 space-y-2 border-l-2 border-border pl-3 text-sm">
      <p className="font-medium">{m.moderation_action_target()}</p>
      <p className="min-w-0 [overflow-wrap:anywhere]">
        {kind}{' '}
        <code dir="ltr" className="select-text break-all">
          {id}
        </code>
      </p>
      {reference ? (
        <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <code dir="ltr" className="select-text break-all">
            {reference.label}: {reference.value}
          </code>
        </p>
      ) : null}
    </div>
  );
}

export function DismissReport({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  const hint = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        type="button"
        variant="outline"
        className={moderationControl}
        disabled={disabled}
        aria-describedby={hint}
        onClick={onClick}
      >
        {m.moderation_dismiss()}
      </Button>
      <p id={hint} className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
        {m.moderation_queue_dismiss_hint()}
      </p>
    </div>
  );
}
