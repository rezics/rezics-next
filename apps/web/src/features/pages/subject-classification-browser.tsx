import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Subject } from '../../subject/read-contract';
import {
  readClassificationWindow,
  type ClassificationPosition,
  type ClassificationWindow,
  type ClassificationWindowReader,
} from './subject-classification-window';

type Page = ClassificationPosition & {
  history: (string | null)[];
  result?: ClassificationWindow | 'failed';
};
type Move = (action: () => void) => void;
export type ClassificationField = { property: string; label: string };
type Options = {
  subject: Subject;
  locale: string;
  viewer?: string | undefined;
  realm?: string | undefined;
  source: unknown;
  address?: string | undefined;
  initial?: ClassificationPosition | undefined;
  read?: ClassificationWindowReader | undefined;
};

/** One explicit request per movement. Only the current page and eight prior coordinates survive. */
export function useClassificationBrowser({
  subject,
  locale,
  viewer,
  realm,
  source,
  address,
  initial,
  read = readClassificationWindow,
}: Options) {
  const scope = useMemo(() => ({}), [subject, locale, viewer, realm, source, address, read]);
  const [visit, setVisit] = useState<{ scope: object; address?: string | undefined; page?: Page }>(() => ({
    scope,
    address,
    ...(initial && { page: { ...initial, history: [] } }),
  }));
  if (visit.scope !== scope)
    setVisit({
      scope,
      address,
      ...(address !== visit.address && initial && { page: { ...initial, history: [] } }),
    });
  const page = visit.scope === scope ? visit.page : undefined;
  useEffect(() => {
    if (!page || page.result) return;
    const work = new AbortController();
    function settle(result: ClassificationWindow | 'failed') {
      if (!work.signal.aborted)
        setVisit((current) => (current === visit ? { ...current, page: { ...page!, result } } : current));
    }
    void read(
      {
        id: subject.id,
        release: subject.release,
        revision: subject.revision,
        context: subject.context,
        locale,
        realm,
        viewer,
        property: page.property,
        cursor: page.cursor,
      },
      work.signal,
    ).then(settle, () => settle('failed'));
    return () => work.abort();
  }, [page, visit, subject, locale, realm, viewer, read]);

  function show(next?: Page) {
    setVisit((current) => (current === visit ? { scope, address, ...(next && { page: next }) } : current));
  }
  const result = page?.result && page.result !== 'failed' ? page.result : undefined;
  const first = (property: string, cursor: string | null = null) => show({ property, cursor, history: [] });
  const o = { locale: locale as never };
  const notice =
    page && !result ? (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="status" className="text-muted-foreground">
          {page.result === 'failed' ? m.subject_view_unavailable({}, o) : m.candidate_loading({}, o)}
        </p>
        {page.result === 'failed' && (
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            size="sm"
            onClick={() => show({ property: page.property, cursor: page.cursor, history: page.history })}
          >
            {m.subject_view_retry({}, o)}
          </Button>
        )}
      </div>
    ) : undefined;
  function navigation(move: Move, disabled = false, label = m.subject_work_tag_navigation({}, o)): ReactNode {
    if (!page || (!page.cursor && !result?.next)) return null;
    const { cursor, property, history } = page;
    return (
      <nav className="flex flex-wrap items-center gap-2" aria-label={label}>
        {cursor !== null && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={disabled}
            onClick={() =>
              move(() =>
                history.length
                  ? show({ property, cursor: history.at(-1)!, history: history.slice(0, -1) })
                  : first(property),
              )
            }
          >
            {history.length ? m.subject_connections_previous({}, o) : m.subject_view_restart({}, o)}
          </Button>
        )}
        {result?.next && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={disabled}
            onClick={() =>
              move(() =>
                show({
                  property,
                  cursor: result.next,
                  history: [...history, cursor].slice(-8),
                }),
              )
            }
          >
            {m.subject_connections_next({}, o)}
          </Button>
        )}
      </nav>
    );
  }
  function chooser(fields: ClassificationField[], move: Move) {
    if (!fields.length) return null;
    const browse = m.subject_work_tag_browse({}, o);
    const labels = new Map<string, number>();
    for (const field of fields) labels.set(field.label, (labels.get(field.label) ?? 0) + 1);
    const choices = fields.map(({ property, label }) => ({
      property,
      label: labels.get(label)! > 1 ? label + ' · ' + property : label,
    }));
    return (
      <Select
        value={page?.property ?? null}
        onValueChange={(property) => {
          if (property !== (page?.property ?? null)) move(() => (property ? first(property) : show()));
        }}
      >
        <SelectTrigger className="ui-control-sm max-w-full min-w-0 text-sm" aria-label={browse}>
          <SelectValue>{choices.find((field) => field.property === page?.property)?.label ?? browse}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {page && <SelectItem value={null}>{m.subject_work_tag_summary({}, o)}</SelectItem>}
          {choices.map(({ property, label }) => (
            <SelectItem key={property} value={property}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return { page, result, notice, first, close: () => show(), chooser, navigation };
}
