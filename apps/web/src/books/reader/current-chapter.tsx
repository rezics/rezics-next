import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CurrentChapterComparison } from './current-chapter-comparison';
import { sameBookLanguagePreference } from './languages';
import { resolveCurrentChapter, type CurrentPlacement, type CurrentSuccessor } from './native-current-chapter';
import type { HostedBookViewer } from './native-read';
import type { BookReaderNavigation } from './reader-state';
import { bookAddressWithinBounds, sameBookAddress, type BookChapterPage, type BookContentsAddress } from './source';

type Operation = 'open' | 'compare' | 'next';
type Status = 'idle' | 'opening' | 'checking' | 'changed' | 'missing' | 'unavailable' | 'comparison-failed';
type Comparison = CurrentPlacement & { next: CurrentSuccessor };

function contents({ address, parentOccurrenceId }: CurrentPlacement): BookContentsAddress {
  return { ...address, kind: 'contents', parentOccurrenceId, cursor: null };
}

function matchesObservedPublication(page: BookChapterPage, placement: CurrentPlacement) {
  const { address, parentOccurrenceId } = placement;
  return (
    address.kind === 'chapter' &&
    address.publication.id === page.address.publication.id &&
    address.publication.releaseRevisionId === page.currentReleaseRevisionId &&
    address.publication.structureRevisionId === page.currentStructureRevisionId &&
    parentOccurrenceId !== address.selection.occurrenceId &&
    sameBookLanguagePreference(address.languagePreference, page.address.languagePreference) &&
    bookAddressWithinBounds(contents(placement))
  );
}

function samePlacement(a: CurrentPlacement, b: CurrentPlacement) {
  return sameBookAddress(a.address, b.address) && a.parentOccurrenceId === b.parentOccurrenceId;
}

