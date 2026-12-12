import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { DocumentNode } from '@rezics/document';
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockFooter,
  CodeBlockHeader,
  CodeBlockTitle,
} from '@rezics/ui/shadcn/code-block';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { DocumentBody } from '../document-body';
import {
  currentClipboard,
  selectedCodeForCopy,
  writeCodeToClipboard,
  type WideDocumentCopyState,
} from './wide-document-copy';
import { WideDocumentCode, WideDocumentCopyFeedback } from './wide-document-code';
import { TableInspectionView, WideDocumentTable } from './wide-document-table';
import { MAX_WIDE_CODE_BYTES, registerWideDocumentBlocks, type WideDocumentDescriptor } from './wide-document-reading';

type TextDirection = 'ltr' | 'rtl' | 'auto';

export type WideDocumentInspection = Readonly<
  | {
      kind: 'code';
      descriptor: WideDocumentDescriptor;
      children: ReactNode;
      language?: string | undefined;
      documentLanguage?: string | undefined;
      direction?: TextDirection | undefined;
      wrap: boolean;
    }
  | {
      kind: 'table';
      descriptor: WideDocumentDescriptor;
      children: ReactNode;
      caption?: string | undefined;
      language?: string | undefined;
      direction?: TextDirection | undefined;
    }
>;

type Props = ComponentProps<typeof DocumentBody> & {
  visitKey: string;
  focusBoundaryRef: { readonly current: HTMLElement | null };
  disclosedSpoilers?: ReadonlySet<number>;
  isReadingCurrent?: () => boolean;
  tableContextLabel?: string | undefined;
};

type PendingCopy = { text: string; operation: number };
const noDisclosures: ReadonlySet<number> = new Set();

// Keep the document's controls mounted during copying and inspection. They own focus and line wrapping.
const InlineDocument = memo(DocumentBody);
const InlineCopy = createContext<WideDocumentCopyState | undefined>(undefined);

function InlineCode(props: Omit<ComponentProps<typeof WideDocumentCode>, 'copyState'>) {
  const feedback = useContext(InlineCopy);
  return (
    <WideDocumentCode {...props} copyState={feedback?.blockOrder === props.descriptor.order ? feedback : undefined} />
  );
}

/** One current-visit registry and one active inspector for the published document. */
export function WideDocumentReading(props: Props) {
  const visit = useRef({ document: props.document, visitKey: props.visitKey, generation: 0 });
  if (visit.current.document !== props.document || visit.current.visitKey !== props.visitKey) {
    visit.current = {
      document: props.document,
      visitKey: props.visitKey,
      generation: visit.current.generation + 1,
    };
  }
  return <WideDocumentReadingVisit key={visit.current.generation} {...props} />;
}

