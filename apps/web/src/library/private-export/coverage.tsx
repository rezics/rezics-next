import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { MouseEventHandler } from 'react';
import { m } from '../../paraglide/messages.js';
import { EXPORT_SECTIONS, EXPORT_TTL_MINUTES, EXPORT_VERSION } from './contract';
import { ExportAction, actionClass } from './controls';
import { exportSectionLabel, exportSectionName } from './meaning';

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
      <div className="grid min-w-0 gap-x-8 gap-y-4 border-t pt-4 text-sm @2xl:grid-cols-2">
        <section className="space-y-2">
          <h3 className="text-base font-semibold">{m.library_export_coverage_heading()}</h3>
          <p>{m.library_export_coverage()}</p>
          <p>{m.library_export_notes_option()}</p>
        </section>
        <section className="space-y-2">
          <h3 className="text-base font-semibold">{m.library_export_omissions_heading()}</h3>
          <p>
            {m.library_export_excluded()} {m.library_export_no_finance()}
          </p>
          <p>{m.library_export_no_reimport()}</p>
        </section>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
          <p className="font-medium">{m.library_export_privacy()}</p>
          <p className="text-muted-foreground">{m.library_export_expiry({ minutes: EXPORT_TTL_MINUTES })}</p>
          {previousDisposition ? <p>{m.library_export_restart_help()}</p> : null}
        </div>
        <ExportAction type="button" disabled={busy || locked} onClick={onCapture}>
          {busy ? m.library_export_capturing() : m.library_export_capture()}
        </ExportAction>
      </div>
      <details className="min-w-0">
        <LibraryDisclosureSummary className={`${actionClass} cursor-pointer font-medium`}>
          {m.library_export_sections_heading()}
        </LibraryDisclosureSummary>
        <div className="space-y-4 px-4 pb-4">
          <ul className="grid gap-x-6 gap-y-4 text-sm @2xl:grid-cols-2">
            {EXPORT_SECTIONS.map((section) => (
              <li key={section}>
                <p className="font-semibold">{exportSectionName(section)}</p>
                {exportSectionLabel(section)}
              </li>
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
