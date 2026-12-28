import { useLayoutEffect, useRef } from 'react';
import { useSettingsNavigationOwner, type DraftKind } from '../reading-navigation';

export function useSettingsNavigationDraft(
  kind: DraftKind,
  dirty: boolean,
  needsDecision: () => boolean,
  owner?: object,
) {
  const navigation = useSettingsNavigationOwner();
  const latest = useRef(needsDecision);
  latest.current = needsDecision;
  useLayoutEffect(
    () => navigation?.register({ kind, needsDecision: () => latest.current() }),
    [kind, navigation, owner],
  );
  useLayoutEffect(() => navigation?.refresh(), [dirty, navigation]);
}
