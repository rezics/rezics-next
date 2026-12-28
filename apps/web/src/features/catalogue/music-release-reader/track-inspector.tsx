import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type MouseEventHandler, type RefObject } from 'react';
import { m } from '../../../paraglide/messages.js';
import { MusicReleaseEvidence } from './facts';
import { useTrackEvidence, type TrackLocation } from './track-check';

export type TrackLink = { href: string; 'aria-haspopup': 'dialog'; onClick: MouseEventHandler<HTMLAnchorElement> };
export type Inspection = TrackLocation & { letter: string; href: string; opener: HTMLAnchorElement };

/** Keep the comparison mounted. The edition link remains a separate, deliberate departure. */
export function TrackInspector({
  choice,
  fallback,
  onClosed,
}: {
  choice: Inspection;
  fallback: RefObject<HTMLElement | null>;
  onClosed: () => void;
}) {
  const { entry, edition, letter, locale, opener } = choice;
  const o = { locale: locale as never };
  const [open, setOpen] = useState(true);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(visible) => {
        if (!visible) onClosed();
      }}
      finalFocus={() => (opener.isConnected ? opener : (fallback.current ?? false))}
      title={<bdi>{entry.title}</bdi>}
      description={
        <>
          <bdi>
            {letter} · {edition.name}
          </bdi>
          <bdi className="block">{entry.identity}</bdi>
        </>
      }
      closeLabel={m.subject_compare_return({}, o)}
      className="sm:max-w-xl"
    >
      {open && <Evidence choice={choice} />}
    </ResponsiveDialog>
  );
}

function Evidence({ choice }: { choice: Inspection }) {
  const { locale, href } = choice;
  const o = { locale: locale as never };
  const { read, page, row, changed } = useTrackEvidence(choice);
  if (changed) return null;
  if (read.isFetching || read.isPending) return <p role="status">{m.subject_relation_loading({}, o)}</p>;
  if (!page || !row?.statement)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="alert">{m.music_release_unavailable({}, o)}</p>
        <Button type="button" variant="outline" className="ui-control" onClick={() => void read.refetch()}>
          {m.catalogue_create_retry({}, o)}
        </Button>
      </div>
    );
  return (
    <div className="min-w-0 space-y-3 text-sm wrap-anywhere">
      <MusicReleaseEvidence page={page} row={row} locale={locale} />
      <div className="border-t border-border pt-2">
        <a
          href={href}
          className="ui-touch-target inline-flex items-center font-medium text-destination hover:underline"
        >
          {m.music_trackback_open({}, o)}
        </a>
        <p className="text-muted-foreground">{m.music_trackback_leave({}, o)}</p>
      </div>
    </div>
  );
}
