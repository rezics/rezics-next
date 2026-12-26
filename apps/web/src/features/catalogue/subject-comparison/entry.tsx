import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { lazy, Suspense, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { ComparisonProps } from './picker';

const Picker = lazy(() => import('./picker'));

export function SubjectComparison(props: ComparisonProps) {
  const [open, setOpen] = useState(false);
  const o = { locale: props.locale as never };
  return (
    <details className="min-w-0 space-y-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <NativeDisclosureSummary className="scroll-mt-[calc(var(--shell-header-height,0px)+4rem)] cursor-pointer font-semibold">
        {m.subject_compare_open({}, o)}
      </NativeDisclosureSummary>
      {open && (
        <Suspense fallback={<p role="status">{m.candidate_loading({}, o)}</p>}>
          <Picker {...props} />
        </Suspense>
      )}
    </details>
  );
}
