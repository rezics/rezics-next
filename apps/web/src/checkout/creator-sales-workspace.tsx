import type { ReactNode } from 'react';

type Props = {
  context: ReactNode;
  browsing: ReactNode;
  inspection?: ReactNode;
};

/** Keep the supplied page context, received rows and selected sale in one responsive workspace. */
export function CreatorSalesWorkspace({ context, browsing, inspection }: Props) {
  return (
    <div className="min-w-0 space-y-6">
      <div className="min-w-0 space-y-2">{context}</div>
      <div className="min-w-0 space-y-5">{browsing}</div>
      {inspection}
    </div>
  );
}
