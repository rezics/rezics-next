import { chooseSelectValue, expectSelectValue } from '../../support/select-option';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { prepareEventPickers } from '../../../kernel/fake/zone-candidates/events/pickers';
import { mathematicsExample } from '../../../kernel/fake/zone-candidates/events/mathematics';
import { indexExample } from '../../../kernel/fake/zone-candidates/events/index-series';
import type { Example } from '../../../kernel/fake/zone-candidates/events/catalogue';
import { zoneEditorFixture } from './zone-editor-fixture';
import { ZoneEditorSession } from '../../../features/zones/editor/model';
import { EditorLoading, ZoneConfigurationEditor } from '../../../features/zones/editor/view';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Zones/Owner Workspace/Configuration Editor',
  id: 'pages-community-zone-configuration',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Edit a local Zone, save it for this visit and preview the resulting page. Storybook uses API fixtures and does not publish changes.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Mode =
  | 'ready'
  | 'timeline'
  | 'dirty'
  | 'conflict'
  | 'missing'
  | 'denied'
  | 'actions'
  | 'source'
  | 'preparing'
  | 'validation'
  | 'saved'
  | 'published'
  | 'read-only'
  | 'validation-long'
  | 'unknown'
  | 'stale-target';

function EditorStory({ mode = 'ready', example }: { mode?: Mode; example?: Example }) {
  const [session] = useState(() => {
    const fixture = zoneEditorFixture('private', example ?? mode === 'timeline', getLocale());
    if (mode === 'missing' || mode === 'denied') {
      fixture.initial.resource = {
        kind: 'failure',
        status: mode === 'missing' ? 404 : 403,
        code: mode === 'missing' ? 'not_found' : 'forbidden',
      };
      fixture.initial.permissions = { configure: false, publish: false, available: true };
    }
    if (mode === 'actions') {
      fixture.mode.actionsStatus = 400;
      fixture.initial.permissions = {
        configure: false,
        publish: false,
        available: false,
        failure: { kind: 'failure', status: 400, code: 'invalid_request' },
      };
    }
    if (mode === 'preparing') fixture.mode.previewStatus = 202;
    if (mode === 'source') {
      fixture.mode.previewStatus = 503;
      fixture.mode.optionsAvailable = false;
      fixture.initial.options.scopes = { kind: 'failure', status: 503, code: 'dependency_unavailable' };
      fixture.initial.options.collections = { kind: 'failure', status: 503, code: 'semantic_not_ready' };
    }
    const transport =
      mode === 'unknown' || mode === 'stale-target'
        ? {
            ...fixture.transport,
            mutate: async () => ({
              kind: 'failure' as const,
              status: mode === 'unknown' ? 502 : 400,
              code: mode === 'unknown' ? 'future_zone_outcome' : 'invalid_request',
              retryAfter: '17',
              ...(mode === 'stale-target'
                ? {
                    errors: [
                      { pointer: '/configuration/pages/1/route', code: 'invalid_format' },
                      { pointer: '/configuration/labels/unknown~1language', code: 'unknown_field' },
                    ],
                  }
                : {}),
            }),
          }
        : fixture.transport;
    const value = new ZoneEditorSession(transport, fixture.initial);
    if (
      ['dirty', 'conflict', 'validation', 'saved', 'read-only', 'validation-long', 'unknown', 'stale-target'].includes(
        mode,
      )
    ) {
      const draft = structuredClone(value.snapshot().draft!);
      draft.configuration.labels.en = mode === 'validation' ? '' : 'My Field Notes';
      if (mode === 'validation-long') {
        draft.configuration.primaryLanguage = 'de';
        draft.configuration.labels.de = '';
        draft.configuration.labels['zh-Hant'] = '';
        draft.configuration.pages.push({
          id: 'f282cdaa-bd4e-48c0-b443-c0729ad11ac1',
          route: 'subjects/guide',
          document: {
            root: { props: {} },
            content: [{ type: 'UnknownBlock', props: { id: 'invalid-block' } }],
          },
        });
        draft.configuration.scope = ['unavailable/filter'];
        draft.mounts = Array(2).fill('0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e88');
      }
      value.edit(draft);
    }
    if (mode === 'conflict') fixture.externalChange();
    return value;
  });
  useEffect(() => {
    if (['conflict', 'validation', 'saved', 'validation-long', 'unknown', 'stale-target'].includes(mode))
      void session.save();
    if (mode === 'source') void session.preview('');
    if (mode === 'published') {
      session.selectVisibility('unlisted');
      void session.publish();
    }
  }, [mode, session]);
  return (
    <PatternStory visitor="Signed In" path="/my/zones/0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11/edit">
      <AppShell>
        <ZoneConfigurationEditor session={session} locale={getLocale()} writeEnabled={mode !== 'read-only'} />
      </AppShell>
    </PatternStory>
  );
}

