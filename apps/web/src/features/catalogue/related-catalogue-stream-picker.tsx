import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';

/** The current reader supplies the available relation streams and owns the resulting read. */
export function RelatedCatalogueStreamPicker({
  id,
  label,
  streams,
  selected,
  disabled,
  onSelect,
}: {
  id: string;
  label: string;
  streams: readonly { key: string; label: { text: string }; property: string }[];
  selected?: string | undefined;
  disabled?: boolean;
  onSelect: (stream: string) => void;
}) {
  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={selected || null} disabled={disabled} onValueChange={(stream) => onSelect(stream ?? '')}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {streams.map((stream) => (
              <SelectItem key={stream.key} value={stream.key}>
                {stream.label.text || stream.property}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
