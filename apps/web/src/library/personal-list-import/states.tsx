import { PageContent } from '../../shell/page-content';
import { ImportReturn } from './presentation';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { VndbResultList } from './result-list';
import { PageHeading } from '../../shell/page-heading';
import { vndbReceiptRows } from './result-export';
import type { VndbEffect } from './controller';
import type { VndbOutcome } from './contract';

function Shell({ children }: { children: ReactNode }) {
  return (
    <PageContent className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
      <PageHeading>{m.library_vndb_title()}</PageHeading>
      {children}
    </PageContent>
  );
}

export function VndbSignedOut() {
  return (
    <Shell>
      <p role="status">{m.library_vndb_sign_in()}</p>
    </Shell>
  );
}

export function VndbUnavailable() {
  return (
    <Shell>
      <p role="status">{m.library_vndb_unavailable()}</p>
      <ImportReturn />
    </Shell>
  );
}

export function VndbApplying({ applied, applying, total }: { applied: number; applying: number; total: number }) {
  return (
    <section className="space-y-3" data-vndb-stage="applying" tabIndex={-1} aria-live="polite">
      <p role="status">{m.library_vndb_applying({ applied, applying, total })}</p>
      <progress
        className="w-full"
        max={Math.max(total, 1)}
        value={applied}
        aria-label={m.library_vndb_progress_label()}
      />
    </section>
  );
}

export function VndbRemoved({ outcomes, effects }: { outcomes: VndbOutcome[]; effects: VndbEffect[] }) {
  return (
    <section className="space-y-3" data-vndb-stage="removed" tabIndex={-1}>
      <p role="status">{m.library_bangumi_removed()}</p>
      <VndbResultList rows={vndbReceiptRows(outcomes, effects)} context={{ stage: 'removed' }} />
    </section>
  );
}
