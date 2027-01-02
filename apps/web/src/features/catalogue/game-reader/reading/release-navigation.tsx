import type { MouseEvent } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../../../search/visited-page-navigation';
import type { useEditionWindow } from './window';

/** A returned release may have a native cursor without any known ordinal. */
export function ReleaseNavigation({
  locale,
  window,
  next,
  request,
}: {
  locale: string;
  window: ReturnType<typeof useEditionWindow>;
  next: string | undefined;
  request: (
    operation: () => Promise<boolean>,
  ) => (event: Pick<MouseEvent<HTMLButtonElement>, 'currentTarget' | 'detail'>) => void;
}) {
  return (
    <VisitedPageNavigation
      locale={locale}
      section={m.subject_releases({}, { locale: locale as never })}
      busy={window.busy}
      current={window.requested.cursor}
      offered={next}
      trail={{ page: window.pageNumber ?? null, prior: window.history.map((cursor) => cursor ?? undefined) }}
      onSelect={(target, direction, trigger, fromKeyboard) => {
        const operation =
          direction === 'next' && target
            ? () => window.next(target)
            : direction === 'first'
              ? window.start
              : () => window.back(target);
        request(operation)({ currentTarget: trigger, detail: fromKeyboard ? 0 : 1 });
      }}
    />
  );
}
