import { videoPositionTitleLimit } from '@rezics/operations/account-sync';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Bookmark, RotateCcw } from 'lucide-react';
import { useRef, useState } from 'react';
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

const iconButton = { variant: 'ghost', size: 'icon-lg', className: 'ui-control rounded-full bg-muted' } as const;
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
      <a
        className={buttonVariants(iconButton)}
        title={videoPositionCopy[locale].save}
        aria-label={videoPositionCopy[locale].save}
        href={websiteSignInHref(savedVideoHref(props.target, locale))}
      >
        <Bookmark aria-hidden />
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
  const trigger = useRef<HTMLButtonElement>(null);
  const [snapshot, setSnapshot] = useState<{ seconds: number | null }>();
  const label = saved ? t.videos : t.save;
  const mismatch = saved && saved.row.durationMs !== target.durationTicks;
  const save = () => {
    if (!owner.scope.current() || !state.items || state.busy || mismatch) return;
    const seconds = snapshot?.seconds;
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0 || seconds >= target.durationTicks / 1000)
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

  const actions = (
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
                setSnapshot(undefined);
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
          <Button
            type="button"
            {...saveButton}
            disabled={state.busy || !state.items || snapshot?.seconds == null}
            onClick={save}
          >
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
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        {...iconButton}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!snapshot}
        onClick={() => {
          if (state.items) state.report(undefined);
          setSnapshot({ seconds: position() });
        }}
      >
        <Bookmark aria-hidden fill={saved ? 'currentColor' : 'none'} />
      </Button>
      <ResponsiveDialog
        open={!!snapshot}
        onOpenChange={(next) => {
          if (!next) setSnapshot(undefined);
        }}
        title={label}
        closeLabel={m.video_player_close()}
        finalFocus={() => trigger.current ?? false}
        description={
          <>
            <bdi>{title}</bdi>
            {snapshot?.seconds != null && (
              <span dir="ltr" className="tabular-nums">
                {' · '}
                {videoTime(Math.round(snapshot.seconds * 1000))}
              </span>
            )}
          </>
        }
      >
        {actions}
      </ResponsiveDialog>
    </>
  );
}
