import type { MouseEvent } from 'react';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import type { VersionMovement, VersionNavigation } from './version-navigation';

type PageTrigger = { trigger: HTMLButtonElement; keyboard: boolean };
export type VersionActivation = MouseEvent<HTMLButtonElement> | PageTrigger;

export function versionTrigger(event: VersionActivation): PageTrigger {
  return 'trigger' in event ? event : { trigger: event.currentTarget, keyboard: event.detail === 0 };
}

export function VersionPages({
  navigation,
  next,
  section,
  busy = false,
  onMove,
}: {
  navigation: VersionNavigation;
  next: string | null | undefined;
  section: string;
  busy?: boolean;
  onMove: (movement: VersionMovement, activation: PageTrigger) => void;
}) {
  return (
    <VisitedPageNavigation
      current={navigation.cursor ?? undefined}
      offered={next}
      trail={navigation.trail}
      section={section}
      busy={busy}
      onSelect={(target, movement, trigger, keyboard) =>
        onMove(movement === 'previous' && target !== undefined ? { previous: target } : movement, { trigger, keyboard })
      }
    />
  );
}
