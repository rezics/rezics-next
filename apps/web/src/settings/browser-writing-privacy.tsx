import { useId, useState } from 'react';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Switch } from '@rezics/ui/shadcn/switch';
import {
  setBrowserWritingEnabled,
  useBrowserWritingEnabled,
  setChapterRecovery,
  useChapterPermission,
} from '../editor/browser-writing-preference';
import { m } from '../paraglide/messages.js';

export function BrowserWritingPrivacy() {
  const id = useId();
  const enabled = useBrowserWritingEnabled();
  const chapter = useChapterPermission();
  const [failed, setFailed] = useState(false);
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2>{m.thread_draft_heading()}</h2>
        </ContentSectionTitle>
      </ContentSectionHeader>
      <ContentSectionBody>
        <div className="flex min-h-11 items-center justify-between gap-4">
          <label htmlFor={id} className="min-w-0 font-medium wrap-anywhere">
            {m.thread_draft_autosave()}
          </label>
          <Switch
            id={id}
            aria-describedby={id + '-notice'}
            checked={enabled}
            onCheckedChange={(value) => setFailed(!setBrowserWritingEnabled(value))}
          />
        </div>
        <p id={id + '-notice'} className="text-sm text-muted-foreground">
          {m.thread_draft_privacy()}
        </p>
        <div className="mt-3 flex min-h-11 items-center justify-between gap-4">
          <label htmlFor={id + '-chapter'} className="min-w-0 font-medium wrap-anywhere">
            {m.studio_tab_recover()}
          </label>
          <Switch
            id={id + '-chapter'}
            aria-describedby={id + '-chapter-notice'}
            checked={Boolean(chapter)}
            onCheckedChange={(value) => setFailed(!setChapterRecovery(value))}
          />
        </div>
        <p id={id + '-chapter-notice'} className="text-sm text-muted-foreground">
          {m.studio_tab_privacy()}
        </p>
        {failed && <p role="alert">{m.thread_draft_preference_error()}</p>}
      </ContentSectionBody>
    </ContentSection>
  );
}
