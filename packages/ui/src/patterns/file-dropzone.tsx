import { Upload } from 'lucide-react';
import { useId, useState, type ComponentProps, type DragEvent, type ReactNode } from 'react';
import { Input } from '../shadcn/input';

function acceptsFile(file: File, accept: string): boolean {
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return accept
    .toLowerCase()
    .split(',')
    .map((type) => type.trim())
    .filter(Boolean)
    .some((type) => {
      if (type.startsWith('.')) return name.endsWith(type);
      if (type.endsWith('/*')) return mime.startsWith(type.slice(0, -1));
      return mime === type;
    });
}

/** Select files with the native picker or drop them into the same field. */
export function FileDropzone({
  help,
  dropErrors,
  accept,
  disabled,
  multiple,
  onChange,
  'aria-describedby': describedBy,
  ...inputProps
}: Omit<ComponentProps<'input'>, 'type' | 'className'> & {
  help: ReactNode;
  dropErrors: { singleFile: ReactNode; unsupportedType: ReactNode };
}) {
  const helpId = useId();
  const errorId = useId();
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<'count' | 'type' | null>(null);

  function drop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setDragging(false);
    if (disabled) return;

    const input = event.currentTarget.querySelector<HTMLInputElement>('input[type=file]');
    const files = event.dataTransfer.files;
    if (!input || !files.length) return;

    let rejected: 'count' | 'type' | null = null;
    if (!multiple && files.length > 1) {
      rejected = 'count';
    } else if (accept && Array.from(files).some((file) => !acceptsFile(file, accept))) {
      rejected = 'type';
    }

    if (rejected) input.value = '';
    else input.files = files;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    setDropError(rejected);
  }

  return (
    <div data-slot="file-dropzone" className="min-w-0 space-y-2">
      <div
        className="flex min-w-0 items-start gap-3 rounded-xl border border-dashed border-input bg-muted/20 p-3 motion-safe:transition-colors data-[dragging]:border-ring data-[dragging]:bg-muted data-[disabled]:opacity-60 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50"
        data-dragging={!disabled && dragging ? '' : undefined}
        data-disabled={disabled ? '' : undefined}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
          if (!disabled) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            setDragging(false);
          }
        }}
        onDrop={drop}
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <Upload aria-hidden="true" className="size-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p id={helpId} className="text-sm text-muted-foreground">
            {help}
          </p>
          <Input
            {...inputProps}
            type="file"
            accept={accept}
            disabled={disabled}
            multiple={multiple}
            aria-describedby={[describedBy, helpId, dropError && errorId].filter(Boolean).join(' ')}
            onChange={(event) => {
              setDropError(null);
              onChange?.(event);
            }}
            className="ui-touch-target h-auto min-h-9 w-full max-w-full cursor-pointer rounded-none border-0 bg-transparent p-0 text-sm focus-visible:ring-0 file:me-2 file:h-8 file:cursor-pointer file:items-center file:rounded-md file:bg-background file:px-2.5 file:text-sm file:ring-1 file:ring-input file:ring-inset"
          />
        </div>
      </div>
      {dropError && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {dropError === 'count' ? dropErrors.singleFile : dropErrors.unsupportedType}
        </p>
      )}
    </div>
  );
}
