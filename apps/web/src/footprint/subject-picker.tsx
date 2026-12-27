import { ProgressPicker, type ProgressPickerSubject } from '../library/activity/progress/progress-picker';

export type { ProgressPickerSubject };

export function FootprintSubjectPicker({
  label,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  value: readonly ProgressPickerSubject[];
  onValueChange: (value: ProgressPickerSubject[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid gap-1">
      <span aria-hidden="true" className="text-sm font-medium">
        {label}
      </span>
      <ProgressPicker label={label} value={value} onValueChange={onValueChange} disabled={disabled} />
    </div>
  );
}
