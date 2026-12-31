import { createContext } from 'react';

type TimeLink = {
  /** Read the current position only on activation. Playback updates never own the draft. */
  current: () => { href: string; label: string } | undefined;
  resolve: (href: string, label: string) => number | undefined;
  seek: (seconds: number) => void;
};

export const CommentTimeLink = createContext<TimeLink | undefined>(undefined);
