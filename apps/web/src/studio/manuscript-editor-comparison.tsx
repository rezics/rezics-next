import { bylineCopy } from './manuscript-byline-copy';
import { ResourceIdentifier } from '../resource-identifier';
import { documentTextOutsideSpoilers, schemaForProfile } from '@rezics/document';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useMemo, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ComparedText, comparePassages } from './manuscript-text-diff';
import { returnCopy } from './manuscript-return-copy';
import { writingDeskCopy } from './writing-desk-copy';
import type { ManuscriptInput, ManuscriptView } from './manuscript-contract';

function firstTextChange(source: ManuscriptInput, head: ManuscriptView, locale: Locale) {
  const before = documentTextOutsideSpoilers(source.body).join('\n');
  const after = documentTextOutsideSpoilers(head.body).join('\n');
  if (before === after) return null;

  return comparePassages(before, after, locale, true);
}

/** Match stable top-level identities as in Studio's revision summary. Insertions alone do not move retained blocks. */
function changes(source: ManuscriptInput, head: ManuscriptView, locale: Locale) {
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
  return { added, edited, removed: previous.size, reordered, excerpt: firstTextChange(source, head, locale) };
}

export function ManuscriptComparison({
  source,
  head,
  locale,
  current,
  initiallyOpen,
}: {
  source: ManuscriptInput | ManuscriptView;
  head: ManuscriptView;
  locale: Locale;
  current: () => boolean;
  initiallyOpen?: boolean;
}) {
  const working = !('revisionId' in source);
  const [open, setOpen] = useState(initiallyOpen ?? working);
  const options = { locale };
  const active = current();
  const diff = useMemo(
    () =>
      active && open && (!('sha256' in source) || source.sha256 !== head.sha256) ? changes(source, head, locale) : null,
    [active, open, source, head, locale],
  );
  if (!active) return null;
  const previous = new Set(source.subjectIds);
  const added = head.subjectIds.filter((id) => !previous.has(id)).length;
  const removed = previous.size + added - head.subjectIds.length;
  const reordered = !added && !removed && source.subjectIds.some((id, index) => id !== head.subjectIds[index]);
  const excerpt = diff?.excerpt;
  const bylineChanged =
    source.byline?.subjectId !== head.byline?.subjectId || source.byline?.label !== head.byline?.label;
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
            {!titleChanged && !bylineChanged && !rows.some((row) => row.count) && !diff?.reordered ? (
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
          {excerpt?.limited && <p className="studio-help">{returnCopy[locale].unmarked}</p>}
          <div className="studio-comparison">
            {versions.map(({ view, label, passage }) => (
              <div key={label} className="grid min-w-0 content-start gap-2">
                <h4 className="font-medium">{label}</h4>
                <p className="whitespace-pre-wrap">{view.title}</p>
                {bylineChanged && (
                  <p className="studio-action-row">
                    {bylineCopy[locale].byline} ·{' '}
                    <bdi>{view.byline?.label ?? head.accountLabel ?? bylineCopy[locale].account}</bdi>
                    {view.byline && (
                      <ResourceIdentifier label={view.byline.label} value={view.byline.subjectId} locale={locale} />
                    )}
                  </p>
                )}
                {source.licence !== head.licence ? (
                  <p>
                    {m.own_drafts_licence({}, options)} · {view.licence}
                  </p>
                ) : null}
                {excerpt && passage ? (
                  <div>
                    <p className="studio-help">{m.arc_author_compare_excerpt({}, options)}</p>
                    <ComparedText runs={passage} />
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
