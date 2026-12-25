import { choiceGroupClass, choiceItemClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { useFeedBrowsing, setFeedBrowsing } from '../features/feed/browsing';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { m } from '../paraglide/messages.js';
import { useSettingsShell } from './adapters/shell';

export function DisplayPreferences() {
  const browsing = useFeedBrowsing();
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
              value={[browsing]}
              onValueChange={([value]) => {
                if (value === 'continuous' || value === 'pages') setFeedBrowsing(value);
              }}
            >
              <ToggleGroupItem value="continuous" className={choiceItemClass}>
                {m.feed_browsing_continuous()}
              </ToggleGroupItem>
              <ToggleGroupItem value="pages" className={choiceItemClass}>
                {m.feed_browsing_pages()}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      </ContentSectionBody>
    </ContentSection>
  );
}
