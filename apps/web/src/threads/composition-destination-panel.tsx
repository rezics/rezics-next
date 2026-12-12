import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import {
  sameCompositionRulesIdentity,
  type CompositionDestinationProjection,
  type CompositionRulesIdentity,
} from './composition-destination';
import { CompositionRulesReader } from './composition-rules-reader';
import { CompositionRulesVersionNotice } from './composition-rules-version';

export function CompositionDestinationPanel({
  destination,
  isCurrent,
}: {
  destination: CompositionDestinationProjection;
  isCurrent: (destination: CompositionDestinationProjection) => boolean;
}) {
  const headingId = useId();
  const readerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [inspected, setInspected] = useState<CompositionRulesIdentity | null>(null);
  const community = destination.community;
  const rules = community.state === 'available' ? community.rules : undefined;
  const available = rules?.state === 'available' ? rules.value : undefined;
  const currentIdentity = available ? destination.rulesIdentity : undefined;
  const readerVisible = Boolean(open && available && sameCompositionRulesIdentity(inspected, currentIdentity ?? null));

  useLayoutEffect(() => {
    const revisionClosedReader = open && !readerVisible;
    if (revisionClosedReader) setOpen(false);
    // A writer can keep the rules open beside the editor during a refresh.
    const lostFocus = revisionClosedReader && document.activeElement === document.body;
    if ((lostFocus || restoreFocus.current) && !readerVisible && isCurrent(destination)) {
      triggerRef.current?.focus();
      restoreFocus.current = false;
    }
  }, [destination, isCurrent, open, readerVisible]);

  const inspectCurrent = () => {
    if (!available || !currentIdentity || !isCurrent(destination)) return;
    setInspected(currentIdentity);
    setOpen(true);
  };
  const closeReader = () => {
    if (!isCurrent(destination)) return;
    restoreFocus.current = true;
    setOpen(false);
  };

  return (
    <section
      aria-labelledby={headingId}
      className={
        available ? 'min-w-0 space-y-3 border-t border-border pt-3 wrap-anywhere lg:pt-5' : 'min-w-0 wrap-anywhere'
      }
      data-slot="composition-destination"
    >
      <h2 id={headingId} className={available ? 'sr-only lg:not-sr-only lg:text-base lg:font-semibold' : 'sr-only'}>
        {m.board_community_rules()}
        {available && community.state === 'available' ? (
          <bdi className="block text-sm font-normal text-muted-foreground">{community.name}</bdi>
        ) : null}
      </h2>
      {destination.purpose === 'discussion' ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{m.composition_destination_subjects_help()}</p>
      ) : null}
      {community.state === 'global' ? (
        <p className="text-sm leading-relaxed text-muted-foreground">{m.board_community_global()}</p>
      ) : community.state === 'unavailable' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.board_community_source_unavailable()}
        </p>
      ) : rules?.state === 'none' ? (
        <p className="text-sm text-muted-foreground">{m.board_community_rules_none()}</p>
      ) : rules?.state === 'unavailable' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.board_community_rules_unavailable()}
        </p>
      ) : null}

      {available && currentIdentity ? (
        <>
          <CompositionRulesVersionNotice
            previous={inspected}
            current={currentIdentity}
            triggerRef={triggerRef}
            onInspect={inspectCurrent}
          />
          {!readerVisible &&
          !(
            inspected &&
            currentIdentity.destinationKey === inspected.destinationKey &&
            !sameCompositionRulesIdentity(inspected, currentIdentity)
          ) ? (
            <Button
              ref={triggerRef}
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={readerVisible}
              aria-controls={readerId}
              className="h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere"
              onClick={inspectCurrent}
            >
              {m.composition_destination_inspect_rules()}
            </Button>
          ) : null}
          {readerVisible ? (
            <CompositionRulesReader
              id={readerId}
              destination={destination}
              rules={available}
              outline={destination.outline ?? { entries: [], omitted: 0, total: 0 }}
              isCurrent={isCurrent}
              onClose={closeReader}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
