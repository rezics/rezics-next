import { memberType } from '../collection-resource';
import { useEffect, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { CollectionPageOrder } from './collection-page-order';
import type { CollectionReadMember } from './collection-member-details';

export const albumTracksChoice = '@album-tracks';

export function matchesReadingType(member: CollectionReadMember, type: string) {
  if (type === albumTracksChoice)
    return member.subject?.type === 'schema:MusicRecording' || member.subject?.type === 'schema:MusicComposition';
  return memberType(member)?.id === type;
}

type View = { order: CollectionPageOrder; type: string };
type Departure = View & { key: string; hash: string; viewer: string | null };
const original: View = { order: 'original', type: '' };

// Keep just the last in-tab departure. Neither a public link nor the member query carries
// the reader's local sorting or narrowing. The new read always owns which rows are available.
const departures = new WeakMap<object, Departure>();
// Browser Back to the same history entry may resume its local choices. A new page link never copies them.
const pageDepartures = new WeakMap<object, View & { entry: string; key: string; viewer: string | null }>();

export function useCollectionReadingView(
  viewer: string | null,
  key: string,
  hash: string,
  members: readonly CollectionReadMember[],
  admit: boolean,
) {
  const router = useRouter();
  const [choice, setChoice] = useState(() => {
    const back = pageDepartures.get(router);
    if (
      admit &&
      back &&
      back.entry === router.state.location.state.__TSR_key &&
      back.viewer === viewer &&
      back.key === key &&
      (!back.type || members.some((member) => matchesReadingType(member, back.type)))
    ) {
      return { key, viewer, view: { order: back.order, type: back.type } };
    }
    const prior = departures.get(router);
    const match = admit && prior?.key === key && prior.viewer === viewer && prior.hash === hash;
    const view: View =
      match &&
      members.some(
        (member) =>
          member.id &&
          hash === `collection-member-${member.id}` &&
          (member.subject || member.resource) &&
          (!prior.type || matchesReadingType(member, prior.type)),
      )
        ? { order: prior.order, type: prior.type }
        : original;
    return { key, viewer, view };
  });
  useEffect(() => {
    const prior = departures.get(router);
    if (prior && (prior.viewer === viewer || prior.hash !== hash)) departures.delete(router);
  }, [router, viewer, hash, key]);

  const current = choice.key === key && choice.viewer === viewer;
  const view = current ? choice.view : original;
  if (!current) setChoice({ key, viewer, view });
  return {
    order: view.order,
    changeOrder: (order: CollectionPageOrder) => setChoice({ key, viewer, view: { ...view, order } }),
    typeSelection: {
      type: view.type,
      change: (type: string) => setChoice({ key, viewer, view: { ...view, type } }),
    },
    departPage() {
      const entry = router.state.location.state.__TSR_key;
      pageDepartures.delete(router);
      if (entry && (view.type || view.order !== 'original'))
        pageDepartures.set(router, { entry, key, viewer, ...view });
    },
    depart(anchor: HTMLAnchorElement) {
      departures.delete(router);
      if (!view.type && view.order === 'original') return;
      const id = anchor.closest<HTMLElement>('[data-collection-member-id]')?.dataset.collectionMemberId;
      if (!id || !members.some((row) => row.id === id && (row.subject || row.resource))) return;
      departures.set(router, { ...view, viewer, key, hash: `collection-member-${id}` });
    },
  };
}
