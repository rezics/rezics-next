import { mapDefinition, type SubjectMap } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { PreviewImages } from '../../../editor/preview-images';
import { m } from '../../../paraglide/messages.js';
import { ThreadPostReadingBody } from '../../../threads/post-reading-body';
import { MapWorkshop } from '../../../threads/subject-boards/map-workshop';
import { PreviewScope } from '../../../threads/subject-boards/preview-scope';
import { PatternStory } from '../../page';
import { preparedPostReading } from '../post-reading-fixtures';

// Original fictional street plan for this story, served by Storybook at the usual derivative address.
const upload = '0193f000-0000-7000-8000-000000000010';
const town: SubjectMap = {
  title: 'Lantern Bay · The last train',
  upload,
  layers: [
    { key: 'stops', label: 'Stations', color: '#0369a1', icon: 'pin', spoiler: false },
    { key: 'passage', label: 'Night service', color: '#be123c', icon: 'flag', spoiler: false },
    { key: 'district', label: 'Districts', color: '#047857', icon: 'home', spoiler: false },
    { key: 'ending', label: 'Final chapter', color: '#7e22ce', icon: 'person', spoiler: true },
  ],
  markers: [
    {
      key: 'west',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 2672, y: 5350 }],
      label: 'West Hill',
      note: 'Mira boards the last eastbound train at 23:40.',
    },
    {
      key: 'central',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 6190, y: 5063 }],
      label: 'Old Town',
      note: 'Change here for the morning ferry.',
    },
    {
      key: 'east',
      layer: 'stops',
      shape: 'point',
      points: [{ x: 8023, y: 2775 }],
      label: 'Glasshouse',
      note: 'The station clock is seven minutes slow.',
    },
    {
      key: 'route',
      layer: 'passage',
      shape: 'path',
      label: 'Crossing the river',
      points: [
        { x: 850, y: 6570 },
        { x: 2672, y: 5350 },
        { x: 3420, y: 5063 },
        { x: 6190, y: 5063 },
        { x: 6720, y: 4830 },
        { x: 8023, y: 2775 },
        { x: 8750, y: 1625 },
      ],
    },
    {
      key: 'port',
      layer: 'district',
      shape: 'area',
      label: 'Curfew zone',
      note: 'The gates close at midnight.',
      points: [
        { x: 2240, y: 6440 },
        { x: 4200, y: 5750 },
        { x: 4650, y: 5780 },
        { x: 4740, y: 7590 },
        { x: 4490, y: 7900 },
        { x: 2230, y: 7950 },
      ],
    },
    {
      key: 'reunion',
      layer: 'ending',
      shape: 'point',
      label: 'Mira’s reunion',
      points: [{ x: 6190, y: 5063 }],
      note: 'Her brother has been waiting on the other platform.',
    },
  ],
};

function MapStory({ mode }: { mode: 'reading' | 'editing' | 'missing' }) {
  const [map, save] = useState(town);
  const [editing, edit] = useState(mode === 'editing');
  const visit = useMemo(() => {
    const prepared = preparedPostReading(1);
    const image = {
      id: upload,
      containerId: prepared.post.threadId,
      digest: '169a5b8948240996c312be618bfb8fa7dcbef267fa056ee07c955d91c6c9bf43',
      width: 1280,
      height: 800,
      variants: [{ format: 'webp' as const, width: 1280, height: 800 }],
      placeholder: null,
      focalPoint: null,
      credit: null,
    };
    const post = {
      ...prepared.post,
      mediaIds: [upload],
      body: {
        ...prepared.post.body,
        doc: {
          type: 'doc',
          content: [
            {
              type: 'extensionBlock',
              attrs: { id: 'lantern-bay', definition: mapDefinition, version: '1', payload: map, fallback: map.title },
            },
          ],
        },
      },
    };
    const documentMedia = {
      kind: 'ready' as const,
      images: [image],
      documents: [
        {
          pageIndex: 0,
          threadId: post.threadId,
          postId: post.id,
          revisionId: post.revisionId,
          sha256: post.sha256,
          mediaIds: post.mediaIds,
        },
      ],
    };
    return { post, image, documentMedia };
  }, [map]);
  return (
    <PatternStory visitor="Signed Out" path="/en/threads/lantern-bay">
      <main className="mx-auto w-full max-w-4xl space-y-3 px-3 py-6">
        <h1 className="text-xl font-semibold">Where did Mira change trains?</h1>
        <PreviewScope>
          {mode === 'editing' ? (
            <Button type="button" onClick={() => edit(true)}>
              {m.board_preview_edit({ name: m.subject_map_title() })}
            </Button>
          ) : null}
          {editing ? (
            <PreviewImages.Provider value={(id) => (id === upload ? visit.image : null)}>
              <MapWorkshop
                initial={map}
                upload={undefined}
                cancel={() => edit(false)}
                save={(next) => {
                  save(next);
                  edit(false);
                  return true;
                }}
              />
            </PreviewImages.Provider>
          ) : null}
          <ThreadPostReadingBody
            post={visit.post}
            documentMedia={mode === 'missing' ? undefined : visit.documentMedia}
            mentions={{}}
          />
        </PreviewScope>
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Community/Authoring/Interactive map',
  id: 'pages-community-interactive-map',
  component: MapStory,
  parameters: { layout: 'fullscreen' },
  args: { mode: 'reading' },
} satisfies Meta<typeof MapStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LanternBay: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const drawing = within(await canvas.findByRole('region', { name: town.title }));
    const index = within(canvas.getByRole('group', { name: m.subject_map_markers() }));
    await expect(index.queryByText('Mira’s reunion')).toBeNull();
    await userEvent.click(await drawing.findByRole('button', { name: 'Old Town' }));
    await expect(index.getByRole('button', { name: /Old Town/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('checkbox', { name: m.subject_map_visited() }));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.subject_map_hide_visited() }));
    await expect(drawing.queryByRole('button', { name: 'Old Town' })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: /Final chapter/ }));
    await userEvent.click(index.getByRole('button', { name: /Mira’s reunion/ }));
    await expect(drawing.getByRole('button', { name: 'Mira’s reunion' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('button', { name: m.board_discussion_reset() }));
    await expect(index.queryByText('Mira’s reunion')).toBeNull();
  },
};
export const EditDrawing: Story = { args: { mode: 'editing' } };
export const MissingImage: Story = {
  args: { mode: 'missing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /West Hill/ }));
    await expect(canvas.getByText('Mira boards the last eastbound train at 23:40.')).toBeVisible();
    await expect(canvas.queryByRole('img', { name: town.title })).toBeNull();
  },
};