function WideDocumentReadingVisit({
  document,
  visitKey,
  focusBoundaryRef,
  disclosedSpoilers = noDisclosures,
  isReadingCurrent,
  tableContextLabel,
  renderCodeBlock: callerCodeBlock,
  renderTable: callerTable,
  ...documentProps
}: Props) {
  const readingLocale = documentProps.locale ?? getLocale();
  const descriptors = useMemo(
    () => registerWideDocumentBlocks(document, disclosedSpoilers),
    [document, visitKey, disclosedSpoilers],
  );
  const descriptorsByOccurrence = useMemo(() => {
    const code = new Map<number, WideDocumentDescriptor>();
    const table = new Map<number, { descriptor: WideDocumentDescriptor; position: number }>();
    for (const descriptor of descriptors) {
      if (descriptor.kind === 'code') code.set(descriptor.occurrence, descriptor);
      else table.set(descriptor.occurrence, { descriptor, position: table.size + 1 });
    }
    return { code, table };
  }, [descriptors]);
  const [active, setActive] = useState<WideDocumentInspection | null>(null);
  const activeRef = useRef<WideDocumentInspection | null>(null);
  activeRef.current = active;
  const [copyState, setCopyState] = useState<WideDocumentCopyState | undefined>();
  const returnFocus = useRef<HTMLElement | null>(null);
  const pendingCopy = useRef<PendingCopy | null>(null);
  const lifetime = useRef({ visit: 0, operation: 0 });
  const wasOpen = useRef(false);
  const isCurrent = useCallback(() => isReadingCurrent?.() ?? true, [isReadingCurrent]);

  // Manual recovery belongs only to the surface where the reader requested the copy.
  const clearCopy = useCallback(() => {
    lifetime.current.operation += 1;
    if (pendingCopy.current) pendingCopy.current.text = '';
    pendingCopy.current = null;
    setCopyState(undefined);
  }, []);

  const inspect = useCallback(
    (inspection: WideDocumentInspection, trigger: HTMLButtonElement) => {
      if (!isCurrent()) return;
      clearCopy();
      returnFocus.current = trigger;
      activeRef.current = inspection;
      setActive(inspection);
    },
    [clearCopy, isCurrent],
  );

  const close = useCallback(() => {
    if (!activeRef.current) return;
    clearCopy();
    activeRef.current = null;
    setActive(null);
  }, [clearCopy]);

  useLayoutEffect(() => {
    if (!active) return;
    const current =
      active.kind === 'code'
        ? descriptorsByOccurrence.code.get(active.descriptor.occurrence)
        : descriptorsByOccurrence.table.get(active.descriptor.occurrence)?.descriptor;
    if (!current || current.node !== active.descriptor.node) close();
  }, [active, close, descriptorsByOccurrence]);

  const copy = useCallback(
    async (descriptor: WideDocumentDescriptor, trigger: HTMLButtonElement) => {
      if (!isCurrent()) return;
      if (descriptor.kind !== 'code' || (descriptor.codeBytes ?? MAX_WIDE_CODE_BYTES + 1) > MAX_WIDE_CODE_BYTES) return;

      if (descriptorsByOccurrence.code.get(descriptor.occurrence)?.node !== descriptor.node) return;
      const rendered = trigger.closest('[data-slot="code-block"]')?.querySelector('[data-slot="code-block-code"]');
      if (!rendered?.isConnected || rendered.querySelector('[aria-hidden="true"], [hidden]')) return;

      let text: string;
      try {
        text = selectedCodeForCopy(descriptor);
      } catch {
        return;
      }

      // HTML parsing can normalize line endings. Always write the original authored bytes.
      if (rendered.textContent !== text && rendered.textContent !== text.replace(/\r\n?/g, '\n')) return;

      if (pendingCopy.current) pendingCopy.current.text = '';
      const operation = ++lifetime.current.operation;
      const visit = lifetime.current.visit;
      const pending = { text, operation };
      text = '';
      pendingCopy.current = pending;
      setCopyState({ blockOrder: descriptor.order, status: 'pending' });
      const result = await writeCodeToClipboard(pending.text, currentClipboard());
      if (
        !isCurrent() ||
        lifetime.current.visit !== visit ||
        lifetime.current.operation !== operation ||
        pendingCopy.current !== pending
      ) {
        pending.text = '';
        return;
      }

      pendingCopy.current = null;
      if (result === 'copied') {
        pending.text = '';
        setCopyState({ blockOrder: descriptor.order, status: 'copied' });
        return;
      }
      setCopyState({ blockOrder: descriptor.order, status: result, text: pending.text });
      pending.text = '';
    },
    [isCurrent, descriptorsByOccurrence],
  );

  useLayoutEffect(() => {
    if (wasOpen.current && !active) {
      if (isCurrent()) {
        const target = returnFocus.current?.isConnected ? returnFocus.current : focusBoundaryRef.current;
        target?.focus({ preventScroll: true });
      }
      returnFocus.current = null;
    }
    wasOpen.current = active !== null;
  }, [active, focusBoundaryRef, isCurrent]);

  useLayoutEffect(
    () => () => {
      lifetime.current.visit += 1;
      lifetime.current.operation += 1;
      if (pendingCopy.current) pendingCopy.current.text = '';
      pendingCopy.current = null;
      returnFocus.current = null;
      activeRef.current = null;
    },
    [focusBoundaryRef],
  );

  const renderCodeBlock = useCallback(
    (node: DocumentNode, children: ReactNode, defaultContent: ReactNode, occurrence: number) => {
      const descriptor = descriptorsByOccurrence.code.get(occurrence);
      if (!descriptor) {
        return callerCodeBlock ? callerCodeBlock(node, children, defaultContent, occurrence) : defaultContent;
      }
      return (
        <InlineCode
          key={descriptor.order}
          descriptor={descriptor}
          children={children}
          language={stringAttribute(node.attrs?.language)}
          documentLanguage={stringAttribute(node.attrs?.lang)}
          direction={textDirection(node.attrs?.dir)}
          locale={readingLocale}
          isCurrent={isCurrent}
          onCopy={copy}
          onInspect={inspect}
        />
      );
    },
    [callerCodeBlock, copy, descriptorsByOccurrence, inspect, isCurrent, readingLocale],
  );

  const renderTable = useCallback(
    (node: DocumentNode, children: ReactNode, defaultContent: ReactNode, occurrence: number) => {
      const table = descriptorsByOccurrence.table.get(occurrence);
      if (!table) {
        return callerTable ? callerTable(node, children, defaultContent, occurrence) : defaultContent;
      }
      const { descriptor, position } = table;
      const regionLabel = tableContextLabel
        ? `${tableContextLabel} · ${m.wide_document_table_title({}, { locale: readingLocale as never })} ${position.toLocaleString(readingLocale)}`
        : undefined;
      return (
        <WideDocumentTable
          key={descriptor.order}
          descriptor={descriptor}
          children={children}
          caption={typeof descriptor.node.attrs?.caption === 'string' ? descriptor.node.attrs.caption : undefined}
          language={stringAttribute(node.attrs?.lang)}
          direction={textDirection(node.attrs?.dir)}
          locale={readingLocale}
          regionLabel={regionLabel}
          onInspect={inspect}
        />
      );
    },
    [callerTable, descriptorsByOccurrence, inspect, readingLocale, tableContextLabel],
  );

  return (
    <>
      <InlineCopy.Provider value={active ? undefined : copyState}>
        <InlineDocument
          {...documentProps}
          document={document}
          visitKey={visitKey}
          renderCodeBlock={renderCodeBlock}
          renderTable={renderTable}
        />
      </InlineCopy.Provider>
      <WideDocumentInspector
        active={active}
        isCurrent={isCurrent}
        locale={readingLocale}
        copyState={copyState?.blockOrder === active?.descriptor.order ? copyState : undefined}
        onCopy={copy}
        onClose={close}
      />
    </>
  );
}