export const Configuration: Story = { render: () => <EditorStory /> };

export const RetainedPreview: Story = {
  name: 'Finish checking a saved page after preparation',
  render: () => <EditorStory mode="preparing" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.zone_editor_preview() }));
    await view.findByRole('button', { name: m.search_collection_check_stop() });
    await view.findByRole('group', { name: m.zone_editor_preview() }, { timeout: 8000 });
    expect(view.queryByRole('button', { name: m.zone_editor_retry() })).toBeNull();
  },
};

function editTimeline(example: Example): Story {
  return {
    parameters: { admitted: [...defaultStoryAdmissions, 'search', 'search_advanced'] },
    beforeEach: prepareEventPickers,
    render: () => <EditorStory example={example} />,
    play: async ({ canvasElement }) => {
      const view = within(canvasElement);
      const picker = await view.findByRole('combobox', { name: m.zone_editor_page() });
      const routes = ['', ...example.timelines.map((page) => page.route)].sort();
      await chooseSelectValue(picker, String(routes.indexOf('timeline')));
      const source = await view.findByRole('combobox', { name: m.zone_event_source() });
      source.closest('fieldset')?.scrollIntoView({ block: 'start' });
    },
  };
}

export const MathematicsTimeline: Story = {
  name: 'Edit history of mathematics',
  ...editTimeline(mathematicsExample),
};

export const StoryTimeline: Story = {
  name: 'Edit A Certain Magical Index',
  ...editTimeline(indexExample),
};

export const EventTimeline: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Add a Collection timeline to a new page',
  render: () => <EditorStory mode="timeline" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const path = await view.findByLabelText(m.zone_editor_new_route());
    await userEvent.type(path, 'timeline');
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_add() }));
    await userEvent.click(await view.findByRole('button', { name: m.zone_event_add() }));
    const source = () => view.getByRole('combobox', { name: m.zone_event_source() });
    await expectSelectValue(source(), 'scope');
    await expect(view.getByRole('link', { name: m.zone_event_scope() })).toHaveAttribute('href', '#zone-scopes');
    await chooseSelectValue(source(), 'collection');
    await expect(view.getByRole('link', { name: m.zone_event_mount() })).toHaveAttribute('href', '#zone-mounts');
    await userEvent.click(view.getByRole('checkbox', { name: 'Reading list' }));
    await expect(view.queryByRole('link', { name: m.zone_event_mount() })).toBeNull();
    const limit = () => view.getByRole('spinbutton', { name: m.zone_event_limit() });
    await userEvent.clear(limit());
    await userEvent.type(limit(), '7');
    await userEvent.type(view.getByLabelText(m.zone_editor_page_title()), 'Timeline');
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_save() }));
    await view.findByText(m.zone_editor_saved());
    await expectSelectValue(source(), 'collection');
    await expect(limit()).toHaveValue(7);
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_preview() }));
    await view.findByText(m.event_empty(), {}, { timeout: 10_000 });
    await chooseSelectValue(view.getByRole('combobox', { name: m.zone_event_axis() }), 'story');
    await expect(view.getByRole('spinbutton', { name: m.zone_event_max_through() })).toHaveValue(1);
    await expectSelectValue(view.getByRole('combobox', { name: m.zone_event_unit() }), 'episode');
    source().closest('fieldset')?.scrollIntoView({ block: 'start' });
  },
};

