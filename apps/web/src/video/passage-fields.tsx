import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { videoTime } from '@rezics/document/snapshot';
import type { VideoResolution, VideoTarget } from '@rezics/definitions/video';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { videoClient } from './client';
import { passageReference, selectedPassage, type Passage } from './passage';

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
      {!sources.length && !next && <p role="status">{m.document_video_no_cuts()}</p>}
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
  const error = useId();
  const valid = !!passageReference(subjectId, value);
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
          aria-expanded={choosing}
          onClick={() => choose(!choosing)}
        >
          {choosing ? m.action_cancel() : m.document_video_choose()}
        </Button>
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              choose(false);
              change();
            }}
          >
            {m.document_video_follow()}
          </Button>
        )}
      </div>
      {choosing && (
        <Cuts
          subjectId={subjectId}
          use={use}
          change={(next) => {
            change(next);
            choose(false);
          }}
        />
      )}
      {value && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {(['start', 'end'] as const).map((key) => (
              <label key={key} className="grid min-w-0 gap-1 font-medium">
                {key === 'start' ? m.document_video_start() : m.document_video_end()}
                <Input
                  dir="ltr"
                  autoComplete="off"
                  maxLength={12}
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
