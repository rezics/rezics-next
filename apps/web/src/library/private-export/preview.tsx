import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId, useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../../paraglide/messages.js';
import { EXPORT_SECTIONS, type ExportManifest, type ExportRecord, type ExportSection } from './contract';
import { actionClass, ExportAction } from './controls';
import { exportSectionName } from './meaning';
import { readOwnedPersonalNote } from './personal-notes';

export type ExportPreviewReader = (section: ExportSection, row: number) => ExportRecord | null;
export type ExportNoteSelection = { owner: string; download: (rows: readonly number[]) => Promise<boolean> };

export function ExportRecordPreview({
  manifest,
  readRecord,
  noteSelection,
  busy = false,
}: {
  manifest: ExportManifest;
  readRecord: ExportPreviewReader;
  noteSelection?: ExportNoteSelection | undefined;
  busy?: boolean;
}) {
  const hasNotesSection = noteSelection && manifest.sectionTotals.annotations.rows > 0;
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<ExportSection>(() =>
    hasNotesSection
      ? 'annotations'
      : (manifest.sections.find((name) => manifest.sectionTotals[name].rows > 0) ?? EXPORT_SECTIONS[0]),
  );
  const [row, setRow] = useState('1');
  const [selectedNotes, setSelectedNotes] = useState(() => new Set<number>());
  const [noteDownload, setNoteDownload] = useState<'saved' | 'failed' | null>(null);
  const sectionId = useId();
  const rowId = useId();
  const total = manifest.sectionTotals[section];
  const number = Number(row);
  const valid = Number.isSafeInteger(number) && number > 0 && number <= total.rows;
  const index = number - 1;
  const record = open && valid ? readRecord(section, index) : null;
  const selectableNote = noteSelection && readOwnedPersonalNote(record, noteSelection.owner);

  return (
    <details className="min-w-0" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <LibraryDisclosureSummary className={`${actionClass} cursor-pointer font-medium`}>
        {hasNotesSection ? m.library_export_notes_preview() : m.library_export_preview_rows()}
      </LibraryDisclosureSummary>
      {open && (
        <div className="min-w-0 space-y-3 py-2 text-sm">
          <p className="text-muted-foreground">{m.library_export_preview_help()}</p>
          <div className="grid items-end gap-3 @lg:grid-cols-[minmax(0,1fr)_8rem]">
            <div className="min-w-0 space-y-1">
              <label htmlFor={sectionId}>{m.library_export_preview_section()}</label>
              <NativeSelect
                id={sectionId}
                className="w-full min-w-0"
                value={section}
                onChange={(event) => {
                  const selected = manifest.sections.find((name) => name === event.currentTarget.value);
                  if (!selected) return;
                  setSection(selected);
                  setRow('1');
                }}
              >
                {manifest.sections.map((name) => (
                  <NativeSelectOption key={name} value={name}>
                    {exportSectionName(name)} ({manifest.sectionTotals[name].rows})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {total.rows > 0 && (
              <div className="space-y-1">
                <label htmlFor={rowId}>{m.library_export_preview_row_number()}</label>
                <Input
                  id={rowId}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={total.rows}
                  step={1}
                  value={row}
                  aria-invalid={!valid}
                  aria-describedby={valid ? `${rowId}-range` : `${rowId}-range ${rowId}-error`}
                  onChange={(event) => setRow(event.currentTarget.value)}
                />
              </div>
            )}
          </div>
          <p id={`${rowId}-range`} role="status" className="text-muted-foreground">
            {total.rows === 0
              ? m.library_export_preview_empty()
              : m.library_export_section_total({ rows: total.rows, bytes: total.recordBytes })}
          </p>
          {total.rows > 1 ? (
            <div className="flex min-w-0 flex-wrap gap-2">
              <ExportAction
                type="button"
                variant="outline"
                disabled={busy || !valid || number === 1}
                onClick={() => setRow(String(number - 1))}
              >
                {m.rw_portability_previous_row()}
              </ExportAction>
              <ExportAction
                type="button"
                variant="outline"
                disabled={busy || !valid || number === total.rows}
                onClick={() => setRow(String(number + 1))}
              >
                {m.rw_portability_next_row()}
              </ExportAction>
            </div>
          ) : null}
          {total.rows > 0 && !valid ? (
            <p role="alert" id={`${rowId}-error`} className="text-destructive">
              {m.rw_portability_row_range({ total: total.rows })}
            </p>
          ) : null}
          {section === 'annotations' && hasNotesSection && <p>{m.library_export_notes_help()}</p>}
          {section === 'annotations' && noteSelection && record && !selectableNote && (
            <p>{m.library_export_notes_absent()}</p>
          )}
          {selectableNote && (
            <blockquote className="whitespace-pre-wrap border-s-2 ps-3">{selectableNote.note}</blockquote>
          )}
          {selectableNote && (
            <label className="flex min-h-11 items-center gap-2">
              <NativeCheckbox
                checked={selectedNotes.has(index)}
                disabled={busy}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelectedNotes((current) => {
                    const next = new Set(current);
                    if (checked) next.add(index);
                    else next.delete(index);
                    return next;
                  });
                  setNoteDownload(null);
                }}
              />
              {m.library_export_note_select()}
            </label>
          )}
          {section === 'annotations' && noteSelection && selectedNotes.size > 0 && (
            <ExportAction
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setNoteDownload(null);
                const saved = await noteSelection.download([...selectedNotes]);
                setNoteDownload(saved ? 'saved' : 'failed');
              }}
            >
              {m.library_export_note_download({ count: selectedNotes.size })}
            </ExportAction>
          )}
          {section === 'annotations' && noteDownload && (
            <p role="status">
              {noteDownload === 'saved' ? m.library_export_notes_offered() : m.library_export_notes_failed()}
            </p>
          )}
          {record ? (
            <dl className="min-w-0 divide-y divide-border">
              {Object.entries(record)
                .filter(([field]) => !selectableNote || field !== 'note')
                .map(([field, value]) => (
                  <div
                    key={field}
                    className="grid min-w-0 items-baseline gap-x-4 gap-y-1 py-2 [overflow-wrap:anywhere] @lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
                  >
                    <dt className="font-medium">
                      <code>{field}</code>
                    </dt>
                    <dd className="whitespace-pre-wrap text-muted-foreground">
                      <code>{JSON.stringify(value)}</code>
                    </dd>
                  </div>
                ))}
            </dl>
          ) : valid ? (
            <p role="status">{m.library_export_preview_unavailable()}</p>
          ) : null}
        </div>
      )}
    </details>
  );
}
