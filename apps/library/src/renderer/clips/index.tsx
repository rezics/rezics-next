import { packGameClip, unpackGameClip, type GameClipNotes, type Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Bookmark, CircleStop, FileVideo, Monitor, Scissors } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useGameText } from '../game-text';
import { requestVideoWindow, WindowCaptureBusy } from '../window-capture';
import { recordWindows, type Recording } from './capture';
import type { Selection } from './edit';

type Source = Recording & { duration: number; notes?: GameClipNotes };
const seconds = (n: number) => Number(n.toFixed(3));
function useLocalFile(file: Blob) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const src = URL.createObjectURL(file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [file]);
  return url;
}
function save(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function ExportClip({
  file,
  instance,
  notes,
  back,
}: {
  file: Blob;
  instance: Instance;
  notes?: GameClipNotes;
  back: () => void;
}) {
  const t = useGameText();
  const src = useLocalFile(file);
  const [error, fail] = useState(false);
  const [saved, sent] = useState(false);
  const [reviewed, review] = useState(false);
  const version = notes?.version ?? instance.openSource?.version ?? instance.minecraft?.version ?? '';
  const game = notes?.game ?? instance.name;
  const release = notes ?? instance.openSource;
  const subjectId = notes?.subjectId ?? instance.subjectId;
  return (
    <section className="grid min-w-0 gap-4">
      <h3 className="font-medium">{t('Check the silent clip', '检查无声片段', '檢查無聲片段')}</h3>
      <video
        className="max-h-80 w-full rounded-md bg-black"
        src={src}
        controls
        muted
        playsInline
        aria-label={t('Rendered clip', '导出的片段预览', '匯出片段預覽')}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={back}>
          {t('Adjust cut', '调整裁剪', '調整剪輯')}
        </Button>
        <Button variant="outline" onClick={() => save(file, 'clip.webm')}>
          {t('Save video only', '仅保存视频', '只儲存影片')}
        </Button>
      </div>
      <form
        className="grid min-w-0 gap-3 border-t pt-4"
        onChange={() => {
          sent(false);
          fail(false);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const field = (name: string) => String(form.get(name) ?? '').trim();
          const exact = form.has('exact');
          try {
            const bundle = packGameClip(
              {
                game: field('game'),
                version: field('version'),
                guideStep: field('step'),
                spoiler: form.has('spoiler'),
                subjectId: exact ? (subjectId ?? '') : '',
                packageId: exact ? (release?.packageId ?? '') : '',
                releaseId: exact ? (release?.releaseId ?? '') : '',
              },
              file,
            );
            save(bundle, 'clip.rezclip');
            sent(true);
          } catch {
            fail(true);
          }
        }}
      >
        <h3 className="font-medium">{t('Prepare for Studio', '准备导入 Studio', '準備匯入 Studio')}</h3>
        <p className="text-sm text-muted-foreground">
          {t(
            'Save a local copy with notes. Studio opens it privately. Only a separate transfer can send video.',
            '片段和备注会保存在本机。导入 Studio 后仍为私密草稿，只有手动开始传输才会发送视频。',
            '片段和備註會儲存在本機。匯入 Studio 後仍為私人草稿，只有手動開始傳輸才會傳送影片。',
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('Game', '游戏', '遊戲')}
            <Input required maxLength={200} name="game" defaultValue={game} />
          </label>
          <label>
            {t('Version or build', '版本或构建号', '版本或建置編號')}
            <Input required maxLength={200} name="version" defaultValue={version} />
          </label>
        </div>
        {(subjectId || release?.releaseId) && (
          <label className="wrap-anywhere">
            <input type="checkbox" name="exact" /> {t('Include these identifiers', '包含以下标识', '包含下列識別碼')}
            {subjectId && (
              <span className="block">
                {t('Subject ·', '条目 ·', '條目 ·')} <bdi>{subjectId}</bdi>
              </span>
            )}
            {release?.releaseId && (
              <span className="block">
                {t('Package ·', '软件包 ·', '套件 ·')} <bdi>{release.packageId}</bdi> ·{' '}
                {t('Release ·', '发行版 ·', '發行版 ·')} <bdi>{release.releaseId}</bdi>
              </span>
            )}
          </label>
        )}
        <label>
          {t('Guide and step (optional)', '攻略和步骤（选填）', '攻略和步驟（選填）')}
          <Input
            maxLength={500}
            name="step"
            defaultValue={notes?.guideStep}
            placeholder={t(
              'Harbor route · Step 4 · Board the last ferry',
              '港口路线 · 第 4 步 · 登上末班渡轮',
              '港口路線 · 第 4 步 · 搭上末班渡輪',
            )}
          />
        </label>
        <label>
          <input type="checkbox" name="spoiler" defaultChecked={notes?.spoiler ?? true} />{' '}
          {t('Contains spoilers', '含剧透', '含劇透')}
        </label>
        <label>
          <input type="checkbox" required checked={reviewed} onChange={(e) => review(e.target.checked)} />{' '}
          {t(
            'I checked the clip for private information.',
            '我已检查片段中是否包含隐私信息。',
            '我已檢查片段中是否包含私人資訊。',
          )}
        </label>
        <Button className="justify-self-start" type="submit" disabled={!reviewed}>
          {t('Save Studio clip', '保存 Studio 片段', '儲存 Studio 片段')}
        </Button>
        {error && (
          <p role="alert">
            {t('Check the game, version and notes.', '请检查游戏、版本和备注。', '請檢查遊戲、版本和備註。')}
          </p>
        )}
        {saved && (
          <p role="status">
            {t(
              'In Studio, open a private video draft and choose the saved .rezclip file. Nothing has been uploaded.',
              '在 Studio 中打开私密视频草稿，选择保存的 .rezclip 文件。当前没有上传任何内容。',
              '在 Studio 開啟私人影片草稿，選取已儲存的 .rezclip 檔案。目前未上傳任何內容。',
            )}
          </p>
        )}
      </form>
    </section>
  );
}

function EditClip({ source, instance, discard }: { source: Source; instance: Instance; discard: () => void }) {
  const t = useGameText();
  const file = useLocalFile(source.file);
  const ref = useRef<HTMLVideoElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  const { duration } = source;
  const [start, from] = useState(seconds(Math.max(0, duration - 15)));
  const [end, to] = useState(duration);
  const [masked, mask] = useState(false);
  const [box, setBox] = useState({ left: 0, top: 0, width: 35, height: 20 });
  const [percent, progress] = useState<number>();
  const [result, ready] = useState<Blob>();
  const [error, fail] = useState(false);
  const busy = percent !== undefined;
  const selection: Selection = { start, end, ...box, ...(!masked && { width: 0, height: 0 }) };
  const length = seconds(end - start);
  const change = (a: number, b: number) => {
    from(a);
    to(b);
    fail(false);
    if (ref.current && Number.isFinite(a) && a >= 0 && a < duration) {
      ref.current.pause();
      ref.current.currentTime = a;
    }
  };
  const preview = async () => {
    const controller = new AbortController();
    job.current = controller;
    fail(false);
    progress(0);
    try {
      const { renderClip } = await import('./edit');
      const clip = await renderClip(source.file, selection, controller.signal, progress);
      if (!controller.signal.aborted) ready(clip);
    } catch {
      if (!controller.signal.aborted) fail(true);
    } finally {
      if (job.current === controller) {
        job.current = null;
        progress(undefined);
      }
    }
  };
  if (result)
    return (
      <ExportClip
        file={result}
        instance={instance}
        {...(source.notes && { notes: source.notes })}
        back={() => ready(undefined)}
      />
    );
  return (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
      <div className="grid min-w-0 gap-2">
        <div className="relative overflow-hidden rounded-md bg-black">
          <video
            className="block w-full"
            src={file}
            ref={ref}
            controls
            muted
            playsInline
            disablePictureInPicture
            controlsList="nodownload nofullscreen"
            aria-label={t('Local recording', '本地录像', '本機錄影')}
            onLoadedMetadata={(e) => {
              e.currentTarget.currentTime = start;
            }}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (!v.paused && v.currentTime >= end) v.pause();
            }}
          />
          {masked && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <rect fill="black" x={box.left} y={box.top} width={box.width} height={box.height} />
            </svg>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {t(
            `Original recording · ${duration.toFixed(2)} s. Check the rendered clip before saving.`,
            `原始录像 · ${duration.toFixed(2)} 秒。请在保存前检查生成的片段。`,
            `原始錄影 · ${duration.toFixed(2)} 秒。請在儲存前檢查產生的片段。`,
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !Number.isFinite(start)}
            onClick={() => {
              const v = ref.current;
              if (v) {
                v.currentTime = start;
                void v.play().catch(() => fail(true));
              }
            }}
          >
            {t('Play selection', '播放所选片段', '播放選取片段')}
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={discard}>
            {t('Discard and start over', '放弃并重新开始', '捨棄並重新開始')}
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 gap-3">
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <legend className="mb-2 font-medium">
            {t('Trim up to 15 seconds', '裁剪片段，最长 15 秒', '剪輯片段，最長 15 秒')}
          </legend>
          <div className="flex flex-wrap gap-2">
            {[...source.marks, duration].map((mark, index) => (
              <Button
                key={index}
                variant="outline"
                size="sm"
                onClick={() => {
                  const b = seconds(Math.min(duration, Math.max(mark, 15)));
                  change(seconds(Math.max(0, b - 15)), b);
                }}
              >
                {mark === duration ? (
                  t('Last 15 s', '最后 15 秒', '最後 15 秒')
                ) : (
                  <>
                    <Bookmark />
                    {mark.toFixed(1)}
                    {t(' s', ' 秒', ' 秒')}
                  </>
                )}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label>
              {t('Start (s)', '开始（秒）', '開始（秒）')}
              <Input
                type="number"
                min={0}
                max={duration}
                step="0.001"
                value={Number.isFinite(start) ? start : ''}
                onChange={(e) => change(e.target.valueAsNumber, end)}
              />
            </label>
            <label>
              {t('End (s)', '结束（秒）', '結束（秒）')}
              <Input
                type="number"
                min={0}
                max={duration}
                step="0.001"
                value={Number.isFinite(end) ? end : ''}
                onChange={(e) => change(start, e.target.valueAsNumber)}
              />
            </label>
          </div>
          <label>
            <input type="checkbox" checked={masked} onChange={(e) => mask(e.target.checked)} />{' '}
            {t('Cover private details', '遮挡隐私信息', '遮住私人資訊')}
          </label>
          {masked &&
            (['left', 'top', 'width', 'height'] as const).map((key) => {
              const other = ({ left: 'width', top: 'height', width: 'left', height: 'top' } as const)[key];
              return (
                <label key={key} className="grid grid-cols-[5rem_minmax(0,1fr)_3rem] items-center gap-2">
                  {
                    {
                      left: t('Left', '左侧距离', '左側距離'),
                      top: t('Top', '顶部距离', '頂部距離'),
                      width: t('Width', '宽度', '寬度'),
                      height: t('Height', '高度', '高度'),
                    }[key]
                  }
                  <input
                    type="range"
                    min={key === 'left' || key === 'top' ? 0 : 1}
                    max={100 - box[other]}
                    value={box[key]}
                    onChange={(e) => setBox({ ...box, [key]: e.target.valueAsNumber })}
                  />
                  <span className="text-end tabular-nums">{box[key]}%</span>
                </label>
              );
            })}
          <Button
            disabled={!(length >= 0.25 && length <= 15 && start >= 0 && end <= duration)}
            onClick={() => void preview()}
          >
            <Scissors />
            {t('Preview silent clip', '预览无声片段', '預覽無聲片段')}
            {Number.isFinite(length) ? ' · ' + length + t(' s', ' 秒', ' 秒') : ''}
          </Button>
          {!(length >= 0.25 && length <= 15 && start >= 0 && end <= duration) && (
            <p role="alert">
              {t(
                'Select 0.25 to 15 seconds within this recording.',
                '请在录像范围内选择 0.25 至 15 秒。',
                '請在錄影範圍內選取 0.25 到 15 秒。',
              )}
            </p>
          )}
        </fieldset>
        {busy && (
          <div className="flex items-center gap-2">
            <progress aria-label={t('Rendering', '正在生成片段', '正在產生片段')} value={percent} max={100} />
            <Button variant="ghost" onClick={() => job.current?.abort()}>
              {t('Cancel', '取消', '取消')}
            </Button>
          </div>
        )}
        {error && (
          <p role="alert">
            {t(
              'Could not render this selection. Try a different time range or recording.',
              '无法生成片段。请更改时间范围或选择其他录像。',
              '無法產生片段。請變更時間範圍或選取其他錄影。',
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export function LocalClips({ instance, pick }: { instance: Instance; pick?: () => Promise<MediaStream> }) {
  const t = useGameText();
  const [state, set] = useState<'busy-remote' | 'busy-clips' | 'idle' | 'waiting' | 'recording' | 'reading' | 'failed'>(
    'idle',
  );
  const [count, marks] = useState(0);
  const [source, edit] = useState<Source>();
  const sourceFile = useRef<HTMLInputElement>(null);
  const session = useRef<ReturnType<typeof recordWindows> | null>(null);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      session.current?.stop(false);
    };
  }, []);
  const failed = () => {
    if (active.current) set('failed');
  };
  const read = async (recording: Recording | null) => {
    session.current = null;
    if (!active.current) return;
    if (!recording) return failed();
    set('reading');
    try {
      const { file } = recording;
      const bundle = file instanceof File && /\.rezclip$/iu.test(file.name) ? await unpackGameClip(file) : null;
      const video = await (await import('./edit')).inspectClip(bundle?.video ?? file, !(file instanceof File));
      if (active.current) {
        edit({ ...video, marks: recording.marks, ...(bundle && { notes: bundle.metadata }) });
        set('idle');
      }
    } catch {
      failed();
    }
  };
  const record = async () => {
    set('waiting');
    marks(0);
    try {
      const stream = await requestVideoWindow('clips', pick);
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      set('recording');
      session.current = recordWindows(stream, (take) => void read(take));
    } catch (error) {
      if (active.current && error instanceof WindowCaptureBusy)
        set(error.active === 'remote' ? 'busy-remote' : 'busy-clips');
      else failed();
    }
  };
  return (
    <section aria-label={t('Local clips', '本地片段', '本機片段')} className="grid min-w-0 gap-4 py-4">
      <header className="grid gap-1">
        <h2>{t('Local clips', '本地片段', '本機片段')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'No audio. Leaving Clips stops recording and discards unsaved edits. Saved files stay on this device.',
            '不录制声音。离开片段页面会停止录制并丢弃未保存的编辑。已保存的文件仅留在本机。',
            '不錄製聲音。離開片段頁面會停止錄製並捨棄未儲存的編輯。已儲存的檔案只留在本機。',
          )}
        </p>
      </header>
      {source ? (
        <EditClip source={source} instance={instance} discard={() => edit(undefined)} />
      ) : state === 'recording' ? (
        <>
          <p role="status">
            {t(
              `Recording one window · rolling 15–30 s · ${count} marks made`,
              `正在录制一个窗口 · 循环保留 15 至 30 秒 · 已标记 ${count} 次`,
              `正在錄製一個視窗 · 循環保留 15 到 30 秒 · 已標記 ${count} 次`,
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                set('reading');
                session.current?.stop();
              }}
            >
              <CircleStop />
              {t('Stop and edit', '停止并编辑', '停止並編輯')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                session.current?.mark();
                marks((c) => c + 1);
              }}
            >
              <Bookmark />
              {t('Mark moment', '标记此刻', '標記此刻')}
            </Button>
          </div>
        </>
      ) : state === 'reading' || state === 'waiting' ? (
        <p role="status">
          {state === 'reading'
            ? t('Reading local recording…', '正在读取本地录像…', '正在讀取本機錄影…')
            : t('Choose a window in the picker.', '请在弹出的对话框中选择窗口。', '請在對話框中選取視窗。')}
        </p>
      ) : (
        <>
          <p>
            {t(
              'Choose a window you have permission to record. The rolling buffer keeps the most recent 15–30 seconds and up to 32 marks.',
              '请选择有权录制的窗口。循环录制保留最近 15 至 30 秒的画面和最多 32 个标记。',
              '請選取有權錄製的視窗。循環錄影保留最近 15 到 30 秒的畫面和最多 32 個標記。',
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void record()}>
              <Monitor />
              {t('Choose window to record', '选择录制窗口', '選取錄製視窗')}
            </Button>
            <Button variant="outline" className="ui-control" onClick={() => sourceFile.current?.click()}>
              <FileVideo />
              {t('Open a local video or Studio clip', '打开本地视频或 Studio 片段', '開啟本機影片或 Studio 片段')}
            </Button>
            <input
              ref={sourceFile}
              hidden
              type="file"
              accept=".webm,.mp4,.rezclip"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void read({ file, marks: [] });
              }}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            {t(
              'WebM or MP4 · up to 4K, 256 MiB and one hour',
              'WebM 或 MP4 · 最高 4K，最大 256 MiB，最长 1 小时',
              'WebM 或 MP4 · 最高 4K，最大 256 MiB，最長 1 小時',
            )}
          </p>
          {state === 'busy-remote' && (
            <p role="alert">
              {t(
                'Remote play is using the window picker or sharing a window. Stop sharing or cancel pairing before recording.',
                '远程游玩正在选择或共享窗口。请先停止共享或取消配对，再录制片段。',
                '遠端遊玩正在選取或分享視窗。請先停止分享或取消配對，再錄製片段。',
              )}
            </p>
          )}
          {state === 'busy-clips' && (
            <p role="alert">
              {t(
                'Finish the open window selection or recording before starting another.',
                '请先完成当前窗口选择或录制。',
                '請先完成目前的視窗選擇或錄製。',
              )}
            </p>
          )}
          {state === 'failed' && (
            <p role="alert">
              {t(
                'Capture was canceled or unavailable, or the video could not be read. Choose a window again or open a supported file.',
                '录制已取消、无法录制或视频无法读取。请重新选择窗口或打开支持的文件。',
                '錄製已取消、無法錄製或無法讀取影片。請重新選取視窗或開啟支援的檔案。',
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
