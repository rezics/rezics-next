import { m } from '../../paraglide/messages.js';

export type ComparedValue = [label: string, current: string, draft: string];

/** Each row names the value the next confirmation would replace. URLs remain inert. */
export function CurrentValues({ rows }: { rows: ComparedValue[] }) {
  return (
    <dl className="grid min-w-0 gap-3 text-sm">
      {rows
        .filter(([, current, draft]) => current !== draft)
        .map(([label, current, draft]) => (
          <div className="grid min-w-0 gap-1 border-t pt-2 sm:grid-cols-2" key={label}>
            <dt className="font-medium sm:col-span-2">{label}</dt>
            <dd className="min-w-0">
              <span className="text-muted-foreground">{m.thread_edit_current_title()}</span>
              <bdi className="block whitespace-pre-wrap wrap-anywhere">{current || '—'}</bdi>
            </dd>
            <dd className="min-w-0">
              <span className="text-muted-foreground">{m.thread_inspect_draft_title()}</span>
              <bdi className="block whitespace-pre-wrap wrap-anywhere">{draft || '—'}</bdi>
            </dd>
          </div>
        ))}
    </dl>
  );
}
