import type { ReactNode } from 'react';

export function CommunityFeedLayout({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="community-feed-layout"
      className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_17rem]"
    >
      {children}
    </div>
  );
}
