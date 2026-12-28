import { ChoiceField } from '@rezics/ui/choice-field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { FileSearch } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { pageText } from '../pages/reading-values';
import { assetCodeLabel, assetFormatLabel } from './asset-codes';
import { dividedSheet } from './divided-sheet';
import {
  applyAssetDetails,
  fileLimitMiB,
  intakeKinds,
  planAssetDetails,
  readAssetDetails,
  type AssetDetails,
} from './asset-intake';
import type { GenericCreateDescriptor, GenericCreateFact } from './generic-create-facts';

type Props = {
  descriptor: GenericCreateDescriptor;
  facts: GenericCreateFact[];
  locale: string;
  canEdit(): boolean;
  onChange(update: (current: GenericCreateFact[]) => GenericCreateFact[]): void;
};

export function AssetIntake(props: Props) {
  const o = { locale: props.locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const [review, setReview] = useState<{ size: number; details: AssetDetails | 'loading' | 'failed' }>();
  const size = review
    ? m.asset_intake_size(
        {
          bytes: new Intl.NumberFormat(props.locale, { style: 'unit', unit: 'byte', unitDisplay: 'long' }).format(
            review.size,
          ),
          limit: fileLimitMiB,
        },
        o,
      )
    : '';
  const help = m.asset_intake_local({ limit: fileLimitMiB }, o);
  function close() {
    generation.current++;
    setReview(undefined);
  }
  async function inspect(file: File) {
    if (!props.canEdit()) return;
    const id = ++generation.current;
    const size = file.size;
    setReview({ size, details: 'loading' });
    const details = await readAssetDetails(file).catch(() => undefined);
    if (generation.current === id && input.current && props.canEdit())
      setReview({ size, details: details ?? 'failed' });
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="ui-control-lg"
        onClick={() => input.current?.click()}
      >
        <FileSearch aria-hidden />
        {m.asset_intake_choose({}, o)}
      </Button>
      <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">{help}</p>
      <input
        hidden
        ref={input}
        type="file"
        accept=".glb,.png"
        aria-label={m.asset_intake_choose({}, o)}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void inspect(file);
        }}
      />
      <ResponsiveDialog
        title={m.asset_intake_review({}, o)}
        description={help}
        closeLabel={m.catalogue_file_inspection_close({}, o)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-xl"
        open={!!review}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        {review && (
          <div className="min-w-0 space-y-3 text-sm wrap-anywhere sm:space-y-4">
            {typeof review.details === 'string' && <p className="text-muted-foreground tabular-nums">{size}</p>}
            {review.details === 'loading' ? (
              <p role="status">{m.candidate_loading({}, o)}</p>
            ) : review.details === 'failed' ? (
              <p role="alert">{m.asset_intake_failed({}, o)}</p>
            ) : (
              <FileDetails {...props} details={review.details} size={size} close={close} />
            )}
          </div>
        )}
      </ResponsiveDialog>
    </div>
  );
}

function positiveCount(value: string) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
}

