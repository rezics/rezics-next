import { useState } from 'react';
import { SubjectDestination } from '../subject-destination';

export function ImportTargetById({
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
  const [typed, setTyped] = useState(value ?? '');
  return (
    <SubjectDestination
      disabled={disabled}
      label={label}
      value={typed}
      help={help}
      inputMarker={inputMarker}
      onChange={(id) => {
        setTyped(id);
        onChange(validId.test(id) ? id : null);
      }}
    />
  );
}
