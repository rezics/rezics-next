import { Button } from '@rezics/ui/shadcn/button';
import { Slider } from '@rezics/ui/shadcn/slider';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import type { SubjectPreviewRecord } from './preview-lookup';

type Role = SubjectPreviewRecord['artwork'][number]['role'];

export function artworkRoleLabels(): Record<Role, string> {
  return {
    avatar: m.board_preview_avatar(),
    cover: m.library_column_cover(),
    icon: m.realm_appearance_icon(),
    logo: m.board_preview_logo(),
    banner: m.realm_appearance_banner(),
    background: m.board_preview_background(),
    gallery: m.board_preview_gallery(),
  };
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value: T | undefined;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap items-center gap-1">
      <span className="me-1 text-xs text-muted-foreground">{label}</span>
      {(Object.keys(options) as T[]).map((k) => (
        <Button
          type="button"
          className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
          key={k}
          size="sm"
          variant={value === k ? 'secondary' : 'ghost'}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
        >
          {options[k]}
        </Button>
      ))}
    </div>
  );
}

export function Range({
  label,
  value,
  min = 0,
  max = 100,
  change,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  change: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span id={id} className="text-xs text-muted-foreground">
        {label}
      </span>
      <Slider
        className="min-w-14 flex-1"
        min={min}
        max={max}
        value={[value]}
        thumbProps={{ 'aria-labelledby': id }}
        onValueChange={(v) => change(Array.isArray(v) ? v[0]! : v)}
      />
      <span className="text-xs tabular-nums">{value}</span>
    </div>
  );
}
