import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { Switch } from '@rezics/ui/shadcn/switch';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useId } from 'react';
import { useFeedBrowsingChoice } from '../features/feed/browsing-choice';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../paraglide/messages.js';
import { useSettingsShell } from './adapters/shell';
import { setAIVisibility, useAIVisibility, type AIDisplayOption } from '../ai/display';

function DisplaySwitch({
  option,
  label,
  notice,
}: {
  option: AIDisplayOption;
  label: string;
  notice?: string | undefined;
}) {
  const id = useId();
  const shown = useAIVisibility(option);
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 text-sm">
      <label id={id + '-label'} htmlFor={id} className="min-w-0 wrap-anywhere">
        {label}
      </label>
      <Switch
        id={id}
        aria-labelledby={id + '-label'}
        aria-describedby={notice}
        checked={shown}
        onCheckedChange={(value) => setAIVisibility(option, value)}
      />
    </div>
  );
}

export function DisplayPreferences({ hostedLabel }: { hostedLabel?: string | undefined }) {
  const { mode, choose } = useFeedBrowsingChoice();
  const { AppearanceControls } = useSettingsShell();
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2 id="settings-display-heading">{m.settings_display_heading()}</h2>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.settings_display_text()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody>
        <div className="space-y-6">
          <AppearanceControls />
          <div className="space-y-3">
            <h3 id="settings-feed-browsing" className="text-sm font-semibold">
              {m.feed_browsing()}
            </h3>
            <ToggleGroup
              aria-labelledby="settings-feed-browsing"
              className={choiceGroupClass}
              spacing={0}
              variant="outline"
              value={[mode]}
              disabled={!choose}
              onValueChange={([value]) => choose?.(value)}
            >
              <ToggleGroupItem value="continuous" className={choiceItemClass}>
                {m.feed_browsing_continuous()}
              </ToggleGroupItem>
              <ToggleGroupItem value="pages" className={choiceItemClass}>
                {m.feed_browsing_pages()}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">{m.settings_display_ai_heading()}</h3>
            <DisplaySwitch
              option="introductions"
              label={m.settings_display_ai_books()}
              notice={hostedLabel ? 'settings-ai-notice' : undefined}
            />
            {hostedLabel && (
              <>
                <DisplaySwitch option="hosted" label={hostedLabel} notice="settings-ai-notice" />
                <p id="settings-ai-notice" className="text-sm text-muted-foreground">
                  {m.settings_display_ai_notice()}
                </p>
              </>
            )}
          </div>
        </div>
      </ContentSectionBody>
    </ContentSection>
  );
}
