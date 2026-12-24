import { LibraryDisclosureSummary } from './disclosure-summary';
import { ContentItem } from '@rezics/ui/content-item';
import { useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browseCollectionTitle } from './collection-browser';
import { compareCollectionTitles } from './collection-comparison';
import { PinControl } from './pin-control';
import type { AcceptedPinsOrigin } from './pins-current';
import type { LibraryPinsRead } from './pins-read';

export function MineCollectionsWorkspace({
  directory,
  pins,
  pinsOrigin,
  signedIn,
  onVisit,
  returnTo,
}: {
  directory: ReactNode;
  pins: LibraryPinsRead;
  pinsOrigin?: AcceptedPinsOrigin | undefined;
  signedIn: boolean;
  onVisit: MouseEventHandler<HTMLDivElement>;
  returnTo: string | undefined;
}) {
  const showPins = signedIn && pins.state === 'loaded' && pins.pins.length > 0;
  return (
    <div className="w-full min-w-0 max-w-none text-foreground" data-mine-collections-workspace onClickCapture={onVisit}>
      <div className="min-w-0 space-y-6">
        {directory}
        <MineCollectionsPinManagement pins={pins} pinsOrigin={pinsOrigin} visible={showPins} returnTo={returnTo} />
      </div>
    </div>
  );
}

function MineCollectionsPinManagement({
  pins,
  pinsOrigin,
  visible,
  returnTo,
}: {
  pins: LibraryPinsRead;
  pinsOrigin: AcceptedPinsOrigin | undefined;
  visible: boolean;
  returnTo: string | undefined;
}) {
  const openerRef = useRef<HTMLElement>(null);
  const fallbackHeadingRef = useRef<HTMLHeadingElement>(null);
  const managerRef = useRef<HTMLElement>(null);
  const focusWithin = useRef(false);
  const previousVisible = useRef(visible);
  const visibleNow = useRef(visible);
  const [showFallbackHeading, setShowFallbackHeading] = useState(false);
  visibleNow.current = visible;

  useLayoutEffect(() => {
    if (previousVisible.current && !visible && focusWithin.current) {
      const opener = openerRef.current;
      if (opener?.isConnected) opener.focus();
      else setShowFallbackHeading(true);
    }
    if (visible) {
      if (document.activeElement === fallbackHeadingRef.current && openerRef.current?.isConnected)
        openerRef.current.focus();
      setShowFallbackHeading(false);
    }
    previousVisible.current = visible;
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible && showFallbackHeading) fallbackHeadingRef.current?.focus();
  }, [visible, showFallbackHeading]);

  if (!visible && !showFallbackHeading) return null;
  const availablePins = pins.state === 'loaded' ? pins.pins : [];
  const comparisons = compareCollectionTitles(
    availablePins.flatMap(({ target }) =>
      target ? [{ ...target, title: browseCollectionTitle({ ...target, title: target.title ?? null }) }] : [],
    ),
  );

  return (
    <section
      ref={managerRef}
      aria-label={m.library_pin_pinned_section()}
      data-library-pin-manager
      onFocusCapture={() => {
        focusWithin.current = true;
      }}
      onBlurCapture={(event) => {
        if (previousVisible.current && !visibleNow.current) return;
        const next = event.relatedTarget;
        if (next instanceof Node) {
          if (!managerRef.current?.contains(next)) {
            focusWithin.current = false;
            if (!visible) setShowFallbackHeading(false);
          }
        } else {
          queueMicrotask(() => {
            if (!managerRef.current?.contains(document.activeElement)) {
              focusWithin.current = false;
              if (!visible) setShowFallbackHeading(false);
            }
          });
        }
      }}
    >
      {showFallbackHeading ? (
        <h2 ref={fallbackHeadingRef} tabIndex={-1} className="text-sm font-semibold">
          {m.library_pin_pinned_section()}
        </h2>
      ) : null}
      {visible ? (
        <details className="border-t border-border pt-3">
          <LibraryDisclosureSummary ref={openerRef} className="text-sm focus-visible:outline">
            {m.library_pin_pinned_section()}
          </LibraryDisclosureSummary>
          <section aria-label={m.library_pin_pinned_section()} className="mt-3">
            <ul className="space-y-1">
              {availablePins.map(({ collectionId, target }) => {
                const title = target
                  ? (comparisons.get(collectionId)?.label ??
                    browseCollectionTitle({ ...target, title: target.title ?? null }))
                  : m.library_pin_unavailable();
                const suffix =
                  returnTo && target?.membershipKind === 'curated' ? '?returnTo=' + encodeURIComponent(returnTo) : '';
                return (
                  <ContentItem
                    key={collectionId}
                    data-directory-pin={collectionId}
                    title={title}
                    headingLevel={3}
                    density="compact"
                    railPlacement="beside"
                    {...(target
                      ? { href: `/${getLocale()}/collections/${encodeURIComponent(collectionId)}${suffix}` }
                      : {})}
                    actions={
                      <PinControl
                        collectionId={collectionId}
                        pins={pins}
                        mode="list"
                        origin={pinsOrigin}
                        target={target ? title : undefined}
                      />
                    }
                  />
                );
              })}
            </ul>
          </section>
        </details>
      ) : null}
    </section>
  );
}
