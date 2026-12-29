import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoTime, type VideoReference } from '@rezics/document/snapshot';
import type { VideoResolution, VideoTarget } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { browserSessionOwner } from '../reader/lifetime/index';
import { videoClient } from './client';
import { externalPassages, passageReference, selectedPassage, type Passage } from './passage';
import { watchDestinations } from './resolve';
import { passageTiming, timingTarget } from './passage-timing';

type Fields = {
  subjectId: string;
  value: Passage | undefined;
  use: VideoTarget['use'];
  change: (value?: Passage) => void;
};

function Cuts({ subjectId, use, change, value }: Fields) {
  const [page, setPage] = useState<{ cursor?: string }>({});
  const [requireSource, fix] = useState<boolean | undefined>(value?.sourceId ? true : undefined);
  const [result, setResult] = useState<VideoResolution | 'error'>();
  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    void videoClient
      .resolve({ reference: { subjectId }, use, context: PAGE_GLOBAL_CONTEXT, ...page }, { signal: controller.signal })
      .then(
        (read) => {
          if (!controller.signal.aborted) setResult(read);
        },
        () => {
          if (!controller.signal.aborted) setResult('error');
        },
      );
    return () => controller.abort();
  }, [page, subjectId, use]);
  if (!result) return <p role="status">{m.candidate_loading()}</p>;
  if (result === 'error')
    return (
      <div role="alert">
        {m.document_video_read_failed()}{' '}
        <Button type="button" variant="outline" className="ui-control" onClick={() => setPage({ ...page })}>
          {m.asset_model_retry()}
        </Button>
      </div>
    );
  const sources = result.blocked ? [] : result.sources.filter((source) => source.subjectId === subjectId);
  const watch = result.blocked ? [] : watchDestinations(result.watch);
  const fixed = requireSource ?? (!sources.length && !!watch.length && !watch.some((choice) => choice.timelineId));
  const external = externalPassages(watch, fixed);
  const identifiers = external.map((cut) => (cut.sourceId ?? cut.timelineId)!);
  const hostedIds = sources.map((source) => (fixed ? source.publicationId : source.packageRevisionId));
  const next = !result.blocked && result.nextCursor;
  return (
    <div className="grid min-w-0 gap-1">
      {(!!watch.length || !!sources.length || fixed) && !result.blocked && (
        <label className="ui-touch-target flex items-center gap-2">
          <NativeCheckbox checked={fixed} onChange={(event) => fix(event.currentTarget.checked)} />
          {m.document_video_require_source()}
        </label>
      )}
      {sources.map((source) => (
        <Button
          type="button"
          key={source.publicationId}
          variant="outline"
          className="ui-control h-auto w-full justify-start whitespace-normal text-start"
          onClick={() => change(selectedPassage(source, fixed))}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">{source.label}</span>
          <bdi className="tabular-nums">{videoTime(source.durationMs)}</bdi>
          <bdi className="font-mono text-xs">
            {shortenIdentifier(fixed ? source.publicationId : source.packageRevisionId, hostedIds)}
          </bdi>
        </Button>
      ))}
      {external.map((cut, index) => (
        <Button
          type="button"
          key={'watch:' + identifiers[index]}
          variant="outline"
          className="ui-control h-auto w-full justify-start whitespace-normal text-start"
          onClick={() => change(cut)}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">
            <bdi>{cut.label}</bdi>
            {cut.externalTiming === 'whole' && (
              <span className="block text-xs text-muted-foreground">{m.document_video_whole_cut_only()}</span>
            )}
          </span>
          <bdi className="font-mono text-xs">{shortenIdentifier(identifiers[index]!, identifiers)}</bdi>
        </Button>
      ))}
      {!sources.length && !external.length && !next && <p role="status">{m.document_video_no_cuts()}</p>}
      <div className="flex flex-wrap items-center gap-1">
        {page.cursor && (
          <Button type="button" variant="ghost" className="ui-control" onClick={() => setPage({})}>
            {m.document_video_first()}
          </Button>
        )}
        {next && (
          <Button type="button" variant="outline" className="ui-control" onClick={() => setPage({ cursor: next })}>
            {m.document_video_more()}
          </Button>
        )}
      </div>
    </div>
  );
}

function CheckTiming({
  reference,
  value,
  use,
  change,
}: {
  reference: VideoReference;
  value: Passage;
  use: Fields['use'];
  change: (value: Passage) => void;
}) {
  const [status, show] = useState<'pending' | 'failed' | 'unavailable' | 'whole' | { cursor: string }>();
  const request = useRef<AbortController | null>(null);
  const current = useRef(change);
  useLayoutEffect(() => {
    current.current = change;
  });
  useLayoutEffect(() => () => request.current?.abort(), []);
  async function check() {
    request.current?.abort();
    const owner = browserSessionOwner.getSnapshot();
    const controller = new AbortController();
    request.current = controller;
    const page = typeof status === 'object' ? status : {};
    show('pending');
    try {
      const delivery = await videoClient.resolve(
        { reference, use, context: PAGE_GLOBAL_CONTEXT, ...page },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (owner !== browserSessionOwner.getSnapshot()) return show('failed');
      const result = passageTiming(reference, value, delivery);
      if (typeof result === 'string' || 'cursor' in result) show(result);
      else current.current(result);
    } catch {
      if (!controller.signal.aborted) show('failed');
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== 'whole' && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm h-auto max-w-full whitespace-normal"
          aria-busy={status === 'pending'}
          disabled={status === 'pending'}
          onClick={() => void check()}
        >
          {status === 'pending'
            ? m.candidate_loading()
            : typeof status === 'object'
              ? m.document_video_more()
              : m.document_video_check_time()}
        </Button>
      )}
      <span role="status" className="text-muted-foreground empty:hidden">
        {status === 'whole'
          ? m.document_video_whole_cut_only()
          : status === 'unavailable'
            ? m.video_player_cut_missing()
            : status === 'failed'
              ? m.document_video_read_failed()
              : typeof status === 'object'
                ? m.video_player_no_match()
                : null}
      </span>
    </div>
  );
}

