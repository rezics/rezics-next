import { useRef, useState } from 'react';
import { FilePenLine, FilePlus2, RotateCcw, ArrowLeftRight, X } from 'lucide-react';
import type { DocumentSnapshot } from '@rezics/document';
import type { EditorEditPosition } from '@rezics/editor';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { MemoDetail } from './memo';
import type { OrganizationDraft } from './memo-organization';
import { knowledgeControl } from './workspace';

export type PausedMemo = {
  head: MemoDetail | undefined;
  body: DocumentSnapshot;
  position: EditorEditPosition | undefined;
  organization: OrganizationDraft;
  copied: boolean | 'form' | 'round';
  recovered: boolean;
};

// This state dies with its admitted workspace. Never put a body in the route's return coordinates.
export function usePausedMemo(navigate: (proceed: () => void) => void) {
  const [paused, setPaused] = useState<PausedMemo>();
  const local = useRef(false);
  const { requestDiscard } = useAuthoringDeparture(
    () => !!paused && !local.current,
    false,
    String(!!paused),
    () => setPaused(undefined),
    undefined,
    undefined,
    {
      title: m.knowledge_note_leave_title(),
      unsaved: m.notes_pause_leave(),
      pending: m.knowledge_note_leave_pending(),
      discardTitle: m.notes_pause_discard_title(),
      discardUnsaved: m.notes_pause_discard_help(),
      discardAction: m.notes_pause_discard(),
    },
    ({ pathname, search }) => JSON.stringify([pathname, search]),
    () => {}, // A local selection replaces only the active editor.
  );
  function requestNavigation(proceed: () => void) {
    // Exclude only the paused draft from the synchronous local departure decision.
    local.current = true;
    try {
      navigate(proceed);
    } finally {
      local.current = false;
    }
  }
  return { paused, setPaused, requestNavigation, requestDiscard, local };
}

export function PausedDraft({
  edit,
  swap,
  disabled,
  resume,
  discard,
}: {
  edit: boolean;
  swap: boolean;
  disabled: boolean;
  resume: () => void;
  discard: () => void;
}) {
  const Icon = edit ? FilePenLine : FilePlus2;
  const Action = swap ? ArrowLeftRight : RotateCcw;
  return (
    <div className="space-y-1 border-b border-border pb-2">
      <div className="flex flex-wrap items-center gap-x-1">
        <span role="status" className="me-auto inline-flex items-center gap-2 text-sm font-medium">
          <Icon aria-hidden className="size-4" />
          {edit ? m.notes_pause_edit() : m.notes_pause_new()}
        </span>
        <Button variant="outline" className={knowledgeControl} disabled={disabled} onClick={resume}>
          <Action aria-hidden />
          {swap ? m.notes_pause_swap() : m.notes_pause_continue()}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.notes_pause_discard()}
          title={m.notes_pause_discard()}
          onClick={discard}
        >
          <X aria-hidden />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{m.notes_pause_limit()}</p>
    </div>
  );
}
