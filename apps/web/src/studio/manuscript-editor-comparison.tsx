import { documentTextOutsideSpoilers, schemaForProfile } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { boundedHistoryText } from '../threads/revision-history-summary';
import { writingDeskCopy } from './writing-desk-copy';
import type { ManuscriptInput, ManuscriptView } from './manuscript-contract';

export function changeRange(before: string, after: string) {
  let offset = 0;
  const limit = Math.min(before.length, after.length);
  while (offset < limit && before[offset] === after[offset]) offset++;
  if (/^[\uDC00-\uDFFF]/.test(before.slice(offset, offset + 1))) offset--;
  let suffix = 0;
  while (suffix < limit - offset && before.at(-suffix - 1) === after.at(-suffix - 1)) suffix++;
  if (suffix && /^[\uDC00-\uDFFF]/.test(before.slice(-suffix))) suffix--;

  return { offset, suffix };
}

function firstTextChange(source: ManuscriptInput, head: ManuscriptView) {
  const before = documentTextOutsideSpoilers(source.body).join('\n');
  const after = documentTextOutsideSpoilers(head.body).join('\n');
  if (before === after) return null;

  // Keep the actual edit in view even when it falls near the end of a long chapter.
  const { offset, suffix } = changeRange(before, after);
  const start = Math.max(0, offset - 48);
  const context = before.slice(start, offset).replace(/^[\uDC00-\uDFFF]/, '');
  const tail = suffix ? boundedHistoryText(before.slice(-suffix), 48) : '';
  function passage(text: string) {
    const change = text.slice(offset, text.length - suffix);
    const highlight = boundedHistoryText(change, 160);
    return { highlight, tail: highlight === change ? tail : '' };
  }
  return { context: (start ? '…' : '') + context, before: passage(before), after: passage(after) };
}

/** Match stable top-level identities as in Studio's revision summary. Insertions alone do not move retained blocks. */
function changes(source: ManuscriptInput, head: ManuscriptView) {
  const schema = schemaForProfile('blocks');
  const previous = new Map((source.body.doc.content ?? []).map((node, index) => [node.attrs!.id, { node, index }]));
  let last = -1;
  let added = 0;
  let edited = 0;
  let reordered = false;
  for (const node of head.body.doc.content ?? []) {
    const id = node.attrs!.id;
    const old = previous.get(id);
    if (!old) {
      added++;
      continue;
    }
    previous.delete(id);
    if (old.index < last) reordered = true;
    last = old.index;
    if (node !== old.node && !schema.nodeFromJSON(node).eq(schema.nodeFromJSON(old.node))) edited++;
  }
  return { added, edited, removed: previous.size, reordered, excerpt: firstTextChange(source, head) };
}

export function ManuscriptComparison({
  source,
  head,
  locale,
  current,
}: {
  source: ManuscriptInput | ManuscriptView;
  head: ManuscriptView;
  locale: Locale;
  current: () => boolean;
}) {
  const working = !('revisionId' in source);
  const [open, setOpen] = useState(working);
  const options = { locale };
  const active = current();
  const diff = useMemo(
    () => (active && open && (!('sha256' in source) || source.sha256 !== head.sha256) ? changes(source, head) : null),
    [active, open, source, head],
  );
  if (!active) return null;
  const previous = new Set(source.subjectIds);
  const added = head.subjectIds.filter((id) => !previous.has(id)).length;
  const removed = previous.size + added - head.subjectIds.length;
  const reordered = !added && !removed && source.subjectIds.some((id, index) => id !== head.subjectIds[index]);
  const excerpt = diff?.excerpt;
  const titleChanged = source.title !== head.title;
  const rows = [
    { label: m.studio_comparison_added({}, options), count: diff?.added },
    { label: m.studio_comparison_edited({}, options), count: diff?.edited },
    { label: m.studio_comparison_removed({}, options), count: diff?.removed },
  ];
  const versions = [
    {
      view: source,
      label: working ? m.studio_workspace_unsaved({}, options) : m.studio_revision_selected({}, options),
      passage: excerpt?.before,
    },
    {
      view: head,
      label: working ? m.studio_revision_current({}, options) : m.knowledge_private_native_version({}, options),
      passage: excerpt?.after,
    },
  ];
  return (
    <NativeDisclosure
      open={open}
      label={working ? writingDeskCopy[locale].compare : m.studio_comparison_heading({}, options)}
      onToggle={(event) => setOpen(event.currentTarget.open && current())}
    >
      {open ? (
        <div className="studio-stack">
          <ul className="grid gap-1">
            {titleChanged ? <li>{m.studio_comparison_title({}, options)}</li> : null}
            {rows.map(({ label, count }) =>
              count ? (
                <li key={label}>
                  {label} · {count.toLocaleString(locale)}
                </li>
              ) : null,
            )}
            {diff?.reordered ? <li>{m.studio_comparison_reordered({}, options)}</li> : null}
            {!titleChanged && !rows.some((row) => row.count) && !diff?.reordered ? (
              <li>{m.studio_comparison_same({}, options)}</li>
            ) : null}
            {added || removed ? (
              <li>
                {m.arc_author_compare_subjects(
                  { added: added.toLocaleString(locale), removed: removed.toLocaleString(locale) },
                  options,
                )}
              </li>
            ) : reordered ? (
              <li>{m.arc_author_compare_subject_order({}, options)}</li>
            ) : null}
          </ul>
          <div className="studio-comparison">
            {versions.map(({ view, label, passage }) => (
              <div key={label} className="grid min-w-0 content-start gap-2">
                <h4 className="font-medium">{label}</h4>
                <p className="whitespace-pre-wrap">{view.title}</p>
                {source.licence !== head.licence ? (
                  <p>
                    {m.own_drafts_licence({}, options)} · {view.licence}
                  </p>
                ) : null}
                {excerpt && passage ? (
                  <div>
                    <p className="studio-help">{m.arc_author_compare_excerpt({}, options)}</p>
                    <p className="whitespace-pre-wrap">
                      {excerpt.context}
                      {passage.highlight ? <mark>{passage.highlight}</mark> : null}
                      {passage.tail}
                    </p>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </NativeDisclosure>
  );
}
