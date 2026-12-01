import { schemaForProfile, type DocumentSnapshot } from '@rezics/document';
import { ArrowUpDownIcon, GitCompareArrowsIcon, MinusIcon, PencilIcon, PlusIcon } from 'lucide-react';
import { useId, useMemo } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { StudioRevision } from './contract';

function compareBlocks(before: DocumentSnapshot, after: DocumentSnapshot) {
  // Both bodies are admitted snapshots, and the Blocks schema also accepts Text nodes.
  const schema = schemaForProfile('blocks');
  const previous = new Map((before.doc.content ?? []).map((block) => [block.attrs!.id as string, block]));
  const current = new Set<string>();
  const retained: string[] = [];
  let added = 0;
  let edited = 0;

  for (const block of after.doc.content ?? []) {
    const id = block.attrs!.id as string;
    current.add(id);
    const old = previous.get(id);
    if (!old) {
      added += 1;
      continue;
    }
    retained.push(id);
    if (old !== block && !schema.nodeFromJSON(old).eq(schema.nodeFromJSON(block))) edited += 1;
  }

  const previousRetained = [...previous.keys()].filter((id) => current.has(id));
  return {
    added,
    edited,
    removed: previous.size - previousRetained.length,
    reordered: previousRetained.some((id, index) => id !== retained[index]),
  };
}

export function RevisionSummary({ selected, current }: { selected: StudioRevision; current: StudioRevision }) {
  const headingId = useId();
  const locale = getLocale();
  const options = { locale };
  const diff = useMemo(
    () => (selected.exact.sha256 === current.exact.sha256 ? null : compareBlocks(selected.body, current.body)),
    [selected, current],
  );
  const rows = [
    {
      label: m.studio_comparison_title({}, options),
      icon: PencilIcon,
      show: selected.title.trim() !== current.title.trim(),
    },
    { label: m.studio_comparison_added({}, options), icon: PlusIcon, amount: diff?.added, show: Boolean(diff?.added) },
    {
      label: m.studio_comparison_edited({}, options),
      icon: PencilIcon,
      amount: diff?.edited,
      show: Boolean(diff?.edited),
    },
    {
      label: m.studio_comparison_removed({}, options),
      icon: MinusIcon,
      amount: diff?.removed,
      show: Boolean(diff?.removed),
    },
    { label: m.studio_comparison_reordered({}, options), icon: ArrowUpDownIcon, show: diff?.reordered },
  ].filter((row) => row.show);

  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-lg border border-border">
      <h4 id={headingId} className="flex min-w-0 items-start gap-2 px-3 py-2.5 text-sm font-medium">
        <GitCompareArrowsIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{m.studio_comparison_heading({}, options)}</span>
      </h4>
      {rows.length ? (
        <ul className="divide-y divide-border border-t border-border text-sm">
          {rows.map(({ label, icon: Icon, amount }) => (
            <li key={label} className="flex min-w-0 items-start gap-2 px-3 py-2">
              <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
              {amount === undefined ? null : (
                <span className="shrink-0 font-medium tabular-nums">{amount.toLocaleString(locale)}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-3 py-2 text-sm text-muted-foreground">
          {m.studio_comparison_same({}, options)}
        </p>
      )}
    </section>
  );
}
