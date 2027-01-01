import type { GameText } from '../shared/game-text';
import { desktopCapturer, dialog, type BrowserWindow, type Session, type WebFrameMain } from 'electron';

/** Keep window names and thumbnails in the native picker. Never fall back to the first source or a monitor. */
async function chooseWindow(window: BrowserWindow, t: GameText) {
  const own = window.getMediaSourceId();
  const sources = (
    await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 240, height: 135 } })
  ).filter((source) => source.id !== own && source.id.startsWith('window:'));
  const buttons = [t('Cancel', '取消', '取消'), t('Use this window', '使用此窗口', '使用這個視窗')];
  if (sources.length > 1)
    buttons.push(t('Next window', '下一个窗口', '下一個視窗'), t('Previous window', '上一个窗口', '上一個視窗'));
  let index = 0;
  while (sources.length && !window.isDestroyed()) {
    const source = sources[index]!;
    const { response } = await dialog.showMessageBox(window, {
      type: 'question',
      title: t('Choose one window', '选择一个窗口', '選取一個視窗'),
      message: t(
        'Allow silent capture of this window?',
        '允许采集这个窗口的画面吗？不会采集声音。',
        '允許擷取這個視窗的畫面嗎？不會擷取聲音。',
      ),
      detail:
        t(
          `Window ${index + 1} of ${sources.length}`,
          `第 ${index + 1} 个窗口，共 ${sources.length} 个`,
          `第 ${index + 1} 個視窗，共 ${sources.length} 個`,
        ) + `\n${source.name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').slice(0, 200)}`,
      ...(source.thumbnail.isEmpty() ? {} : { icon: source.thumbnail }),
      buttons,
      defaultId: 0,
      cancelId: 0,
    });
    if (response === 0) return null;
    if (response === 1) return source;
    index = (index + (response === 2 ? 1 : -1) + sources.length) % sources.length;
  }
  return null;
}

export function installWindowPicker(
  session: Session,
  current: () => BrowserWindow | null,
  renderer: string,
  text: () => GameText,
) {
  let picking = false;
  function live(frame: WebFrameMain | null) {
    const window = current();
    return window &&
      !window.isDestroyed() &&
      frame &&
      !frame.isDestroyed() &&
      !frame.detached &&
      frame.url === renderer &&
      frame === window.webContents.mainFrame
      ? window
      : null;
  }
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((view, permission, reply, details) => {
    const window = current();
    if (
      !window ||
      window.isDestroyed() ||
      view !== window.webContents ||
      permission !== 'display-capture' ||
      !details.isMainFrame ||
      details.requestingUrl !== renderer ||
      !('mediaTypes' in details) ||
      details.mediaTypes?.length !== 1 ||
      details.mediaTypes[0] !== 'video'
    )
      return reply(false);
    const frame = view.mainFrame;
    if (!live(frame)) return reply(false);
    // Electron also routes legacy display requests here. Never silently grant persistent access.
    const t = text();
    void dialog
      .showMessageBox(window, {
        title: t('Allow display capture?', '允许采集画面吗？', '允許擷取畫面嗎？'),
        message: t(
          'Allow Library to request silent display video this time?',
          '允许 Library 本次请求采集窗口画面吗？不会采集声音。',
          '允許 Library 這次要求擷取視窗畫面嗎？不會擷取聲音。',
        ),
        buttons: [t('Cancel', '取消', '取消'), t('Allow once', '仅允许一次', '僅允許一次')],
        cancelId: 0,
        defaultId: 0,
      })
      .then(
        ({ response }) => reply(response === 1 && !!live(frame)),
        () => reply(false),
      );
  });
  session.setDisplayMediaRequestHandler((request, reply) => {
    const frame = request.frame;
    const window = live(frame);
    if (picking || !window || !request.userGesture || !request.videoRequested || request.audioRequested)
      return reply(null);
    picking = true;
    void chooseWindow(window, text())
      .then(
        (source) => {
          reply(source && live(frame) === window ? { video: source } : null);
        },
        () => reply(null),
      )
      .finally(() => {
        picking = false;
      });
  });
}
