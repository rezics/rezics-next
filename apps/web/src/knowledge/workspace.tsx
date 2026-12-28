import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { ResourceIdentifier } from '../resource-identifier';

export const knowledgeControl = 'ui-control text-start leading-snug';
export const memoShortcut =
  'ui-control min-w-0 text-center leading-snug @max-4xl:flex-1 @max-4xl:flex-col @max-4xl:gap-1 @max-4xl:px-1 @max-4xl:text-xs @4xl:px-2';
export const knowledgeLink =
  'inline-flex max-w-full items-center rounded-sm text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
export const knowledgeActionLink = `${knowledgeLink} ${knowledgeControl}`;
export const knowledgeSummary =
  'ui-control cursor-pointer content-center rounded-sm py-2 text-sm font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Disclosure changes presentation only. Children keep their visit-owned state while collapsed. */
export function KnowledgeDetails({
  label,
  children,
  locked,
  onReveal,
}: {
  label: string;
  children: ReactNode;
  locked?: boolean;
  onReveal?: () => void;
}) {
  return (
    <details
      className="min-w-0 border-t border-border"
      onToggle={
        onReveal
          ? (event) => {
              if (event.currentTarget.open) onReveal();
            }
          : undefined
      }
    >
      <NativeDisclosureSummary
        className={knowledgeSummary}
        onClickCapture={(event) => {
          if (locked && event.currentTarget.closest('details')?.open) event.preventDefault();
        }}
      >
        {label}
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

export function KnowledgeValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

export function KnowledgeIdentity({
  label,
  value,
  locale,
  fallback = '—',
  peers,
}: {
  label: string;
  value: string | null | undefined;
  locale: string;
  fallback?: string;
  peers?: readonly string[] | undefined;
}) {
  return (
    <KnowledgeValue
      label={label}
      value={value ? <ResourceIdentifier label={label} value={value} locale={locale} peers={peers} /> : fallback}
    />
  );
}

export function KnowledgeSubjectIds({ label, ids, locale }: { label: string; ids: readonly string[]; locale: string }) {
  return (
    <KnowledgeValue
      label={label}
      value={
        <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {ids.map((id) => (
            <ResourceIdentifier key={id} label={label} value={id} locale={locale} peers={ids} />
          ))}
        </span>
      }
    />
  );
}
