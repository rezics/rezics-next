import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useMemo, useState } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sameExact, type StudioRevision } from './contract';

function paragraphs(document: DocumentSnapshot) {
  let number = 0;
  return (normalizeDocument(document).doc.content ?? []).flatMap((node) => {
    if (node.type !== 'paragraph') return [];
    number += 1;
    const id = node.attrs?.id;
    return typeof id === 'string' && id && id.length <= 256 ? [{ id, number, node }] : [];
  });
}

function paragraphPreview(document: DocumentSnapshot, block: DocumentNode): DocumentSnapshot {
  const notes = new Set(
    block.content?.filter((node) => node.type === 'footnoteReference').map((node) => node.attrs?.label),
  );
  const definitions = document.doc.content?.filter(
    (node) => node.type === 'footnoteDefinition' && notes.has(node.attrs?.label),
  );
  return { ...document, doc: { type: 'doc', content: [block, ...(definitions ?? [])] } };
}

/** One historical paragraph can replace the corresponding paragraph in the acknowledged saved draft. */
export function RevisionHunks({
  source,
  target,
  blocked,
  onApply,
}: {
  source: StudioRevision;
  target: StudioRevision;
  blocked: boolean;
  onApply: (blockId: string) => void;
}) {
  const options = { locale: getLocale() };
  const id = useId();
  const [selection, select] = useState('');
  const changes = useMemo(() => {
    if (source.exact.postId !== target.exact.postId || sameExact(source.exact, target.exact)) return [];
    const sourceParagraphs = new Map(paragraphs(source.body).map(({ id, node }) => [id, node]));
    return paragraphs(target.body).flatMap(({ id, number, node }) => {
      const replacement = sourceParagraphs.get(id);
      return replacement && JSON.stringify(node) !== JSON.stringify(replacement)
        ? [{ id, number, current: node, replacement }]
        : [];
    });
  }, [source, target]);
  const selected = changes.find((block) => block.id === selection);
  if (!changes.length) return null;

  return (
    <section className="studio-stack min-w-0 border-t border-border pt-4" aria-labelledby={id}>
      <label id={id} className="studio-stack">
        {m.studio_revision_block_choose({}, options)}
        <select value={selection} onChange={(event) => select(event.currentTarget.value)}>
          <option value="">{m.studio_revision_block_none({}, options)}</option>
          {changes.map(({ id, number }) => (
            <option key={id} value={id}>
              {m.studio_revision_block_number({ number: number.toLocaleString(options.locale) }, options)}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <>
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <h4>{m.studio_revision_current({}, options)}</h4>
              <DocumentBody document={paragraphPreview(target.body, selected.current)} className="mx-0! min-w-0" />
            </div>
            <div className="min-w-0">
              <h4>{m.studio_revision_selected({}, options)}</h4>
              <DocumentBody document={paragraphPreview(source.body, selected.replacement)} className="mx-0! min-w-0" />
            </div>
          </div>
          <div className="studio-action-row">
            <Button className="ui-control" type="button" disabled={blocked} onClick={() => onApply(selected.id)}>
              {m.studio_revision_block_apply({}, options)}
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
