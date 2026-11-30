import { useId } from 'react';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Switch } from '@rezics/ui/shadcn/switch';
import { m } from '../paraglide/messages.js';
import { setSearchOperatorPreference, useSearchOperatorPreference } from '../search/operator-preference';

export function SearchPreferences() {
  const id = useId();
  const enabled = useSearchOperatorPreference();
  return (
    <ContentSection id="search" aria-labelledby="settings-search-heading" className="scroll-mt-6">
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2 id="settings-search-heading">{m.settings_search_heading()}</h2>
        </ContentSectionTitle>
      </ContentSectionHeader>
      <ContentSectionBody>
        <div className="flex min-h-11 items-center justify-between gap-4 text-sm">
          <label id={`${id}-label`} htmlFor={id}>
            {m.search_text_operators()}
          </label>
          <Switch
            id={id}
            aria-labelledby={`${id}-label`}
            checked={enabled}
            onCheckedChange={setSearchOperatorPreference}
          />
        </div>
      </ContentSectionBody>
    </ContentSection>
  );
}