function stringAttribute(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function textDirection(value: unknown): TextDirection | undefined {
  return value === 'ltr' || value === 'rtl' || value === 'auto' ? value : undefined;
}

function WideDocumentInspector({
  active,
  isCurrent,
  locale,
  copyState,
  onCopy,
  onClose,
}: {
  active: WideDocumentInspection | null;
  isCurrent: () => boolean;
  locale: string;
  copyState?: WideDocumentCopyState | undefined;
  onCopy: (descriptor: WideDocumentDescriptor, trigger: HTMLButtonElement) => void;
  onClose: () => void;
}) {
  const options = { locale: locale as never };
  const title =
    active?.kind === 'table' ? m.wide_document_table_title({}, options) : m.wide_document_code_title({}, options);
  return (
    <Dialog open={active !== null} onOpenChange={(open) => !open && onClose()}>
      {active ? (
        // The reading visit restores the exact trigger only while its source is current.
        <DialogContent
          finalFocus={false}
          showCloseButton={false}
          className="wide-document-inspector-content grid h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100dvw-1rem-env(safe-area-inset-left)-env(safe-area-inset-right))] max-h-none max-w-none grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-xl p-3 motion-reduce:animate-none motion-reduce:duration-0 motion-reduce:transition-none sm:h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:w-[calc(100dvw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right))] sm:p-5"
        >
          <DialogHeader className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <div className="min-w-0 space-y-1">
              <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
            </div>
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  aria-label={m.wide_document_inspector_close({}, options)}
                />
              }
            >
              {m.wide_document_inspector_close({}, options)}
            </DialogClose>
          </DialogHeader>
          {active.kind === 'code' ? (
            <CodeInspectionView
              key={active.descriptor.order}
              inspection={active}
              isCurrent={isCurrent}
              copyState={copyState}
              locale={locale}
              onCopy={onCopy}
            />
          ) : (
            <TableInspectionView inspection={active} locale={locale} isCurrent={isCurrent} />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

function CodeInspectionView({
  inspection,
  isCurrent,
  copyState,
  locale,
  onCopy,
}: {
  inspection: Extract<WideDocumentInspection, { kind: 'code' }>;
  isCurrent: () => boolean;
  copyState?: WideDocumentCopyState | undefined;
  locale: string;
  onCopy: (descriptor: WideDocumentDescriptor, trigger: HTMLButtonElement) => void;
}) {
  const [wrap, setWrap] = useState(inspection.wrap);
  const options = { locale: locale as never };
  const copyAvailable = (inspection.descriptor.codeBytes ?? MAX_WIDE_CODE_BYTES + 1) <= MAX_WIDE_CODE_BYTES;
  return (
    <CodeBlock className="wide-document-inspector-code overflow-y-auto" data-wide-document-inspector-code="true">
      <CodeBlockHeader className="flex-col items-start gap-2 pb-1">
        <CodeBlockTitle className="max-w-full truncate">
          {m.wide_document_code_title({}, options)}
          {inspection.language ? (
            <span className="ms-2 rounded bg-background/70 px-2 py-1 text-xs">{inspection.language}</span>
          ) : null}
        </CodeBlockTitle>
        <CodeBlockActions className="!static !m-0 !w-full !shrink !flex-wrap !opacity-100">
          <Button
            type="button"
            variant="outline"
            className="max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
            aria-pressed={wrap}
            onClick={() => setWrap((current) => !current)}
          >
            {m.wide_document_code_wrap({}, options)}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
            disabled={!copyAvailable}
            onClick={(event) => onCopy(inspection.descriptor, event.currentTarget)}
          >
            {m.wide_document_code_copy({}, options)}
          </Button>
        </CodeBlockActions>
      </CodeBlockHeader>
      {copyState ? (
        <CodeBlockFooter className="wide-document-code-feedback">
          <WideDocumentCopyFeedback state={copyState} locale={locale} isCurrent={isCurrent} />
        </CodeBlockFooter>
      ) : null}
      {!copyAvailable ? (
        <CodeBlockFooter className="wide-document-code-feedback">
          <p role="status">{m.wide_document_code_too_large({}, options)}</p>
        </CodeBlockFooter>
      ) : null}
      <CodeBlockContent
        className="min-h-16"
        wrap={wrap}
        dir={inspection.direction ?? 'ltr'}
        lang={inspection.documentLanguage}
      >
        {inspection.children}
      </CodeBlockContent>
    </CodeBlock>
  );
}
