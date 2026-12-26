import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { GlobeIcon, LockKeyholeIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { followAudienceHelp, type RecordAudience } from './record-audience';

export function FollowAudienceChoices({
  locale,
  value,
  select,
  disabled,
  allowPublic = true,
  profileCollections = null,
}: {
  locale: Locale;
  value: RecordAudience;
  select: (value: RecordAudience) => void;
  disabled: boolean;
  allowPublic?: boolean;
  profileCollections?: boolean | null;
}) {
  const options = { locale };
  const labels = {
    private: m.library_visibility_private({}, options),
    public: m.library_visibility_public({}, options),
  };
  const help = followAudienceHelp(locale, profileCollections);
  return (
    <RadioGroup
      className="gap-1"
      aria-label={m.library_follow_visibility({}, options)}
      disabled={disabled}
      value={value}
      onValueChange={(next) => {
        if (next === 'private' || next === 'public') select(next);
      }}
    >
      {(['private', 'public'] as const).map((value) =>
        value === 'public' && !allowPublic ? null : (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-3 hover:bg-muted/60 has-data-checked:bg-muted"
          >
            <RadioGroupItem className="mt-0.5" value={value} />
            <span className="grid gap-1">
              <span className="flex items-center gap-2 font-medium">
                {value === 'private' ? (
                  <LockKeyholeIcon aria-hidden className="size-4" />
                ) : (
                  <GlobeIcon aria-hidden className="size-4" />
                )}
                {labels[value]}
              </span>
              <span className="text-sm text-muted-foreground">{help[value]}</span>
            </span>
          </label>
        ),
      )}
    </RadioGroup>
  );
}
