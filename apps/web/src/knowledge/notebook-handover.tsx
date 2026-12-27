import { fromPlainText, parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Copy, NotebookPen } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { privateDocumentHref, type KnowledgePrivateHead } from './private-knowledge';
import { knowledgeControl } from './workspace';

export function withInstructions(body: DocumentSnapshot, text: string) {
  if (!text.trim() || /[\u0000\uD800-\uDFFF]/u.test(text)) return null;
  const addition = fromPlainText(text, body.profile);
  const next = parseDocument({
    ...body,
    doc: { ...body.doc, content: [...(body.doc.content ?? []), ...(addition.doc.content ?? [])] },
  });
  return new TextEncoder().encode(serializeDocument(next)).length <= 2 * 1024 * 1024 ? next : null;
}

/** A co-editor can leave ordinary writing and send the private address to the owner. */
export function NotebookHandover({
  head,
  body,
  saved,
  disabled,
  locale,
  insert,
}: {
  head: KnowledgePrivateHead;
  body: DocumentSnapshot;
  saved: boolean;
  disabled: boolean;
  locale: string;
  insert: (next: DocumentSnapshot) => boolean;
}) {
  const options = { locale: locale as never };
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [link, setLink] = useState<string | true | null>(null);
  const manualLink = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!open || typeof link !== 'string') return;
    manualLink.current?.focus();
    manualLink.current?.scrollIntoView({ block: 'nearest' });
  }, [link, open]);

  const title = m.knowledge_handover_open({}, options);
  function append() {
    if (disabled || !text.trim()) return;
    let next;
    try {
      next = withInstructions(body, text.trim());
    } catch {
      next = null;
    }
    if (!next || !insert(next)) {
      setError(true);
      return;
    }
    setText('');
    setOpen(false);
  }

  async function copy() {
    const path = privateDocumentHref(locale, head.notebookId, head.documentId);
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setLink(true);
    } catch {
      setLink(url);
    }
  }

  return (
    <>
      <Button
        type="button"
        ref={opener}
        disabled={disabled}
        className={knowledgeControl}
        variant="outline"
        aria-haspopup="dialog"
        onClick={() => {
          setLink(null);
          setError(false);
          setOpen(true);
        }}
      >
        <NotebookPen aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={m.knowledge_handover_scope({}, options)}
        closeLabel={m.editor_workbench_close({}, options)}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-xl"
      >
        <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
          <div className="space-y-1 text-sm">
            <p className="text-base font-medium">
              {head.placement && (
                <>
                  <bdi>{head.placement.notebookTitle}</bdi> /{' '}
                </>
              )}
              <bdi>{head.title}</bdi>
              {head.placement && (
                <>
                  {' '}
                  ·{' '}
                  <ResourceIdentifier
                    value={head.placement.placementId}
                    label={m.knowledge_private_placement_id({}, options)}
                    locale={locale}
                  />
                </>
              )}
            </p>
            <p className="flex flex-wrap items-baseline gap-x-2">
              {m.knowledge_private_notebook_id({}, options)}
              <ResourceIdentifier value={head.notebookId} locale={locale} full />
            </p>
            <p className="flex flex-wrap items-baseline gap-x-2">
              {m.knowledge_private_document_id({}, options)}
              <ResourceIdentifier value={head.documentId} locale={locale} full />
            </p>
          </div>
          <Field>
            <FieldLabel htmlFor={id}>{m.knowledge_handover_instructions({}, options)}</FieldLabel>
            <Textarea
              id={id}
              className="min-h-24"
              maxLength={4000}
              value={text}
              onChange={(event) => {
                setText(event.currentTarget.value);
                setError(false);
              }}
            />
          </Field>
          {error && <p role="alert">{m.knowledge_memo_insert_large({}, options)}</p>}
          <Button type="button" className={knowledgeControl} disabled={!text.trim() || disabled} onClick={append}>
            {m.knowledge_memo_insert_confirm({}, options)}
          </Button>
          <div className="space-y-2 border-t border-border pt-3 text-sm">
            <p>{m.knowledge_handover_link({}, options)}</p>
            <Button
              type="button"
              className={knowledgeControl}
              variant="outline"
              disabled={!saved || disabled || !!text.trim()}
              onClick={() => void copy()}
            >
              <Copy aria-hidden />
              {m.book_share_copy({}, options)}
            </Button>
            {link === true && <p role="status">{m.realm_link_copied({}, options)}</p>}
            {typeof link === 'string' && (
              <Field>
                <FieldLabel htmlFor={id + '-link'}>{m.link_copy_manual({}, options)}</FieldLabel>
                <Input
                  ref={manualLink}
                  id={id + '-link'}
                  readOnly
                  value={link}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </Field>
            )}
          </div>
        </div>
      </ResponsiveDialog>
    </>
  );
}