export function PassageFields({ subjectId, use, value, change }: Fields) {
  const [choosing, choose] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const error = useId();
  const valid = !!passageReference(subjectId, value);
  const wholeOnly = !!value && (!value.timelineId || value.externalTiming === 'whole');
  const target = value && timingTarget(subjectId, value);
  const start = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (editing.current && document.activeElement === document.body) start.current?.focus();
    editing.current = false;
  }, [value]);
  function select(next?: Passage) {
    change(next);
    choose(false);
    toggle.current?.focus();
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        {value ? (
          <span className="grid min-w-0 gap-1 wrap-anywhere font-medium">
            {value.sourceId && (
              <span>
                {m.video_player_fixed()} · <bdi className="font-mono">{shortenIdentifier(value.sourceId)}</bdi>
              </span>
            )}
            {(value.timelineId || value.label) && (
              <span>
                <bdi>{value.label || m.document_video_cut()}</bdi>
                {value.timelineId && (
                  <>
                    {' '}
                    · <bdi className="font-mono">{shortenIdentifier(value.timelineId)}</bdi>
                  </>
                )}
                {value.durationMs !== undefined && ' · ' + videoTime(value.durationMs)}
              </span>
            )}
          </span>
        ) : (
          <span>{m.document_video_follow()}</span>
        )}
        <Button
          type="button"
          variant="link"
          size="sm"
          className="ui-control-sm"
          ref={toggle}
          aria-expanded={choosing}
          onClick={() => choose(!choosing)}
        >
          {choosing ? m.action_cancel() : m.document_video_choose()}
        </Button>
        {value?.sourceId && value.timelineId && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              const { sourceId: _source, label: _label, externalTiming: _timing, ...cut } = value;
              select(cut);
            }}
          >
            {m.document_video_any_source()}
          </Button>
        )}
        {value && (
          <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => select()}>
            {m.document_video_follow()}
          </Button>
        )}
      </div>
      {choosing && <Cuts subjectId={subjectId} use={use} value={value} change={select} />}
      {wholeOnly && <p className="text-muted-foreground">{m.document_video_whole_cut_only()}</p>}
      {value && target && (
        <>
          {value.start && (
            <div className="flex flex-wrap items-center gap-2">
              <bdi dir="ltr" className="tabular-nums">
                {value.start}
                {value.end && '–' + value.end}
              </bdi>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="ui-control-sm"
                onClick={() => select({ ...value, start: '', end: '' })}
              >
                {m.document_video_remove_time()}
              </Button>
            </div>
          )}
          {!choosing && (
            <CheckTiming
              key={JSON.stringify([target, use, value.start, value.end])}
              reference={target}
              value={value}
              use={use}
              change={(next) => {
                editing.current = true;
                change(next);
              }}
            />
          )}
        </>
      )}
      {value && !wholeOnly && !target && (
        <>
          <div className={value.start.length > 13 || value.end.length > 13 ? 'grid gap-2' : 'grid grid-cols-2 gap-2'}>
            {(['start', 'end'] as const).map((key) => (
              <label key={key} className="grid min-w-0 gap-1 font-medium">
                {key === 'start' ? m.document_video_start() : m.document_video_end()}
                <Input
                  ref={key === 'start' ? start : undefined}
                  dir="ltr"
                  autoComplete="off"
                  maxLength={20}
                  placeholder={key === 'start' ? '00:42' : '00:49.000'}
                  aria-invalid={!valid}
                  aria-describedby={valid ? undefined : error}
                  value={value[key]}
                  onChange={(event) => change({ ...value, [key]: event.currentTarget.value })}
                />
              </label>
            ))}
          </div>
          {!valid && (
            <p id={error} role="alert" className="text-destructive">
              {m.document_video_time_error()}
            </p>
          )}
          {value.externalTiming === 'approximate' && (value.start || value.end) && (
            <p className="text-muted-foreground">{m.document_video_provider_time()}</p>
          )}
        </>
      )}
      {value?.packageRevisionId && (
        <label className="ui-touch-target flex items-center gap-2">
          <NativeCheckbox
            checked={value.exact}
            onChange={(event) => change({ ...value, exact: event.currentTarget.checked })}
          />
          <span>
            {m.document_video_package()} ·{' '}
            <bdi className="font-mono text-xs">{shortenIdentifier(value.packageRevisionId)}</bdi>
          </span>
        </label>
      )}
    </div>
  );
}
