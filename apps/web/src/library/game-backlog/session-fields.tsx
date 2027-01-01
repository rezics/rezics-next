import { ChoiceField } from '@rezics/ui/choice-field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';

export function Minutes({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <label className="grid min-w-0 gap-1 font-medium">
      {label}
      <Input
        inputMode="numeric"
        autoComplete="off"
        placeholder="—"
        maxLength={5}
        value={value}
        onChange={(event) => {
          if (/^\d{0,5}$/.test(event.target.value)) change(event.target.value);
        }}
      />
    </label>
  );
}

export function SessionAccess({
  platform,
  value,
  change,
}: {
  platform: string;
  value: string;
  change(value: string): void;
}) {
  return (
    <ChoiceField
      label={m.library_backlog_access()}
      value={value}
      onValueChange={change}
      disabled={!platform}
      wrap
      items={[
        { value: '', label: m.library_backlog_unknown() },
        { value: 'yes', label: m.library_backlog_yes() },
        { value: 'no', label: m.library_backlog_no() },
      ]}
    />
  );
}
