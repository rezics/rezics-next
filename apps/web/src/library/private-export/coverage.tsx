import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import { EXPORT_SECTIONS, EXPORT_TTL_MINUTES, EXPORT_VERSION } from './contract';
import { ExportAction, actionClass } from './controls';
import { exportSectionLabel } from './meaning';

export function ExportCoverage({
  busy,
  locked,
  previousDisposition,
  onCapture,
}: {
  busy: boolean;
  locked: boolean;
  previousDisposition: string | null;
  onCapture: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <div className="space-y-5" data-export-stage="coverage">
      <p className="max-w-prose">{m.library_export_intro()}</p>
      <div className="grid min-w-0 gap-5 border-t pt-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] md:gap-8">
        <div className="space-y-2">
          <h3 className="font-semibold">{m.library_export_coverage_heading()}</h3>
          <p>{m.library_export_coverage()}</p>
          <p>{m.library_export_independent_facts()}</p>
          <p className="text-sm">{m.library_export_privacy()}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <ExportAction type="button" disabled={busy || locked} onClick={onCapture}>
              {busy ? m.library_export_capturing() : m.library_export_capture()}
            </ExportAction>
            <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">
              {m.library_export_expiry({ minutes: EXPORT_TTL_MINUTES })}
            </p>
            {previousDisposition ? <p className="basis-full">{m.library_export_restart_help()}</p> : null}
          </div>
        </div>
        <section className="min-w-0 space-y-2 md:border-l md:pl-6">
          <h3 className="font-semibold">{m.library_export_omissions_heading()}</h3>
          <div className="max-w-prose space-y-2 text-sm text-muted-foreground">
            <p>{m.library_export_excluded()}</p>
            <p>{m.library_export_no_finance()}</p>
            <p>{m.library_export_no_reimport()}</p>
          </div>
        </section>
      </div>
      <details className="min-w-0">
        <LibraryDisclosureSummary className={`${actionClass} cursor-pointer font-medium`}>
          {m.library_export_sections_heading()}
        </LibraryDisclosureSummary>
        <div className="space-y-4 px-4 pb-4">
          <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 md:grid-cols-3">
            {EXPORT_SECTIONS.map((section) => (
              <li key={section}>{exportSectionLabel(section)}</li>
            ))}
          </ul>
          <div className="space-y-1 text-sm text-muted-foreground">
            <p>{m.library_export_version({ version: EXPORT_VERSION })}</p>
            <p>{m.library_export_full_false()}</p>
            <p>{m.library_export_timestamps()}</p>
          </div>
        </div>
      </details>
    </div>
  );
}
