import { lazy, Suspense, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { moderationControl } from './presentation';
import type { PrivateReaderOrigin } from './private-reader-origin';

export type ManuscriptAppealsProps = {
  reportId: string;
  documentId: string;
  readerOrigin: PrivateReaderOrigin | null | undefined;
  onUnresolvedChange?: (locked: boolean) => void;
  onDetailChange?: (selected: boolean) => void;
};

const Panel = lazy(() => import('./manuscript-appeal-panel'));

/** Mounted only by the admitted report. Opening the panel is a separate read. */
export function ManuscriptAppeals(props: ManuscriptAppealsProps) {
  const [open, setOpen] = useState(false);
  if (!props.readerOrigin) return null;
  if (!open)
    return (
      <Button type="button" variant="outline" className={moderationControl} onClick={() => setOpen(true)}>
        {m.moderation_appeals_tab()}
      </Button>
    );
  return (
    <Suspense fallback={<p role="status">{m.moderation_appeals_read_loading()}</p>}>
      <Panel {...props} key={props.reportId + '/' + props.documentId} onClose={() => setOpen(false)} />
    </Suspense>
  );
}
