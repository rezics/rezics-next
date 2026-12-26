import { SubjectDestination } from '../subject-destination';

export function ImportTargetPicker({
  disabled,
  value,
  onChange,
  help,
  label,
  validId,
  inputMarker,
}: {
  disabled: boolean;
  value: string | null;
  onChange: (target: string | null) => void;
  help: string;
  label: string;
  validId: RegExp;
  inputMarker: `data-${string}`;
}) {
  return (
    <SubjectDestination
      disabled={disabled}
      label={label}
      value={value ?? ''}
      help={help}
      inputMarker={inputMarker}
      onChange={(id) => {
        onChange(validId.test(id) ? id : null);
      }}
    />
  );
}
