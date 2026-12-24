import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId, useMemo, type MouseEventHandler } from 'react';
import { ArchiveIdentity } from './archive-identity';
import { m } from '../../paraglide/messages.js';
import { artifactFilename, EXPORT_OMISSION_KEYS, type ExportManifest, type ExportOmissionKey } from './contract';
import { ExportAction, actionClass } from './controls';
import { exportSectionLabel, exportSectionName } from './meaning';
import { ExportRecordPreview, type ExportNoteSelection, type ExportPreviewReader } from './preview';

function omissionLabel(key: ExportOmissionKey): string {
  if (key === 'trash') return m.library_export_omission_trash();
  if (key === 'providerIdentifiers') return m.library_export_omission_identifiers();
  if (key === 'personalImportEvidence') return m.library_export_omission_imports();
  if (key === 'commerce') return m.library_export_omission_commerce();
  if (key === 'publication') return m.library_export_omission_publication();
  return m.library_export_omission_reimport();
}

export function ExportReady({
  empty,
  saveFailed,
  bytesLost,
  saved = false,
  savingNotes = false,
  manifest,
  previewRecord,
  noteSelection,
  busy,
  onDownload,
  onReplay,
}: {
  empty: boolean;
  saveFailed: boolean;
  bytesLost: boolean;
  saved?: boolean;
  savingNotes?: boolean | undefined;
  manifest: ExportManifest;
  previewRecord?: ExportPreviewReader | undefined;
  noteSelection?: ExportNoteSelection | undefined;
  busy: boolean;
  onDownload: MouseEventHandler<HTMLButtonElement>;
  onReplay: MouseEventHandler<HTMLButtonElement>;
}) {
  const omissionsId = useId();
  const warningId = useId();
  // Index the supplied inventory once per manifest; no record traversal or additional reads.
  const sections = useMemo(
    () =>
      manifest.sections.map((section) => ({
        section,
        total: manifest.sectionTotals[section],
      })),
    [manifest],
  );

  return (
    <div className="space-y-5" data-export-stage={saveFailed ? 'save-failed' : empty ? 'empty' : 'ready'}>
      {empty && !bytesLost ? <p>{m.library_export_empty()}</p> : null}
      <div className="flex min-w-0 flex-wrap items-center gap-4 border-y py-4">
        <div id={warningId} className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
          <ArchiveIdentity
            capturedAt={manifest.capturedAt}
            expiresAt={manifest.expiresAt}
            filename={artifactFilename(manifest.exportId)}
          />
          {bytesLost ? (
            <p>{m.library_export_bytes_lost()}</p>
          ) : saveFailed ? (
            <p>{m.library_export_save_failed()}</p>
          ) : saved ? (
            <p>{m.library_export_check_downloads()}</p>
          ) : null}
          {busy && !savingNotes ? <p>{m.library_export_saving()}</p> : null}
          <p>{m.library_export_restore_separate()}</p>
        </div>
        <ExportAction
          type="button"
          disabled={busy}
          aria-busy={busy && !savingNotes}
          aria-describedby={`${warningId} ${omissionsId}`}
          onClick={bytesLost ? onReplay : onDownload}
        >
          {bytesLost
            ? m.library_export_replay()
            : saveFailed
              ? m.library_export_retry_save()
              : saved
                ? m.library_export_again()
                : m.library_export_download()}
        </ExportAction>
      </div>
      <section className="space-y-2">
        <h3 className="font-semibold tabular-nums">{m.library_export_manifest_rows({ rows: manifest.rows })}</h3>
        {!empty && (
          <dl className="grid gap-x-8 text-sm @2xl:grid-cols-2">
            {sections.map(({ section, total }) =>
              total.rows || section === 'entries' || section === 'collections' ? (
                <div
                  key={section}
                  className="flex min-w-0 items-baseline justify-between gap-x-4 border-b border-border py-2"
                >
                  <dt>{exportSectionName(section)}</dt>
                  <dd className="font-medium tabular-nums">{total.rows}</dd>
                </div>
              ) : null,
            )}
          </dl>
        )}
      </section>
      {!bytesLost && !empty && previewRecord && (
        <ExportRecordPreview
          key={manifest.exportId}
          manifest={manifest}
          readRecord={previewRecord}
          noteSelection={noteSelection}
          busy={busy}
        />
      )}
      <section aria-labelledby={omissionsId} className="space-y-3">
        <h3 id={omissionsId} className="font-semibold">
          {m.library_export_omissions_heading()}
        </h3>
        <ul className="grid gap-x-8 gap-y-2 text-sm @2xl:grid-cols-2">
          {EXPORT_OMISSION_KEYS.map((key) => (
            <li key={key}>{omissionLabel(key)}</li>
          ))}
        </ul>
        <p className="text-sm">{m.library_export_no_reimport()}</p>
      </section>
      <details className="border-t border-border pt-3">
        <LibraryDisclosureSummary className={`${actionClass} cursor-pointer font-medium`}>
          {m.library_export_inspect_manifest()}
        </LibraryDisclosureSummary>
        <div className="h-auto space-y-5 px-4 pb-4 text-sm [overflow-wrap:anywhere]">
          <ul className="space-y-2">
            <li>{m.library_export_manifest_identity({ value: manifest.exportId })}</li>
            <li>{m.library_export_manifest_format({ value: manifest.format })}</li>
            <li>{m.library_export_version({ version: manifest.version })}</li>
            <li>{m.library_export_manifest_coverage({ value: manifest.coverage })}</li>
            <li>{m.library_export_completeness({ value: manifest.completeness })}</li>
            <li>
              <code>fullExport: {String(manifest.fullExport)}</code>
            </li>
            <li>{m.library_export_privacy_value({ value: manifest.privacy })}</li>
            <li>{m.library_export_captured_at({ value: manifest.capturedAt })}</li>
            <li>{m.library_export_expires_at({ value: manifest.expiresAt })}</li>
            <li>{m.library_export_manifest_bytes({ bytes: manifest.recordBytes })}</li>
          </ul>
          <dl className="grid gap-x-8 gap-y-4 @2xl:grid-cols-2">
            {EXPORT_OMISSION_KEYS.map((key) => (
              <div key={key}>
                <dt className="font-medium">{key}</dt>
                <dd className="text-muted-foreground">{manifest.omissions[key]}</dd>
              </div>
            ))}
          </dl>
          <section className="space-y-3" aria-label={m.library_export_sections_heading()}>
            <h3 className="font-semibold">{m.library_export_sections_heading()}</h3>
            <ul className="grid min-w-0 gap-x-6 gap-y-3 @2xl:grid-cols-2">
              {sections.map(({ section, total }) => (
                <li key={section}>
                  <p className="font-semibold">{exportSectionName(section)}</p>
                  <p>{exportSectionLabel(section)}</p>
                  {total ? (
                    <p className="text-muted-foreground">
                      {m.library_export_section_total({ rows: total.rows, bytes: total.recordBytes })}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </details>
    </div>
  );
}
