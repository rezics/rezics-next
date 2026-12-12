import { useId, useRef, type ReactNode } from 'react';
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

export function TableInspectionView({
  inspection,
  locale,
  isCurrent,
}: {
  isCurrent: () => boolean;
  inspection: Extract<WideDocumentInspection, { kind: 'table' }>;
  locale: string;
}) {
  const options = { locale: locale as never };
  const region = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);

  function selectCells() {
    if (!isCurrent()) return;
    const cells = body.current;
    // A spoiler can mount concealed again inside the dialog. Never select its hidden descendants.
    if (!cells || cells.querySelector('[aria-hidden="true"]')) return;
    const selection = cells.ownerDocument.getSelection();
    if (!selection) return;
    region.current?.focus({ preventScroll: true });
    // Keep native table copying, including spans and line breaks, without the caption or controls.
    selection.selectAllChildren(cells);
  }

  return (
    <div className="group/inspection flex min-h-0 min-w-0 flex-col gap-2">
      <div className="shrink-0 group-has-[tbody_[aria-hidden=true]]/inspection:hidden">
        <Button
          type="button"
          variant="outline"
          className="max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
          onClick={selectCells}
        >
          {m.editor_table_select_table({}, options)}
        </Button>
      </div>
      <div
        ref={region}
        aria-keyshortcuts="Control+A Meta+A"
        className="wide-document-inspector-table-scroll"
        role="region"
        aria-label={m.wide_document_table_scroll({}, options)}
        tabIndex={0}
        lang={inspection.language}
        dir={inspection.direction}
        onKeyDown={(event) => {
          if (
            event.defaultPrevented ||
            event.target !== event.currentTarget ||
            !(event.ctrlKey || event.metaKey) ||
            event.altKey ||
            event.shiftKey ||
            event.key.toLowerCase() !== 'a'
          ) {
            return;
          }
          event.preventDefault();
          selectCells();
        }}
      >
        <table>
          {inspection.caption !== undefined ? <caption>{inspection.caption}</caption> : null}
          <tbody ref={body}>{inspection.children}</tbody>
        </table>
      </div>
    </div>
  );
}
