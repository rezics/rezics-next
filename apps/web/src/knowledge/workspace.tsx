import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';

export const knowledgeControl =
  'h-auto min-h-11 min-w-11 max-w-full whitespace-normal break-words text-start leading-snug [overflow-wrap:anywhere]';
export const knowledgeLink =
  'inline-flex max-w-full items-center rounded-sm text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
export const knowledgeActionLink = `${knowledgeLink} ${knowledgeControl}`;
export const knowledgeSummary =
  'min-h-11 cursor-pointer content-center rounded-sm py-2 text-sm font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Disclosure changes presentation only. Children keep their visit-owned state while collapsed. */
export function KnowledgeDetails({
  label,
  children,
  locked,
}: {
  label: string;
  children: ReactNode;
  locked?: boolean;
}) {
  return (
    <details className="min-w-0 border-t border-border">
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

export function KnowledgeValue({ label, value, exact = false }: { label: string; value: string; exact?: boolean }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`min-w-0 whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] ${exact ? 'font-mono' : ''}`}
      >
        {value}
      </dd>
    </div>
  );
}