export const ConfigureHeaderMode: Story = {
  name: 'Save the Zone sidebar and header behavior',
  render: () => <EditorStory />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByText(m.zone_editor_appearance(), { selector: 'summary' }));
    const mode = await view.findByRole('combobox', { name: m.zone_editor_header_mode() });
    const sidebar = () => view.getByRole('checkbox', { name: m.zone_editor_sidebar() });
    await expect(sidebar()).not.toBeChecked();
    await userEvent.click(sidebar());
    await expectSelectValue(mode, 'replace');
    await chooseSelectValue(mode, 'auto-hide');
    const panels = () => view.getByText(m.zone_panels(), { selector: 'summary' });
    await userEvent.click(panels());
    const side = (name: string) => view.getByRole('combobox', { name });
    await chooseSelectValue(side(m.zone_panel_left()), 'pages');
    await chooseSelectValue(side(m.zone_panel_right()), 'pinned');
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_save() }));
    await view.findByText(m.zone_editor_saved());
    await userEvent.click(view.getByRole('button', { name: m.zone_editor_refresh() }));
    await expectSelectValue(mode, 'auto-hide');
    await expect(sidebar()).toBeChecked();
    if (!panels().closest('details')?.open) await userEvent.click(panels());
    await expectSelectValue(side(m.zone_panel_left()), 'pages');
    await expectSelectValue(side(m.zone_panel_right()), 'pinned');
  },
};

export const Dirty: Story = {
  render: () => <EditorStory mode="dirty" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('button', { name: m.zone_editor_preview() })).toBeDisabled();
    await expect(view.getByRole('button', { name: m.zone_editor_save() })).toBeEnabled();
  },
};
export const Conflict: Story = {
  render: () => <EditorStory mode="conflict" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const reapply = await view.findByRole('button', { name: m.zone_editor_reapply() });
    await userEvent.click(reapply);
    await expect(view.getByRole('button', { name: m.zone_editor_save() })).toBeEnabled();
  },
};
export const Missing: Story = { render: () => <EditorStory mode="missing" /> };
export const Denied: Story = { render: () => <EditorStory mode="denied" /> };
export const ActionsUnavailable: Story = { render: () => <EditorStory mode="actions" /> };
export const SourceUnavailable: Story = { render: () => <EditorStory mode="source" /> };
export const Validation: Story = { render: () => <EditorStory mode="validation" /> };
export const Saved: Story = { render: () => <EditorStory mode="saved" /> };
export const Published: Story = { render: () => <EditorStory mode="published" /> };
export const SignedInReadOnly: Story = {
  render: () => <EditorStory mode="read-only" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('button', { name: m.zone_editor_refresh() })).toBeEnabled();
    await expect(view.getByRole('button', { name: m.zone_editor_save() })).toBeDisabled();
  },
};
export const Loading: Story = {
  render: () => (
    <PatternStory visitor="Signed In">
      <AppShell>
        <EditorLoading />
      </AppShell>
    </PatternStory>
  ),
};

// UNRUN: actual editor states at both supported review widths; contract-shaped API outcomes only.
export const ValidationGerman: Story = {
  globals: { locale: 'de' },
  render: () => <EditorStory mode="validation-long" />,
};

export const ConflictReview: Story = { render: () => <EditorStory mode="conflict" /> };

export const UnknownCode: Story = {
  render: () => <EditorStory mode="unknown" />,
};

export const StaleTarget: Story = {
  render: () => <EditorStory mode="stale-target" />,
};
