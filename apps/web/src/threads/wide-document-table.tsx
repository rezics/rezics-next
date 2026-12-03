import { useId, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { WideDocumentDescriptor } from './wide-document-reading';
import type { WideDocumentInspection } from './wide-document-inspector';

export function WideDocumentTable({
  descriptor,
  children,
  caption,
  language,
  direction,
  locale,
  regionLabel,
  onInspect,
}: {
  descriptor: WideDocumentDescriptor;
  children: ReactNode;
  caption?: string | undefined;
  language?: string | undefined;
  direction?: 'ltr' | 'rtl' | 'auto' | undefined;
  locale: string;
  regionLabel?: string | undefined;
  onInspect: (inspection: WideDocumentInspection, trigger: HTMLButtonElement) => void;
}) {
  const options = { locale: locale as never };
  const labelId = useId();
  const hintId = `${labelId}-hint`;
  const scrollHint = m.wide_document_table_scroll({}, options);
  return (
    <section className="wide-document-table" data-slot="wide-document-table">
      <div className="wide-document-table-actions">
        <Button
          type="button"
          variant="outline"
          className="max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
          onClick={(event) =>
            onInspect({ kind: 'table', descriptor, children, caption, language, direction }, event.currentTarget)
          }
        >
          {m.wide_document_table_inspect({}, options)}
        </Button>
      </div>
      {regionLabel ? (
        <span lang={locale} hidden>
          <span id={labelId}>{regionLabel}</span>
          <span id={hintId}>{scrollHint}</span>
        </span>
      ) : null}
      <div
        className="document-table-scroll wide-document-table-scroll"
        role="region"
        aria-label={regionLabel ? undefined : scrollHint}
        aria-labelledby={regionLabel ? labelId : undefined}
        aria-describedby={regionLabel ? hintId : undefined}
        tabIndex={0}
        lang={language}
        dir={direction}
      >
        <table>
          {caption !== undefined ? <caption>{caption}</caption> : null}
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  );
}
