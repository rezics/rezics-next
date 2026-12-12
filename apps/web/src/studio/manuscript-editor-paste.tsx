import { identifiableNodeNames, normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useRef, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { admitWriting, portableWritingLimits } from '../threads/portable-writing';
import { writingActionClass } from '../threads/portable-writing-preview';
import { hostedImportLimits } from './hosted-import-archive';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';

const prose = new Set([
  'doc', 'paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem',
  'codeBlock', 'horizontalRule', 'hardBreak', 'ruby', 'text', 'table', 'tableRow', 'tableCell', 'tableHeader',
]);

/** Block identities and reference targets belong to the source, even for a copy from this document. */
function freshBlock(node: DocumentNode): DocumentNode {
  if (!prose.has(node.type) || node.marks?.some((mark) => mark.type === 'link')) throw new TypeError('reference');
  return {
    ...node,
    ...(identifiableNodeNames.has(node.type) ? { attrs: { ...node.attrs, id: crypto.randomUUID() } } : {}),
    ...(node.content ? { content: node.content.map(freshBlock) } : {}),
  };
}

function readBody(source: string): DocumentSnapshot | null {
  if (source.length > portableWritingLimits.fileBytes) return null;
  try {
    const { body, nodes, repairs, text } = admitWriting(source, 'json');
    if (nodes > hostedImportLimits.documentNodes || Object.values(repairs).some(Boolean) || !text.trim()) return null;
    const copy = normalizeDocument({ ...body, doc: freshBlock(body.doc) });
    return new TextEncoder().encode(JSON.stringify(copy)).byteLength <= portableWritingLimits.snapshotBytes ? copy : null;
  } catch {
    return null;
  }
}

export function ManuscriptPaste({
  visit,
  state,
  locale,
}: {
  visit: ManuscriptEditorVisit;
  state: ReturnType<ManuscriptEditorVisit['snapshot']>;
  locale: Locale;
}) {
  const options = { locale };
  const [origin, setOrigin] = useState<typeof state>();
  const [preview, setPreview] = useState<DocumentSnapshot | null>();
  const input = useRef<HTMLTextAreaElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const current = () => visit.snapshot() === state && visit.canCopyVersion();
  const open = origin === state;
  const label = m.arc_author_paste_open({}, options);

  useEffect(() => {
    if (preview) review.current?.focus();
  }, [preview]);

  if (!state.saved) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOrigin(next && current() ? state : undefined);
        setPreview(undefined);
      }}
    >
      <DialogTrigger render={<Button type="button" className={writingActionClass} variant="outline" />}>
        {label}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-auto wrap-anywhere sm:max-w-2xl"
        data-private-writing
      >
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{m.arc_author_paste_help({ title: state.saved.title }, options)}</DialogDescription>
        </DialogHeader>
        {open && (preview ? (
          <div
            role="region"
            aria-label={m.thread_portable_preview({}, options)}
            tabIndex={-1}
            ref={review}
            className="max-h-[50dvh] min-w-0 overflow-auto rounded-lg bg-muted/40 p-3"
          >
            <DocumentBody document={preview} locale={locale} />
          </div>
        ) : (
          <Textarea
            ref={input}
            autoComplete="off"
            spellCheck={false}
            aria-label={m.thread_portable_format_json({}, options)}
            aria-invalid={preview === null}
            className="max-h-60 min-h-32 min-w-0 font-mono"
            onChange={() => setPreview(undefined)}
          />
        ))}
        {preview === null ? <p role="alert">{m.arc_author_paste_invalid({}, options)}</p> : null}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" className={writingActionClass} />}>
            {m.action_cancel({}, options)}
          </DialogClose>
          {preview ? (
            <Button
              type="button"
              className={writingActionClass}
              onClick={() => {
                if (open && current()) visit.edit({ body: preview }, 'ready');
              }}
            >
              {m.arc_author_paste_use({}, options)}
            </Button>
          ) : (
            <Button
              type="button"
              className={writingActionClass}
              onClick={() => {
                if (open && current() && input.current) setPreview(readBody(input.current.value));
              }}
            >
              {m.studio_workspace_preview({}, options)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
