import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import type { EditorExtensionRenderer, InlineQuery, RichTextEditorProps } from '@rezics/editor';
import { Link2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { LocalReferenceSource } from './reference-local';
import {
  componentReferenceId,
  referenceDefinition,
  referenceLimit,
  visitReferenceNodes,
  type KnowledgeReference,
  type ReferenceDraft,
} from './reference-model';
import { QuickReferencePicker } from './reference-quick-picker';
import type { ReferenceInspector } from './reference-read';

export type FollowInlineReference = (event: MouseEvent<HTMLButtonElement>, id: string) => void;

function PendingLink({ changing, children }: { changing: (open: boolean) => void; children: React.ReactNode }) {
  const notify = useRef(changing);
  notify.current = changing;
  useLayoutEffect(() => {
    notify.current(true);
    return () => notify.current(false);
  }, []);
  return children;
}

// Keep only insertions made in this editor's own undo history. Existing manifest errors must still be repaired explicitly.
type Entry = { reference: KnowledgeReference; component?: string; position: number };
function withInsertedLinks(body: DocumentSnapshot, refs: readonly KnowledgeReference[], edits: Map<string, Entry>) {
  if (!edits.size) return refs;
  const seen = new Map<string, string>();
  visitReferenceNodes(body.doc, (node) => {
    const id = componentReferenceId(node);
    if (id && edits.has(id)) seen.set(id, node.attrs!.id as string);
  });
  const result = [...refs];
  for (const [id, entry] of edits) {
    const component = seen.get(id);
    const at = result.findIndex((item) => item.id === id);
    if (at >= 0 && result[at] !== entry.reference) {
      edits.delete(id);
      continue;
    }
    if (component) {
      entry.component ??= component;
      if (at < 0 && component === entry.component) result.splice(entry.position, 0, entry.reference);
    } else if (at >= 0 && entry.component) {
      result.splice(at, 1);
    }
  }
  return result.length === refs.length && result.every((item, i) => item === refs[i]) ? refs : result;
}

export function useQuickReferences(
  draft: ReferenceDraft,
  locale: string,
  source: LocalReferenceSource | undefined,
  inspect: ReferenceInspector | undefined,
  changing: (open: boolean) => void,
) {
  const follow = useRef<FollowInlineReference | null>(null);
  const edits = useRef(new Map<string, Entry>());
  const options = { locale: locale as never };
  // A plain page can receive its first component without remounting the editor under the caret.
  const [plain] = useState(() => draft.body.profile === 'text' && !!source?.findTitles);
  const value = useMemo(
    () => (plain && draft.body.profile === 'text' ? { ...draft.body, profile: 'blocks' as const } : draft.body),
    [plain, draft.body],
  );
  const renderExtension = useMemo<EditorExtensionRenderer>(() => {
    const title = m.knowledge_outline_read({}, { locale: locale as never });
    return (occurrence) => {
      if (!occurrence.inline || occurrence.definition !== referenceDefinition || occurrence.version !== '1') return null;
      const id = componentReferenceId({ type: 'extensionInline', attrs: { ...occurrence } });
      const index = draft.references.findIndex((link) => link.id === id && link.target?.kind === 'document');
      if (!id || index < 0 || !source?.notebookId) return null;
      return (
        <button
          type="button"
          className="inline rounded-sm bg-muted px-1 text-start font-medium text-foreground underline decoration-dotted underline-offset-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={[title, occurrence.fallback, '[' + (index + 1) + ']'].filter(Boolean).join(' · ')}
          title={title}
          onClick={(event) => follow.current?.(event, id)}
        >
          <Link2 aria-hidden className="me-1 inline size-3.5" />
          {occurrence.fallback && <bdi>{occurrence.fallback} </bdi>}[{index + 1}]
        </button>
      );
    };
  }, [locale, draft.references, source?.notebookId]);

  function apply(query: InlineQuery, documentId: string, label: string) {
    if (
      !source?.current() ||
      !source.findTitles ||
      source.documentId === documentId ||
      draft.references.length >= referenceLimit ||
      !query.current()
    )
      return false;
    const id = crypto.randomUUID();
    const reference: KnowledgeReference = {
      id,
      role: 'about',
      sourceBlockId: query.blockId,
      target: { kind: 'document', documentId },
    };
    // Keep the live manifest plus room for the editor's 100 undo events. Retire only detached entries.
    if (edits.current.size >= referenceLimit + 128) {
      const live = new Set(draft.references.map((item) => item.id));
      for (const previous of edits.current.keys()) {
        if (live.has(previous)) continue;
        edits.current.delete(previous);
        break;
      }
    }
    edits.current.set(id, { reference, position: draft.references.length });
    if (
      query.insert({
        inline: true,
        definition: referenceDefinition,
        version: '1',
        payload: { referenceId: id },
        fallback: label,
      })
    )
      return true;
    edits.current.delete(id);
    return false;
  }

  const inlineQuery: RichTextEditorProps['inlineQuery'] =
    source?.findTitles && inspect && draft.references.length < referenceLimit
      ? {
          trigger: '[[',
          label: m.knowledge_outline_link({}, options),
          render: (query) => (
            <PendingLink changing={changing}>
              <QuickReferencePicker
                key={JSON.stringify([source.notebookId, source.documentId, query.text])}
                source={source}
                locale={locale}
                inspect={inspect}
                query={query}
                apply={(documentId, label) => apply(query, documentId, label)}
              />
            </PendingLink>
          ),
        }
      : undefined;

  return {
    follow,
    editor: { value, ...(inlineQuery && { inlineQuery }), ...(source && { renderExtension }) },
    snapshot(body: DocumentSnapshot) {
      const original = { ...body, profile: 'text' as const };
      const references = withInsertedLinks(body, draft.references, edits.current);
      return { body: plain && checkDocument(original) ? original : body, references };
    },
    // A manual retarget or repair owns its new manifest from here on.
    edited(next: ReferenceDraft) {
      for (const [id, entry] of edits.current) {
        if (!next.references.includes(entry.reference)) edits.current.delete(id);
      }
    },
  };
}
