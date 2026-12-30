import { createContext, useContext, useLayoutEffect, type RefObject } from 'react';

export type BookmarkSource = 'account' | 'device';
export type BookmarkReadState = 'busy' | 'ready' | 'unavailable';

type BookmarkPanel = {
  controls: RefObject<HTMLDetailsElement | null>;
  panel: RefObject<HTMLDivElement | null>;
  review: (id: string | undefined) => void;
  open: boolean;
  editor: BookmarkSource | null;
  filter: BookmarkSource | 'all';
  list: HTMLUListElement | null;
  sync: HTMLDivElement | null;
  destination: HTMLDivElement | null;
  account: (state: BookmarkReadState | null) => void;
  device: (state: BookmarkReadState | null) => void;
};

/** Each storage owner keeps its own draft and requests while sharing one native disclosure. */
export const CheckpointGroup = createContext<BookmarkPanel | null>(null);

export function useBookmarkSource(source: BookmarkSource, state: BookmarkReadState) {
  const panel = useContext(CheckpointGroup);
  if (!panel) throw new Error('Passage bookmarks require a reading panel.');
  const publish = panel[source];
  useLayoutEffect(() => {
    publish(state);
    return () => publish(null);
  }, [publish, state]);
  return panel;
}
