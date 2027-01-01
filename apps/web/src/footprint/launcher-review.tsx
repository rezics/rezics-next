import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { launcherTitles } from './server';
import type { ImportProps } from './launcher-import';
import type { Review } from './launcher-file';
import { useRunDeparture } from './run-departure';
import { RunSelection, type Outcome, type RunCommand } from './run-selection';
import { FootprintSubjectPicker, type ProgressPickerSubject } from './subject-picker';
import { Pages } from './run-pages';

function Omissions({ skipped }: { skipped: Review['skipped'] }) {
  const [page, set] = useState(0);
  const reasons = {
    invalid: m.footprint_run_invalid,
    identity: m.footprint_run_identity,
    time: m.footprint_run_time,
    duplicate: m.footprint_run_duplicate,
    conflict: m.footprint_run_conflict,
  };
  if (!skipped.length) return null;
  return (
    <details className="space-y-2 text-sm">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
        {m.footprint_run_omitted({ count: skipped.length })}
      </NativeDisclosureSummary>
      <ul aria-live="polite">
        {skipped.slice(page * 10, page * 10 + 10).map((item) => (
          <li key={item.line}>
            {m.footprint_run_line({ line: item.line })} · {reasons[item.reason]()}
          </li>
        ))}
      </ul>
      <Pages page={page} total={Math.ceil(skipped.length / 10)} change={set} disabled={false} />
    </details>
  );
}

