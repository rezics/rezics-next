import { useMemo } from 'react';
import { AlbumTrackReader } from '../../../features/catalogue/album-track-reader/view';
import {
  albumTrackExample,
  exampleAddress,
  type AlbumTrackExample,
} from '../../../features/catalogue/album-track-reader/examples';
import { getLocale } from '../../../paraglide/runtime';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

export function AlbumContentsStory({ scenario = 'admitted' }: { scenario?: AlbumTrackExample }) {
  const locale = getLocale();
  const fixture = useMemo(() => albumTrackExample(scenario, locale), [scenario, locale]);
  return (
    <PatternStory path={`/subjects/${exampleAddress.id}/harbour-sessions`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto min-w-0 max-w-5xl space-y-6">
          <h1 className="text-3xl font-semibold">Harbour sessions</h1>
          <AlbumTrackReader
            {...exampleAddress}
            locale={locale}
            source={fixture}
            reader={null}
            transport={fixture.read}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}
