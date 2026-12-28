import { EntityPicker, entityPickerDistinction, entityPickerDistinctions } from '@rezics/ui/entity-picker';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useId, useRef, useState } from 'react';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { readOriginalSubjectWindow, type SubjectPreviewRecord } from '../subject/preview-lookup';
import { mapPicker } from '../search/picker-suggestions';
import { contentSubjectSearch } from './content-subject-search';
import { changeOpeningLinks, type OpeningReferences } from './opening-references';
import { discussionSubjectLimit, isPublicationScopeId } from './publication-scope';

type Props = {
  source: OpeningReferences;
  selected: readonly string[];
  disabled: boolean;
  current: () => boolean;
  onChange: (ids: string[]) => void;
};

const windowSize = 8;

export function OpeningLinks(props: Props) {
  const [open, setOpen] = useState(false);
  const distinctions = useRef(new Map<string, string>());
  return (
    <details className="min-w-0" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <NativeDisclosureSummary className="scroll-mt-32 cursor-pointer py-2 text-sm font-medium">
        {m.thread_opening_links_title()}{' '}
        <span aria-live="polite" className="text-muted-foreground">
          {props.selected.length}/{discussionSubjectLimit}
        </span>
      </NativeDisclosureSummary>
      {open ? <LinksWindow {...props} distinctions={distinctions.current} /> : null}
    </details>
  );
}

function LinksWindow({
  source,
  selected,
  disabled,
  current,
  onChange,
  distinctions,
}: Props & { distinctions: Map<string, string> }) {
  const inputId = useId();
  const [page, setPage] = useState(0);
  const [duplicate, setDuplicate] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; items: Map<string, SubjectPreviewRecord> | null }>();
  const currentRef = useRef(current);
  currentRef.current = current;

  // Keep original positions stable through removals, even for an unreadable link on a later page.
  const originals = new Set(source.subjectIds);
  const slots = [...source.subjectIds, ...selected.filter((id) => !originals.has(id))];
  const last = Math.max(0, Math.ceil(slots.length / windowSize) - 1);
  const start = Math.min(page, last) * windowSize;
  const ids = slots.slice(start, start + windowSize);
  const windowKey = ids.join(',');
  const key = source.authorId + '/' + attempt + '/' + windowKey;
  useEffect(() => {
    setResult(undefined);
    if (!windowKey || !currentRef.current()) return;
    const controller = new AbortController();
    const finish = (items: Map<string, SubjectPreviewRecord> | null) => {
      if (!controller.signal.aborted && currentRef.current()) setResult({ key, items });
    };
    void readOriginalSubjectWindow(windowKey.split(','), source.authorId, controller.signal).then(finish, () =>
      finish(null),
    );
    return () => controller.abort();
  }, [key, source.authorId, windowKey]);
  const records = result?.key === key ? result.items : undefined;
  const peers = identityPeers(
    [...(records?.values() ?? [])],
    (row) => row.id,
    (row) => [row.title, row.typeLabel],
  );
  const full = selected.length >= discussionSubjectLimit;

  function change(id: string, action: 'remove' | 'add') {
    if (disabled || !current()) return;
    const next = changeOpeningLinks(source, selected, id, action);
    setDuplicate(action === 'add' && selected.includes(id));
    if (!next) return;
    if (action === 'add') {
      const position = originals.has(id) ? source.subjectIds.indexOf(id) : slots.length;
      setPage(Math.floor(position / windowSize));
    } else if (!originals.has(id)) {
      distinctions.delete(id);
      document.getElementById(inputId)?.focus();
    }
    onChange(next);
  }

  return (
    <div className="min-w-0 space-y-2 py-3 text-sm">
      <Label htmlFor={inputId}>{m.thread_opening_links_add()}</Label>
      <EntityPicker
        multiple
        value={[]}
        inputId={inputId}
        label={m.thread_opening_links_add()}
        src={coverSrc}
        disabled={disabled || full}
        search={mapPicker(contentSubjectSearch(undefined, current), async (items, signal) => {
          const suggestions = items.filter((item) => isPublicationScopeId(item.id));
          if (!current() || !suggestions.length) return [];
          const disclosed = await readOriginalSubjectWindow(
            suggestions.map((item) => item.id),
            source.authorId,
            signal,
          );
          if (!current()) return [];
          const choices = suggestions.flatMap((item) => {
            const record = disclosed.get(item.id);
            return record
              ? [{ ...item, title: record.title, typeLabel: record.typeLabel || item.typeLabel, cover: record.cover }]
              : [];
          });
          const namesakes = entityPickerDistinctions(choices);
          return choices.map((choice) => {
            const distinction = namesakes.get(choice.id);
            return distinction ? { ...choice, distinction } : choice;
          });
        })}
        onValueChange={([item]) => {
          if (!item || disabled || !current()) return;
          const preview = entityPickerDistinction(item)?.preview;
          if (preview && !selected.includes(item.id)) distinctions.set(item.id, preview.text);
          change(item.id, 'add');
        }}
      />
      <p role="status" className="text-muted-foreground empty:hidden">
        {full
          ? m.thread_discussion_subject_limit({ limit: discussionSubjectLimit })
          : duplicate
            ? m.thread_opening_links_duplicate()
            : null}
      </p>
      {ids.length > 0 && (
        <ol
          start={start + 1}
          className="divide-y"
          aria-label={m.thread_opening_links_title()}
          aria-busy={records === undefined}
        >
          {ids.map((id, index) => {
            const number = start + index + 1;
            const item = records?.get(id);
            const removed = !selected.includes(id);
            const group = peers.get(id);
            const reference = item && (group ? shortenIdentifier(id, group) : distinctions.get(id));
            const label =
              item?.title ??
              (records === undefined ? m.thread_opening_links_loading() : m.thread_opening_links_unavailable());
            const row = inputId + '-' + number;
            return (
              <li key={id} className="flex min-w-0 items-center gap-2 py-1.5">
                <span id={row} className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0 text-muted-foreground tabular-nums">{number}.</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <bdi className={removed ? 'text-muted-foreground line-through' : 'font-medium'}>{label}</bdi>
                    {item && (item.typeLabel || reference) ? (
                      <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        {item.typeLabel} {reference ? <bdi>{reference}</bdi> : null}
                      </span>
                    ) : null}
                  </span>
                </span>
                {id === source.primarySubjectId ? (
                  <span className="max-w-[45%] text-end text-xs text-muted-foreground">
                    {m.thread_opening_links_primary()}
                  </span>
                ) : (
                  <Button
                    type="button"
                    className="ui-control max-w-[45%] whitespace-normal"
                    variant="ghost"
                    size="sm"
                    id={row + '-action'}
                    aria-labelledby={row + '-action ' + row}
                    disabled={disabled || (removed && full) || records === undefined}
                    onClick={() => change(id, removed ? 'add' : 'remove')}
                  >
                    {removed ? m.thread_post_undo() : m.thread_opening_links_remove()}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {records === null ? (
        <Button className="ui-control" type="button" variant="link" onClick={() => setAttempt(attempt + 1)}>
          {m.thread_write_retry()}
        </Button>
      ) : null}
      {last > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={start === 0}
            onClick={() => setPage(start / windowSize - 1)}
          >
            {m.subject_connections_previous()}
          </Button>
          <span role="status" className="tabular-nums">
            {start + 1}–{start + ids.length} / {slots.length}
          </span>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={start / windowSize === last}
            onClick={() => setPage(start / windowSize + 1)}
          >
            {m.subject_connections_next()}
          </Button>
        </div>
      )}
    </div>
  );
}