export function LauncherReview(
  props: ImportProps & { name: string; review: Review; close: () => void; onVerified: () => void },
) {
  const { viewer, csrfToken, disabled, review, name, close } = props;
  const [ids] = useState(() => Array.from(review.groups.keys()));
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<ProgressPickerSubject[]>([]);
  const [attempt, refresh] = useState(0);
  const [names, setNames] = useState<Map<string, string | null>>();
  const [target, open] = useState<{ id: string; title: string }>();
  const [device, setDevice] = useState<ProgressPickerSubject[]>([]);
  const [software, setSoftware] = useState<ProgressPickerSubject[]>([]);
  const [outcomes, setOutcomes] = useState(new Map<number, Outcome>());
  const [busy, setBusy] = useState(false);
  const total = useMemo(() => {
    let count = 0;
    for (const group of review.groups.values()) count += group.length;
    return count;
  }, [review]);
  const complete =
    total > 0 &&
    !review.skipped.length &&
    outcomes.size === total &&
    Array.from(outcomes.values()).every((value) => value.state === 'verified');
  useEffect(() => {
    if (complete) props.onVerified();
  }, [complete, props.onVerified]);
  const [drafts, setDrafts] = useState(new Map<string, number[]>());
  const requests = useRef(new Map<number, RunCommand>());
  const { closeFile, prompt } = useRunDeparture(
    props,
    name,
    !!(drafts.size || software.length || device.length || outcomes.size),
    busy,
    Array.from(outcomes.values()).some((outcome) => outcome.state === 'retry'),
    close,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = () => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  };
  useEffect(() => {
    focus();
  }, [page, target]);
  const visible = useMemo(() => {
    const match = filter[0]?.id;
    if (match) return review.groups.has(match) ? [match] : [];
    return ids.slice(page * 6, page * 6 + 6);
  }, [page, ids, filter, review]);
  useEffect(() => {
    if (target || !visible.length) return;
    const request = new AbortController();
    void launcherTitles({ data: { viewer, csrfToken, ids: visible }, signal: request.signal })
      .catch(() => null)
      .then((result) => {
        if (!request.signal.aborted) setNames(new Map(visible.map((id, i) => [id, result?.[i] ?? null] as const)));
      });
    return () => request.abort();
  }, [viewer, csrfToken, visible, attempt, target]);
  const locked = disabled || outcomes.size > 0;
  return (
    <section className="min-w-0 space-y-3 text-sm">
      {prompt}
      {complete && <p role="status">{m.footprint_volume_received()}</p>}
      <h2 tabIndex={-1} ref={heading} className="scroll-mt-24 text-lg font-semibold wrap-anywhere">
        {target?.title ?? name}
      </h2>
      {target ? (
        <RunSelection
          {...props}
          title={target.title}
          targetId={target.id}
          busy={busy}
          setBusy={setBusy}
          requests={requests}
          chosen={drafts.get(target.id) ?? []}
          choose={(update) =>
            setDrafts((old) => {
              const selected = update(old.get(target.id) ?? []);
              const next = new Map(old);
              if (selected.length) next.set(target.id, selected);
              else next.delete(target.id);
              return next;
            })
          }
          rows={review.groups.get(target.id)!}
          device={device[0]}
          software={software[0]}
          outcomes={outcomes}
          report={(batch) =>
            setOutcomes((previous) => {
              const updated = new Map(previous);
              for (const [line, result] of batch) updated.set(line, result);
              return updated;
            })
          }
          back={() => {
            setNames(undefined);
            open(undefined);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4">
            <span>{m.footprint_run_titles({ count: ids.length })}</span>
            <Omissions skipped={review.skipped} />
            <Button className="ui-control" type="button" variant="link" disabled={disabled} onClick={closeFile}>
              {m.footprint_run_close()}
            </Button>
          </div>
          {ids.length > 0 && (
            <>
              <details>
                <NativeDisclosureSummary className="ui-control cursor-pointer content-center">
                  {m.footprint_software()} · {m.footprint_device()}
                </NativeDisclosureSummary>
                <div className="grid gap-4 py-2 sm:grid-cols-2">
                  <FootprintSubjectPicker
                    label={m.footprint_software()}
                    value={software}
                    disabled={locked}
                    onValueChange={(items) => setSoftware(items.slice(-1))}
                  />
                  <FootprintSubjectPicker
                    label={m.footprint_device()}
                    value={device}
                    disabled={locked}
                    onValueChange={(items) => setDevice(items.slice(-1))}
                  />
                </div>
              </details>
              {ids.length > 6 && (
                <FootprintSubjectPicker
                  label={m.footprint_run_find()}
                  value={filter}
                  disabled={disabled}
                  onValueChange={(items) => {
                    setNames(undefined);
                    setFilter(items.slice(-1));
                  }}
                />
              )}
              {!visible.length ? (
                <p role="status">{m.footprint_run_absent()}</p>
              ) : !names ? (
                <p role="status">{m.candidate_loading()}</p>
              ) : (
                <>
                  <ul className="divide-y border-y">
                    {visible.map((id) => {
                      const title = names.get(id);
                      const rows = review.groups.get(id)!;
                      const verified = rows.filter((row) => outcomes.get(row.line)?.state === 'verified').length;
                      const attention = rows.filter((row) => outcomes.has(row.line)).length - verified;
                      return (
                        <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                          <div className="min-w-0 space-y-1">
                            <p className="font-medium wrap-anywhere">{title || m.footprint_unknown_subject()}</p>
                            <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                              <ResourceIdentifier value={id} peers={visible} />
                              <span>{m.footprint_run_count({ count: rows.length })}</span>
                              {drafts.has(id) && (
                                <span>
                                  {m.library_selection_review()} · {drafts.get(id)?.length}
                                </span>
                              )}
                              {verified > 0 && <span>{m.footprint_run_verified({ count: verified })}</span>}
                              {attention > 0 && (
                                <span className="font-medium text-foreground">
                                  {m.footprint_run_attention({ count: attention })}
                                </span>
                              )}
                            </div>
                          </div>
                          {title && (
                            <Button
                              type="button"
                              className="ui-control"
                              variant="outline"
                              disabled={disabled}
                              aria-label={m.footprint_run_choose() + ' · ' + title}
                              onClick={() => open({ id, title })}
                            >
                              {m.footprint_run_choose()}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {visible.some((id) => !names.get(id)) && (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={disabled}
                      onClick={() => {
                        setNames(undefined);
                        refresh(attempt + 1);
                      }}
                    >
                      {m.footprint_retry()}
                    </Button>
                  )}
                </>
              )}
              <Pages
                page={page}
                total={filter.length ? 1 : Math.ceil(ids.length / 6)}
                disabled={disabled}
                change={(next) => {
                  setNames(undefined);
                  setPage(next);
                }}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
