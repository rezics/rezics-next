import { useId, useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { m } from '../../paraglide/messages.js';
import { EXPORT_SECTIONS, type ExportManifest, type ExportRecord, type ExportSection } from './contract';
import { actionClass } from './controls';
import { exportSectionLabel } from './meaning';

export type ExportPreviewReader = (section: ExportSection, row: number) => ExportRecord | null;

export function ExportRecordPreview({
  manifest,
  readRecord,
}: {
  manifest: ExportManifest;
  readRecord: ExportPreviewReader;
}) {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState(
    () => manifest.sections.find((name) => manifest.sectionTotals[name].rows > 0) ?? EXPORT_SECTIONS[0],
  );
  const [row, setRow] = useState('1');
  const sectionId = useId();
  const rowId = useId();
  const total = manifest.sectionTotals[section];
  const number = Number(row);
  const valid = Number.isSafeInteger(number) && number > 0 && number <= total.rows;
  const record = open && valid ? readRecord(section, number - 1) : null;

  return (
    <details className="rounded-lg border" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={`${actionClass} cursor-pointer font-medium`}>{m.library_export_preview_rows()}</summary>
      {open && (
        <div className="min-w-0 space-y-4 px-4 pb-4 text-sm">
          <p className="text-muted-foreground">{m.library_export_preview_help()}</p>
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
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
                    {exportSectionLabel(name)}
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
                  aria-invalid={row !== '' && !valid}
                  onChange={(event) => setRow(event.currentTarget.value)}
                />
              </div>
            )}
          </div>
          <p role="status" className="text-muted-foreground">
            {total.rows === 0
              ? m.library_export_preview_empty()
              : m.library_export_section_total({ rows: total.rows, bytes: total.recordBytes })}
          </p>
          {record ? (
            <dl className="min-w-0 divide-y divide-border">
              {Object.entries(record).map(([field, value]) => (
                <div key={field} className="min-w-0 space-y-1 py-2 [overflow-wrap:anywhere]">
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
