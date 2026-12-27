import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ContentItem } from '@rezics/ui/content-item';
import { useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { PinLabel } from './collection-browser';
import { PinControl } from '../../workspace/pin-control';
import type { AcceptedPinsOrigin } from '../../workspace/pins-current';
import type { LibraryPinsRead } from '../../workspace/pins-read';

export function MineCollectionsWorkspace({
  directory,
  pins,
  pinLabels,
  pinsOrigin,
  signedIn,
  onVisit,
  returnTo,
}: {
  directory: ReactNode;
  pins: LibraryPinsRead;
  pinLabels: ReadonlyMap<string, PinLabel>;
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
        <MineCollectionsPinManagement
          pins={pins}
          pinLabels={pinLabels}
          pinsOrigin={pinsOrigin}
          visible={showPins}
          returnTo={returnTo}
        />
      </div>
    </div>
  );
}

function MineCollectionsPinManagement({
  pins,
  pinLabels,
  pinsOrigin,
  visible,
  returnTo,
}: {
  pins: LibraryPinsRead;
  pinLabels: ReadonlyMap<string, PinLabel>;
  pinsOrigin: AcceptedPinsOrigin | undefined;
  visible: boolean;
  returnTo: string | undefined;
}) {
  const openerRef = useRef<HTMLElement>(null);
  const fallbackHeadingRef = useRef<HTMLHeadingElement>(null);
  const managerRef = useRef<HTMLElement>(null);
  const focusWithin = useRef(false);
  const focusedPin = useRef<{ row: HTMLElement; index: number } | null>(null);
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
      // A keyed move retains its trigger. A removed row leaves focus on the
      // document until this commit, so continue at its former position.
      const last = focusedPin.current;
      if (last && !last.row.isConnected) {
        focusedPin.current = null;
        if (focusWithin.current && document.activeElement === document.body) {
          const rows = managerRef.current?.querySelectorAll<HTMLElement>('[data-directory-pin]');
          const row = rows?.[Math.min(last.index, rows.length - 1)];
          (
            row?.querySelector<HTMLElement>('[data-pin-trigger]') ??
            row?.querySelector<HTMLElement>('a[href]') ??
            openerRef.current
          )?.focus();
        }
      }
      if (document.activeElement === fallbackHeadingRef.current && openerRef.current?.isConnected)
        openerRef.current.focus();
      setShowFallbackHeading(false);
    }
    previousVisible.current = visible;
  }, [visible, pins]);

  useLayoutEffect(() => {
    if (!visible && showFallbackHeading) fallbackHeadingRef.current?.focus();
  }, [visible, showFallbackHeading]);

  if (!visible && !showFallbackHeading) return null;
  const availablePins = pins.state === 'loaded' ? pins.pins : [];
  // A separate directory read can still name a Collection withheld by this pin read.
  const unavailable = availablePins.flatMap((pin) => (pin.target ? [] : [pin.collectionId]));

  return (
    <section
      ref={managerRef}
      aria-label={m.library_pin_pinned_section()}
      data-library-pin-manager
      onFocusCapture={(event) => {
        focusWithin.current = true;
        if (!event.currentTarget.contains(event.target)) return;
        const row = event.target.closest<HTMLElement>('[data-directory-pin]');
        focusedPin.current = row
          ? { row, index: availablePins.findIndex((pin) => pin.collectionId === row.dataset.directoryPin) }
          : null;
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
                const label = target
                  ? pinLabels.get(collectionId)
                  : {
                      title: m.library_pin_unavailable(),
                      ...(unavailable.length > 1 ? { detail: shortenIdentifier(collectionId, unavailable) } : {}),
                    };
                const suffix =
                  returnTo && target?.membershipKind === 'curated' ? '?returnTo=' + encodeURIComponent(returnTo) : '';
                return (
                  <ContentItem
                    key={collectionId}
                    data-directory-pin={collectionId}
                    title={label?.title ?? m.library_pin_unavailable()}
                    metadata={label?.detail}
                    {...(target && label?.detail ? { primaryLinkLabel: label.title + ' · ' + label.detail } : {})}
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
                        target={label}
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
