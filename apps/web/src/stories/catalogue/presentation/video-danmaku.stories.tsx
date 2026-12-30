import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { getLocale } from '../../../paraglide/runtime.js';
import { AnonymousSessionContext } from '../../../session/query';
import { DanmakuProvider, type DanmakuComment, type DanmakuLabels } from '../../../video/danmaku';
import { VideoReaderContext, type VideoReader } from '../../../video/sources';
import { VideoView } from '../../../video/view';
import { WatchLayout } from '../../../video/watch-layout';
import { sampleStream } from '../../support/video-stream';

const stream = sampleStream('0192f3a0-6c1e-7b2a-9d4e-000000000004');
const { subjectId, timelineId, durationMs } = stream.source;
const reader: VideoReader = {
  async resolve() {
    return { blocked: false, watch: [], sources: [stream.source], nextCursor: null };
  },
  begin: stream.begin,
  async appearances() {
    return { items: [], nextCursor: null };
  },
};

const copy: Record<string, DanmakuLabels & { note: string }> = {
  en: {
    title: 'Danmaku',
    show: 'Show comments',
    compose: 'Add a timed comment',
    send: 'Send comment',
    position: 'Position',
    color: 'Color',
    positions: { scroll: 'Scroll', top: 'Pin at top', bottom: 'Pin at bottom' },
    colors: { white: 'White', blue: 'Blue', gold: 'Gold', pink: 'Pink' },
    opacity: 'Opacity',
    density: 'Density',
    area: 'Screen area',
    size: 'Text size',
    note: 'Play the video and open Danmaku to add a timed comment. Comments stay in this preview.',
  },
  'zh-Hans': {
    title: '弹幕',
    show: '显示弹幕',
    compose: '在此刻发弹幕',
    send: '发送弹幕',
    position: '弹幕位置',
    color: '弹幕颜色',
    positions: { scroll: '滚动', top: '顶部', bottom: '底部' },
    colors: { white: '白色', blue: '蓝色', gold: '金色', pink: '粉色' },
    opacity: '不透明度',
    density: '密度',
    area: '显示区域',
    size: '字号',
    note: '播放后，点播放器中的弹幕按钮即可发送。弹幕只在本次预览中显示。',
  },
  'zh-Hant': {
    title: '彈幕',
    show: '顯示彈幕',
    compose: '在此刻發彈幕',
    send: '傳送彈幕',
    position: '彈幕位置',
    color: '彈幕顏色',
    positions: { scroll: '捲動', top: '頂部', bottom: '底部' },
    colors: { white: '白色', blue: '藍色', gold: '金色', pink: '粉色' },
    opacity: '不透明度',
    density: '密度',
    area: '顯示區域',
    size: '字體大小',
    note: '播放後，點播放器中的彈幕按鈕即可傳送。彈幕只會顯示在這次預覽中。',
  },
};

const samples = [
  'Watch the timing!',
  '這拍剛剛好',
  'I hear it too',
  'One more time',
  'リズムぴったり',
  'Rewind three seconds',
  '試試兩倍速',
  'Back in sync',
  'Another lap',
  '見えた！',
  'Here we go again',
  '这段好适合循环',
];
const colors = ['white', 'blue', 'gold', 'white', 'pink'] as const;
const fixtures = Array.from({ length: Math.ceil(durationMs / 1900) }, (_, i): DanmakuComment => ({
  text: samples[i % samples.length]!,
  startMs: Math.max(0, i * 1900 - 1600),
  color: colors[i % colors.length]!,
  position: i % 9 === 0 ? 'top' : i % 9 === 5 ? 'bottom' : 'scroll',
}));

function TimedComments() {
  const locale = getLocale();
  const labels = copy[locale] ?? copy.en!;
  const [client] = useState(() => new QueryClient());
  const [comments, setComments] = useState(fixtures);
  return (
    <QueryClientProvider client={client}>
      <AnonymousSessionContext.Provider value={true}>
        <VideoReaderContext.Provider value={reader}>
          <DanmakuProvider
            timelineId={timelineId}
            comments={comments}
            labels={labels}
            send={(comment) => setComments((list) => [...list, comment])}
          >
            <main>
              <WatchLayout className="mx-auto max-w-5xl space-y-4 py-5 sm:px-5">
                <VideoView
                  reference={{ subjectId }}
                  context={PAGE_GLOBAL_CONTEXT}
                  locale={locale}
                  title={stream.source.label}
                  screen
                />
                <div className="space-y-1 px-4 sm:px-0">
                  <h1 className="text-xl font-semibold">{labels.title}</h1>
                  <p className="text-sm text-muted-foreground">{labels.note}</p>
                </div>
              </WatchLayout>
            </main>
          </DanmakuProvider>
        </VideoReaderContext.Provider>
      </AnonymousSessionContext.Provider>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Catalogue/Presentation/Video player',
  component: TimedComments,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TimedComments>;
export default meta;
export const Danmaku: StoryObj<typeof meta> = {};