function FileDetails({
  descriptor,
  facts,
  locale,
  canEdit,
  onChange,
  details,
  size,
  close,
}: Props & { details: AssetDetails; size: string; close(): void }) {
  const o = { locale: locale as never };
  const id = useId();
  const model = details.mime === 'model/gltf-binary';
  const formats = [details.mime, model ? 'GLB' : 'PNG'];
  const kinds = intakeKinds(descriptor, model);
  const initial = (property: string, options: string[]) => {
    const value = facts.find((fact) => fact.property === property)?.statement.value;
    return options.find((option) => value?.type === 'value' && value.content === option) ?? options[0] ?? '';
  };
  const [kind, setKind] = useState(() => initial('rezics:assetKind', kinds));
  const [format, setFormat] = useState(() => initial('schema:encodingFormat', formats));
  const [version, setVersion] = useState('');
  const [columns, setColumns] = useState('');
  const [rows, setRows] = useState('');
  const hasVersion = facts.some((fact) => fact.property === 'rezics:versionLabel');
  const sprite = kind === 'sprite';
  const grid = sprite && !!(columns || rows);
  const invalid = grid && ![columns, rows].every(positiveCount);
  const measurements = { ...details.measurements };
  if (grid && !invalid) {
    measurements['rezics:spriteColumns'] = columns;
    measurements['rezics:spriteRows'] = rows;
  }
  const cells = grid && !invalid && dividedSheet((property) => measurements[property]);
  const plan = planAssetDetails(
    descriptor,
    facts,
    {
      'rezics:assetKind': kind,
      'schema:encodingFormat': format,
      ...(!hasVersion && version.trim() ? { 'rezics:versionLabel': version.trim() } : {}),
    },
    measurements,
  );
  const label = (property: string) =>
    pageText(descriptor.propertyDefinitions[property]?.labels, locale).text || property;
  const warnings = details.warnings;
  return (
    <>
      <div className="grid min-w-0 grid-cols-2 items-end gap-x-3 gap-y-2 sm:gap-y-3">
        <ChoiceField
          wrap
          label={label('rezics:assetKind')}
          value={kind}
          items={kinds.map((value) => ({ value, label: assetCodeLabel(value, locale) }))}
          disabled={kinds.length < 2}
          onValueChange={setKind}
        />
        {!hasVersion && (
          <Field className="min-w-0">
            <FieldLabel htmlFor={id + 'version'}>{m.asset_intake_version({}, o)}</FieldLabel>
            <Input
              id={id + 'version'}
              autoComplete="off"
              value={version}
              onChange={(event) => setVersion(event.currentTarget.value)}
            />
          </Field>
        )}
        {sprite && (
          <div className="col-span-full space-y-2">
            <p>{m.asset_intake_grid({}, o)}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor={id + 'columns'}>{m.asset_media_cols({}, o)}</FieldLabel>
                <Input
                  id={id + 'columns'}
                  autoComplete="off"
                  inputMode="numeric"
                  value={columns}
                  aria-invalid={(invalid && !positiveCount(columns)) || undefined}
                  onChange={(event) => setColumns(event.currentTarget.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={id + 'rows'}>{m.asset_media_rows({}, o)}</FieldLabel>
                <Input
                  id={id + 'rows'}
                  autoComplete="off"
                  inputMode="numeric"
                  value={rows}
                  aria-invalid={(invalid && !positiveCount(rows)) || undefined}
                  onChange={(event) => setRows(event.currentTarget.value)}
                />
              </Field>
            </div>
            {invalid && (
              <p role="alert" className="text-destructive">
                {m.asset_search_invalid({}, o)}
              </p>
            )}
            {cells && (
              <p role="status">{m.asset_search_cell({ width: cells.cellWidth, height: cells.cellHeight }, o)}</p>
            )}
          </div>
        )}
        <div className="col-span-full space-y-2">
          <ChoiceField
            label={m.asset_search_format({}, o)}
            value={format}
            items={formats.map((value) => ({ value, label: value }))}
            onValueChange={setFormat}
          />
          <p className="text-muted-foreground">{m.asset_intake_exact({}, o)}</p>
        </div>
      </div>
      {!plan && <p role="alert">{m.asset_intake_blocked({}, o)}</p>}
      <div className="space-y-2 border-y py-2 sm:py-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <strong>{assetFormatLabel(details.mime)}</strong>
          <span className="tabular-nums text-muted-foreground">{size}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {Object.entries(details.measurements).map(([property, value]) => (
            <span key={property} className="tabular-nums">
              {label(property)}{' '}
              <strong>
                {value}
                {model ? '' : ' px'}
              </strong>
            </span>
          ))}
        </div>
        <p className="text-muted-foreground">{model ? m.asset_intake_model({}, o) : m.asset_intake_image({}, o)}</p>
        {warnings.size > 0 && (
          <div role="alert" className="space-y-1 border-s-2 border-current ps-3">
            {(warnings.has('outside') || warnings.has('missing')) && <p>{m.asset_intake_outside({}, o)}</p>}
            {warnings.has('unsupported') && <p>{m.asset_intake_unsupported({}, o)}</p>}
            {warnings.has('extension') && <p>{m.asset_intake_extension({}, o)}</p>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="ui-control-lg" onClick={close}>
          {m.action_cancel({}, o)}
        </Button>
        <Button
          type="button"
          className="ui-control-lg"
          disabled={!plan || invalid}
          onClick={() => {
            if (!plan || invalid || !canEdit()) return;
            const next = applyAssetDetails(descriptor, facts, plan);
            onChange((current) =>
              current.length === facts.length && current.every((item, i) => item === facts[i]) ? next : current,
            );
            close();
          }}
        >
          {m.asset_intake_apply({}, o)}
        </Button>
      </div>
    </>
  );
}
