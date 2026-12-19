import type { StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { readerHref } from '../../../features/zones/editor/model';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { sessionQuery } from '../../../session/query';
import { PageStory, type PageStoryContext } from '../../page';
import { installRoutedZoneFixture, type RoutedZoneFixture } from './routed-fixture';

/** Give only this preview's recorded owner a token shaped like the native write session. */
export function enableFixtureWriting({ queryClient }: PageStoryContext) {
  const key = sessionQuery.queryKey;
  const update = () => {
    const session = queryClient.getQueryData(key);
    if (session?.state === 'signed-in' && session.csrfToken === 'story-csrf-token') {
      queryClient.setQueryData(key, { ...session, csrfToken: 'zone-settings-fixture0' });
    }
  };
  const stop = queryClient.getQueryCache().subscribe(({ query, type }) => {
    if (type === 'updated' && query.queryKey[0] === key[0]) update();
  });
  update();
  return stop;
}

export function RoutedSettings({ fixture }: { fixture: RoutedZoneFixture }) {
  return (
    <PageStory
      visitor="Signed In"
      path={`/my/zones/${fixture.id}/edit`}
      previewNewTabs
      onReady={enableFixtureWriting}
      prepareFixture={() => installRoutedZoneFixture(fixture)}
    />
  );
}

export function settingsStory(fixture: RoutedZoneFixture): StoryObj {
  return { render: () => <RoutedSettings fixture={fixture} /> };
}

export function savedReaderJourney(
  fixture: RoutedZoneFixture,
  route: string,
  heading: string,
  sample?: RegExp,
): StoryObj {
  return {
    ...settingsStory(fixture),
    globals: { locale: 'en' },
    tags: ['!dev', 'interaction'],
    play: async ({ canvasElement }) => {
      const view = within(canvasElement);
      const preview = await view.findByRole('button', { name: m.zone_editor_preview() });
      await expect(preview).toBeEnabled();
      const shortcuts = within(view.getByRole('navigation', { name: m.rwzonespot_on_this_page() }));
      await userEvent.click(shortcuts.getByRole('button', { name: m.zone_editor_pages() }));
      await expect(view.getByRole('heading', { name: m.zone_editor_pages() })).toHaveFocus();
      await userEvent.click(view.getByText(m.zone_editor_appearance(), { selector: 'summary' }));
      const mode = view.getByRole('combobox', { name: m.zone_editor_header_mode() });
      const nextMode =
        mode.querySelector('option:checked')?.getAttribute('value') === 'replace' ? 'auto-hide' : 'replace';
      await userEvent.selectOptions(mode, nextMode);
      await expect(preview).toBeDisabled();
      await userEvent.click(shortcuts.getByRole('button', { name: m.zone_editor_changes() }));
      await expect(view.getByRole('heading', { name: m.zone_editor_changes() })).toHaveFocus();
      await userEvent.click(view.getByRole('button', { name: m.zone_editor_save() }));
      await view.findByText(m.zone_editor_saved());

      if (route) {
        await userEvent.click(view.getByRole('combobox', { name: m.zone_editor_page() }));
        await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('option', { name: route }));
      }
      await userEvent.click(preview);
      const section = view.getByRole('region', { name: m.zone_editor_preview() });
      await within(section).findAllByRole('heading', { name: heading });
      if (sample) await within(section).findByRole('link', { name: sample });
      const link = within(section).getByRole('link', { name: m.zone_editor_open() });
      await expect(link).toHaveAttribute('href', readerHref(fixture.id, route, getLocale()));
      await userEvent.click(link);
      await view.findAllByRole('heading', { name: heading });
      if (sample) await view.findByRole('link', { name: sample });
      await expect(view.queryByRole('button', { name: m.zone_editor_preview() })).toBeNull();
      await expect(canvasElement.querySelector('[data-shell-header]')).toHaveAttribute(
        'data-zone-header-mode',
        nextMode,
      );
    },
  };
}
