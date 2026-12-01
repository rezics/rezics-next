import type { ReactNode } from 'react';
import { ResultEmptyState } from './result-empty-state';

export type PublicResultWindowState =
  | { kind: 'results'; rows: ReactNode }
  | { kind: 'empty' | 'sparse'; title?: ReactNode; actions?: ReactNode };

/** Render a ready public result window. Navigation is outside the live empty message. */
export function PublicResultWindow({
  state,
  locale,
  headingLevel,
  navigation,
}: {
  state: PublicResultWindowState;
  locale: string;
  headingLevel?: 2 | 3 | undefined;
  navigation?: ReactNode;
}) {
  return (
    <>
      {state.kind === 'results' ? (
        state.rows
      ) : (
        <ResultEmptyState
          locale={locale}
          headingLevel={headingLevel}
          continuation={state.kind === 'sparse'}
          title={state.title}
          actions={state.actions}
        />
      )}
      {navigation}
    </>
  );
}
