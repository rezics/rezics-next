import { type ReactNode, useRef, useState } from 'react';
import { ChevronDownIcon, GlobeIcon, LockKeyholeIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { m } from '../paraglide/messages.js';
import { audienceLabel, type RecordAudience } from './record-audience';

// The owner read unmounts every row while fetching. A changed record can also leave the filter.
export function useRecordReturn(loading: boolean) {
  const pending = useRef<string | null>(null);
  return {
    remember(id: string) {
      pending.current = id;
    },
    restore(region: HTMLElement | null) {
      if (!region || loading || !pending.current) return;
      const id = pending.current;
      pending.current = null;
      if (document.activeElement !== document.body) return;
      const match = Array.from(region.querySelectorAll<HTMLButtonElement>('button[data-record-id]:enabled')).find(
        (button) => button.dataset.recordId === id,
      );
      (
        region.querySelector<HTMLElement>('[role="alert"] button:enabled, [role="alert"][tabindex]') ??
        match ??
        region.querySelector<HTMLElement>('[role="status"][tabindex]') ??
        region
      ).focus();
    },
  };
}

export function RecordVisibility({
  id,
  title,
  visual,
  detail,
  value,
  disabled,
  onSave,
}: {
  id: string;
  title: string;
  visual?: ReactNode;
  detail: string;
  value: RecordAudience;
  disabled: boolean;
  onSave: (audience: RecordAudience) => void;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(value);
  return (
    <Popover
      open={open && !disabled}
      onOpenChange={(next) => {
        if (next) setChoice(value);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={<Button type="button" className="ui-control" variant="outline" disabled={disabled} />}
        data-record-id={id}
        aria-label={[audienceLabel(value), title, detail, m.saved_manage_audience()].join(' · ')}
      >
        {value === 'private' ? <LockKeyholeIcon aria-hidden /> : <GlobeIcon aria-hidden />}
        {audienceLabel(value)}
        <ChevronDownIcon aria-hidden />
      </PopoverTrigger>
      {open && !disabled && (
        <PopoverContent
          align="end"
          className="w-80 max-w-[calc(100vw-2rem)] max-h-[var(--available-height)] gap-3 overflow-y-auto wrap-anywhere"
        >
          {visual ? (
            <div className="flex items-start gap-3">
              {visual}
              <PopoverTitle className="min-w-0">
                <bdi>{title}</bdi>
                <span className="mt-1 block text-sm font-normal text-muted-foreground">{detail}</span>
              </PopoverTitle>
            </div>
          ) : (
            <PopoverTitle>
              <bdi>{title}</bdi> · {detail}
            </PopoverTitle>
          )}
          <PopoverDescription>{m.library_records_help()}</PopoverDescription>
          <RadioGroup
            aria-label={m.library_record_visibility()}
            value={choice}
            className="flex flex-wrap gap-x-5 gap-y-1"
            onValueChange={(next) => {
              if (next === 'private' || next === 'public') setChoice(next);
            }}
          >
            {(['private', 'public'] as const).map((option) => (
              <label key={option} className="ui-control flex cursor-pointer items-center gap-2 font-medium">
                <RadioGroupItem value={option} />
                {audienceLabel(option)}
              </label>
            ))}
          </RadioGroup>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={choice === value}
              onClick={() => {
                setOpen(false);
                if (choice !== value) onSave(choice);
              }}
            >
              {m.library_subject_save()}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {m.action_cancel()}
            </Button>
          </div>
        </PopoverContent>
      )}
    </Popover>
  );
}
