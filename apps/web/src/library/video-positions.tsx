import { videoPositionTitleLimit } from '@rezics/operations/account-sync';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Bookmark, RotateCcw } from 'lucide-react';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { videoTime } from '../video/links';
import { useSession } from './application';
import { videoPositionCopy } from './continue/video-position-copy';
import { usePositionOwner, useVideoPositions, type PositionOwner } from './continue/video-position-state';
import { savedVideoHref } from './continue/video-position-link';

export type VideoPositionTarget = {
  subjectId: string;
  timelineId: string;
  realmId?: string | undefined;
  ticksPerSecond: number;
  durationTicks: number;
};

type Props = {
  target: VideoPositionTarget;
  title: string;
  position: () => number | null;
  seek: (seconds: number) => void;
};

const saveButton = { variant: 'outline', size: 'sm', className: 'ui-control-sm' } as const;

/** Only the explicitly opened standalone player mounts this control for a verified, seekable cut. */
export function VideoPositionControls(props: Props) {
  const { subjectId, timelineId, realmId, ticksPerSecond, durationTicks } = props.target;
  const session = useSession();
  const locale = getLocale();
  const owner = usePositionOwner(JSON.stringify([subjectId, timelineId, realmId, ticksPerSecond, durationTicks]));
  if (ticksPerSecond !== 1000 || !Number.isSafeInteger(durationTicks) || durationTicks <= 0) return null;
  if (session.state === 'signed-out') {
    return (
      <a className={buttonVariants(saveButton)} href={websiteSignInHref(savedVideoHref(props.target, locale))}>
        <Bookmark aria-hidden />
        {videoPositionCopy[locale].save}
      </a>
    );
  }
  if (!owner || session.state !== 'signed-in' || session.subject !== owner.viewer) return null;
  return <PositionControls key={owner.key} owner={owner} {...props} />;
}

function PositionControls({ owner, target, title, position, seek }: Props & { owner: PositionOwner }) {
  const t = videoPositionCopy[getLocale()];
  const state = useVideoPositions(owner, target);
  const saved = state.items?.[0];
  const mismatch = saved && saved.row.durationMs !== target.durationTicks;
  const save = () => {
    if (!owner.scope.current() || !state.items || state.busy || mismatch) return;
    const seconds = position();
    if (seconds === null || !Number.isFinite(seconds) || seconds < 0 || seconds >= target.durationTicks / 1000)
      return state.report('invalid');
    const label = Array.from(title.trim().replace(/\s+/gu, ' ')).slice(0, videoPositionTitleLimit).join('').trim();
    void state.change(saved, {
      subjectId: target.subjectId,
      timelineId: target.timelineId,
      ...(target.realmId && { realmId: target.realmId }),
      title: label || m.subject_value_unlabelled(),
      positionMs: Math.min(target.durationTicks - 1, Math.round(seconds * 1000)),
      durationMs: target.durationTicks,
      savedAt: Date.now(),
    });
  };

  return (
    <div className="grid min-w-0 gap-1 text-sm" role="group" aria-label={t.videos}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {saved && !mismatch && (
          <Button
            type="button"
            size="sm"
            className="ui-control-sm tabular-nums"
            onClick={() => {
              if (!owner.scope.current()) return;
              try {
                seek(saved.row.positionMs / 1000);
                state.report(undefined);
              } catch {
                state.report('seek');
              }
            }}
          >
            <RotateCcw aria-hidden />
            {t.resume} {videoTime(saved.row.positionMs)}
          </Button>
        )}
        {mismatch ? (
          <p className="max-w-prose text-muted-foreground">{t.mismatch}</p>
        ) : (
          <Button type="button" {...saveButton} disabled={state.busy || !state.items} onClick={save}>
            <Bookmark aria-hidden />
            {t.save}
          </Button>
        )}
        {saved && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm"
            disabled={state.busy}
            onClick={(event) => state.clear(event.currentTarget, saved)}
          >
            {t.clear}
          </Button>
        )}
        {state.sync}
      </div>
      {state.feedback}
    </div>
  );
}
