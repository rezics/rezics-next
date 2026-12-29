import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoTime } from '@rezics/document/snapshot';
import type { VideoResolution, VideoTarget } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { videoClient } from './client';
import { externalPassages, passageReference, selectedPassage, type Passage } from './passage';
import { watchDestinations } from './resolve';

type Fields = {
  subjectId: string;
  value: Passage | undefined;
  use: VideoTarget['use'];
  change: (value?: Passage) => void;
};

function Cuts({ subjectId, use, change }: Pick<Fields, 'subjectId' | 'use' | 'change'>) {
  const [page, setPage] = useState<{ cursor?: string }>({});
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
  const external = result.blocked ? [] : externalPassages(watchDestinations(result.watch));
  const timelines = external.map((cut) => cut.timelineId);
  const next = !result.blocked && result.nextCursor;
  return (
    <div className="grid min-w-0 gap-1">
      {sources.map((source) => (
        <Button
          type="button"
          key={source.publicationId}
          variant="outline"
          className="ui-control h-auto w-full justify-start whitespace-normal text-start"
          onClick={() => change(selectedPassage(source))}
        >
          <span className="min-w-0 flex-1 wrap-anywhere">{source.label}</span>
          <bdi className="tabular-nums">{videoTime(source.durationMs)}</bdi>
          <bdi className="font-mono text-xs">
            {shortenIdentifier(
              source.packageRevisionId,
              sources.map((entry) => entry.packageRevisionId),
            )}
          </bdi>
        </Button>
      ))}
      {external.map((cut) => (
        <Button
          type="button"
          key={'watch:' + cut.timelineId}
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
          <bdi className="font-mono text-xs">{shortenIdentifier(cut.timelineId, timelines)}</bdi>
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

export function PassageFields({ subjectId, use, value, change }: Fields) {
  const [choosing, choose] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const error = useId();
  const valid = !!passageReference(subjectId, value);
  const wholeOnly = value?.externalTiming === 'whole';
  function select(next?: Passage) {
    change(next);
    choose(false);
    toggle.current?.focus();
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-2">
        {value ? (
          <span className="wrap-anywhere font-medium">
            {value.label || m.document_video_cut()} ·{' '}
            <bdi className="font-mono">{shortenIdentifier(value.timelineId)}</bdi>
            {value.durationMs !== undefined && ' · ' + videoTime(value.durationMs)}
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
        {value && (
          <Button type="button" variant="ghost" size="sm" className="ui-control-sm" onClick={() => select()}>
            {m.document_video_follow()}
          </Button>
        )}
      </div>
      {choosing && <Cuts subjectId={subjectId} use={use} change={select} />}
      {wholeOnly && <p className="text-muted-foreground">{m.document_video_whole_cut_only()}</p>}
      {value && !wholeOnly && (
        <>
          <div className={value.start.length > 13 || value.end.length > 13 ? 'grid gap-2' : 'grid grid-cols-2 gap-2'}>
            {(['start', 'end'] as const).map((key) => (
              <label key={key} className="grid min-w-0 gap-1 font-medium">
                {key === 'start' ? m.document_video_start() : m.document_video_end()}
                <Input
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
          {value.packageRevisionId && (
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
        </>
      )}
    </div>
  );
}
