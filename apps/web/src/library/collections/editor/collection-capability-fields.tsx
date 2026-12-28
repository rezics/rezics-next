import { COLLECTION_CAPABILITIES, type CollectionCapability } from '@rezics/definitions';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../../../paraglide/messages.js';
import { capabilityLabel } from '../collection-capabilities';

export function CollectionCapabilityFields({
  value,
  onChange,
  disabled,
}: {
  value: CollectionCapability[];
  onChange: (value: CollectionCapability[]) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="min-w-0 space-y-1" disabled={disabled}>
      <legend className="text-sm font-medium">{m.collection_capabilities()}</legend>
      <div className="flex flex-wrap gap-x-4">
        {COLLECTION_CAPABILITIES.map((key) => (
          <label key={key} className="ui-touch-target inline-flex items-center gap-2 text-sm">
            <Checkbox
              disabled={disabled}
              checked={value.includes(key)}
              onCheckedChange={(checked) =>
                onChange(
                  COLLECTION_CAPABILITIES.filter((item) => (item === key ? checked === true : value.includes(item))),
                )
              }
            />
            {capabilityLabel(key)}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{m.collection_capabilities_help()}</p>
    </fieldset>
  );
}