/** A separate route activation. The frozen reader never opens a different publication in place. */
export function CurrentChapterAction({
  page,
  viewer,
  locale,
  current,
  navigate,
}: {
  page: BookChapterPage;
  viewer: HostedBookViewer;
  locale: Locale;
  current: () => boolean;
  navigate: BookReaderNavigation;
}) {
  const [status, setStatus] = useState<Status>('idle');
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const comparisonId = useId();
  const compareButton = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  function reset(status: Status) {
    setComparison(null);
    setStatus(status);
  }
  useLayoutEffect(() => {
    setStatus('idle');
    setComparison(null);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [page, viewer, locale, current]);

  const { address, currentReleaseRevisionId, currentStructureRevisionId } = page;
  const { publication, selection, languagePreference } = address;
  if (
    !currentReleaseRevisionId ||
    !publication.releaseRevisionId ||
    publication.releaseRevisionId === currentReleaseRevisionId
  )
    return null;
  async function read(operation: Operation, keyboard: boolean) {
    if (!currentReleaseRevisionId || !current() || request.current) return;
    if (operation === 'compare' && comparison) return reset('idle');
    const includeNext = operation !== 'open';
    const failure = includeNext ? 'comparison-failed' : 'unavailable';
    const controller = new AbortController();
    request.current = controller;
    const origin = window.location.href;
    const active = () => request.current === controller && current();
    // Preserve focus intent through the metadata check, before route navigation starts.
    let transferFocus = keyboard;
    const cancelFocus = () => {
      transferFocus = false;
    };
    if (keyboard && operation !== 'compare') {
      const options = { signal: controller.signal, capture: true };
      document.addEventListener('focusin', cancelFocus, options);
      document.addEventListener('pointerdown', cancelFocus, options);
      window.addEventListener('blur', cancelFocus, { signal: controller.signal });
    }
    setStatus(includeNext ? 'checking' : 'opening');
    try {
      const result = await resolveCurrentChapter({
        data: {
          catalogueId: publication.id,
          occurrenceId: selection.occurrenceId,
          currentReleaseRevisionId,
          currentStructureRevisionId,
          includeNext,
          ...(languagePreference
            ? { preference: { ...languagePreference, preferredLanguages: [...languagePreference.preferredLanguages] } }
            : {}),
          locale,
          viewer,
        },
        signal: controller.signal,
      });
      if (!active()) return;
      if (origin !== window.location.href) return reset('idle');
      if (result.state !== 'ready') {
        if (result.state === 'unavailable') return reset(failure);
        return reset(result.state === 'changed' ? 'changed' : 'missing');
      }
      const { next } = result;
      if (
        !matchesObservedPublication(page, result) ||
        result.address.selection.occurrenceId !== selection.occurrenceId ||
        (comparison && !samePlacement(comparison, result)) ||
        (next?.state === 'available' &&
          (!matchesObservedPublication(page, next) ||
            next.address.selection.occurrenceId === selection.occurrenceId ||
            next.parentOccurrenceId === selection.occurrenceId ||
            result.parentOccurrenceId === next.address.selection.occurrenceId))
      )
        return reset('changed');
      if (operation === 'compare') {
        if (!next) return reset(failure);
        setComparison({ address: result.address, parentOccurrenceId: result.parentOccurrenceId, next });
        return setStatus('idle');
      }
      let target: CurrentPlacement = result;
      if (operation === 'next') {
        // Only open the exact successor the reader saw, with fresh disclosure of both placements.
        if (next?.state !== 'available') return reset(failure);
        if (
          comparison?.next.state !== 'available' ||
          !samePlacement(comparison.next, next) ||
          comparison.next.title !== next.title
        )
          return reset('changed');
        target = next;
      }
      reset('idle');
      navigate(target.address, contents(target), transferFocus ? { kind: 'heading' } : null);
      transferFocus = false;
    } catch {
      if (active()) reset(origin === window.location.href ? failure : 'idle');
    } finally {
      // Failure removes Continue along with the stale comparison.
      if (operation === 'next' && transferFocus && active() && origin === window.location.href)
        compareButton.current?.focus();
      if (request.current === controller) request.current = null;
      controller.abort();
    }
  }

  const options = { locale };
  const loading = status === 'opening' || status === 'checking';
  const control = 'ui-control h-auto w-full min-w-0 justify-start px-0 text-start whitespace-normal underline';
  return (
    <>
      <Button
        type="button"
        variant="link"
        className={control}
        onClick={(event) => void read('open', event.detail === 0)}
        disabled={loading}
        focusableWhenDisabled
        aria-busy={status === 'opening'}
      >
        {status === 'unavailable' ? m.gapedition_retry({}, options) : m.gapedition_open({}, options)}
      </Button>
      <Button
        type="button"
        variant="link"
        className={control}
        onClick={(event) => void read('compare', event.detail === 0)}
        disabled={loading}
        focusableWhenDisabled
        ref={compareButton}
        aria-controls={comparisonId}
        aria-expanded={!!comparison}
        aria-busy={status === 'checking'}
      >
        {comparison
          ? m.gaprelease_hide({}, options)
          : status === 'comparison-failed'
            ? m.gaprelease_retry({}, options)
            : m.gaprelease_compare({}, options)}
      </Button>
      <p className="min-w-0 text-muted-foreground empty:hidden" role="status">
        {status === 'checking' && m.gaprelease_checking({}, options)}
        {status === 'opening' && m.gapedition_checking({}, options)}
        {(status === 'unavailable' || status === 'comparison-failed') && m.gapedition_error({}, options)}
        {status === 'changed' && m.gapedition_changed({}, options)}
        {status === 'missing' && m.gapedition_missing({}, options)}
      </p>
      <div id={comparisonId} className="min-w-0 empty:hidden" aria-live="polite">
        {comparison && (
          <CurrentChapterComparison
            page={page}
            current={comparison.address}
            parent={comparison.parentOccurrenceId}
            next={comparison.next}
            locale={locale}
            busy={loading}
            onContinue={(keyboard) => void read('next', keyboard)}
          />
        )}
      </div>
    </>
  );
}
