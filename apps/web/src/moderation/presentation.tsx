import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, type ReactNode } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';

/** Long labels wrap on the official control instead of a custom target size. */
export const moderationControl = 'h-auto min-h-7 max-w-full whitespace-normal break-words';

export const moderationLink =
  'inline-flex max-w-full items-center gap-2 text-sm underline underline-offset-4 [overflow-wrap:anywhere]';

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

/** Admission describes this read only; native action advice remains with each form. */
export function ModerationScope({
  kind,
  id,
  label,
  admitted,
}: {
  kind: 'board' | 'catalogue' | 'space' | 'realm';
  id?: string;
  label?: string | null | undefined;
  admitted: boolean;
}) {
  const scopeLabel = {
    board: m.moderation_queue_board,
    catalogue: m.moderation_scope_catalogue,
    space: m.moderation_scope_space_reports,
    realm: m.moderation_scope_realm_reports,
  }[kind];
  return (
    <div className="min-w-0 space-y-2 border-l-2 border-primary pl-4">
      <p className="text-xs font-medium text-muted-foreground">{m.moderation_scope_label()}</p>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{label || scopeLabel()}</p>
        {admitted ? <Badge variant="secondary">{m.moderation_admission_current()}</Badge> : null}
      </div>
      {id ? (
        <p dir="ltr" className="select-text break-all font-mono text-xs text-muted-foreground">
          {id}
        </p>
      ) : null}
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
