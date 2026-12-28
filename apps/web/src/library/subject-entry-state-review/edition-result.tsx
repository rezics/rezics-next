import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useState, type ReactNode } from 'react';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { ReadingFeedbackAction } from '../reading-signals/action';
import { audienceLabel } from '../record-audience';
import type { SubjectSlotEntry } from '../subject-slot-contract';

// Focus a replacement action only when the control that initiated this step has disappeared.
function focusReplacement(node: HTMLElement | null) {
  if (node && document.activeElement === document.body) node.focus({ preventScroll: true });
}

export function EditionReadRetry({ onRecheck }: { onRecheck: () => Promise<void> }) {
  const [checking, setChecking] = useState(false);
  return (
    <div className="grid gap-3">
      <p role="alert">{m.library_edition_unverified()}</p>
      <Button
        ref={focusReplacement}
        className="ui-control"
        type="button"
        variant="outline"
        aria-busy={checking}
        aria-disabled={checking}
        onClick={() => {
          if (checking) return;
          setChecking(true);
          void onRecheck().then(
            () => setChecking(false),
            () => setChecking(false),
          );
        }}
      >
        {checking ? m.save_to_rezics_loading() : m.library_edition_recheck()}
      </Button>
    </div>
  );
}

export function EditionReceipt({
  entry,
  stateLabel,
  locale,
  manage,
}: {
  entry: SubjectSlotEntry;
  stateLabel: string;
  locale: string;
  manage: ReactNode;
}) {
  return (
    <section className="grid gap-3" data-slot="book-library-save-result">
      <p role="status" className="wrap-anywhere">
        <span className="font-medium">{m.library_bangumi_match_already()}</span>
        {' · '}
        {stateLabel}
        {entry.audience && <span className="whitespace-nowrap"> · {audienceLabel(entry.audience)}</span>}
      </p>
      <Exposure operation="library_entry.list">
        <a ref={focusReplacement} className={buttonVariants({ className: 'ui-control' })} href={`/${locale}/library`}>
          {m.library_history_open_library()}
        </a>
      </Exposure>
      {entry.state === 'dropped' && <ReadingFeedbackAction subjectId={entry.subjectId} />}
      <div className="justify-self-center">{manage}</div>
    </section>
  );
}
