import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown, Eye } from 'lucide-react';
import { useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { ReadingTools } from '../../../shell/reading-tools';
import type { ProfileReading } from './adapter';

export const ProfileReadingResponse = ReadingDisclosureScope;

/** Only a failed read needs space on the public page. A focused retry survives its own completion. */
export function ProfileReadingStatus({ reading, locale }: { reading: ProfileReading; locale: string }) {
  const [focused, setFocused] = useState(false);
  const options = { locale: locale as never };
  const loading = reading.state === 'loading';
  const ready = reading.state === 'ready';
  const message = {
    conservative: m.profile_reading_conservative,
    'signed-out': m.profile_reading_signed_out,
    loading: m.profile_reading_loading,
    ready: m.profile_reading_ready,
    unavailable: m.profile_reading_unavailable,
    rejected: m.profile_reading_rejected,
    closed: m.profile_reading_closed,
    preparing: m.profile_reading_preparing,
    retired: m.profile_reading_retired,
  }[reading.state]({}, options);
  const failed =
    !loading && !ready && reading.state !== 'conservative' && (reading.state !== 'signed-out' || !!reading.retry);
  const reload = (inline: boolean) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="ui-control-sm max-w-full text-start whitespace-normal"
      aria-disabled={loading}
      onFocus={inline ? () => setFocused(true) : undefined}
      onBlur={inline ? () => setFocused(false) : undefined}
      onClick={() => {
        if (!loading) reading.retry?.();
      }}
    >
      {m.profile_reading_retry({}, options)}
    </Button>
  );
  return (
    <>
      {(failed || (focused && reading.retry)) && (
        <section data-slot="profile-reading" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <p
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="min-w-0 max-w-prose wrap-anywhere text-muted-foreground"
          >
            {message}
          </p>
          {reading.retry && reload(true)}
        </section>
      )}
      {reading.retry && (
        <ReadingTools>
          <details className="group/reading min-w-0" data-slot="profile-reading-tools">
            <NativeDisclosureSummary className="ui-menu-row">
              <Eye aria-hidden="true" />
              {m.profile_reading_choices({}, options)}
              <ChevronDown aria-hidden="true" className="ms-auto group-open/reading:rotate-180" />
            </NativeDisclosureSummary>
            <div className="ms-3 grid min-w-0 justify-items-start gap-2 border-s px-3 py-2 text-sm">
              <p role="status" aria-live="polite" aria-atomic="true" className="max-w-prose wrap-anywhere">
                {ready ? (
                  <>
                    <span className="block">
                      {[m.settings_spoiler_0_title, m.settings_spoiler_1_title, m.settings_spoiler_2_title][
                        reading.reader.spoilerLevel
                      ]!({}, options)}
                    </span>
                    {reading.reader.suitability === 'blur'
                      ? m.settings_reading_blur({}, options)
                      : m.settings_reading_show({}, options)}
                  </>
                ) : (
                  message
                )}
              </p>
              {reload(false)}
            </div>
          </details>
        </ReadingTools>
      )}
    </>
  );
}
