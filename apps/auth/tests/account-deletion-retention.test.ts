import { afterAll, expect, test } from 'bun:test';
import en from '../messages/en.json';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';
import { createFakeAuthState, startFakeAuth, type FakeAuthRequest } from '../scripts/fake-auth';

const app = join(import.meta.dir, '..');
const timeout = 300_000;
const session = 'account-operation-session';
const calls: FakeAuthRequest[] = [];
const state = createFakeAuthState({
  sessionClientId: AUTH_PAGE_OPERATION_CLIENT_ID,
  sessionScopes: [...AUTH_PAGE_OPERATION_SCOPES.delete],
});
const fake = startFakeAuth({ state, onRequest: (request) => calls.push(request) });

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

let child: ChildProcess | undefined;
let started: Promise<string> | undefined;
let browser: Browser | undefined;
let issuerOrigin = '';
let serverOutput = '';

function site(privacyContact: string | null = 'mailto:privacy@example.test'): Promise<string> {
  started ??= (async () => {
    const port = await freePort();
    serverOutput = '';
    const keep = (chunk: Buffer) => {
      serverOutput = (serverOutput + chunk.toString()).slice(-8000);
    };
    const env = {
      ...process.env,
      AUTH_ORIGIN: fake.url.origin,
      AUTH_SECURITY_SCOPE_CONFIGURATION: 'native-no-catalogue',
    };
    delete env.PRIVACY_CONTACT_URL;
    if (privacyContact !== null) env.PRIVACY_CONTACT_URL = privacyContact;
    child = spawn('bun', ['run', 'dev', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: app,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
    });
    let startError: Error | undefined;
    child.on('error', (error) => (startError = error));
    child.stdout!.on('data', keep);
    child.stderr!.on('data', keep);
    const origin = `http://127.0.0.1:${port}`;
    issuerOrigin = origin;
    const deadline = Date.now() + 150_000;
    for (;;) {
      if (startError) throw startError;
      if (child.exitCode !== null) throw new Error(`dev server exited with ${child.exitCode}:\n${serverOutput}`);
      try {
        const response = await fetch(`${origin}/login`, { signal: AbortSignal.timeout(60_000) });
        if (response.status === 200) return origin;
      } catch {}
      if (Date.now() > deadline) throw new Error(`dev server did not serve /login in time:\n${serverOutput}`);
      await Bun.sleep(500);
    }
  })();
  return started;
}

async function stopSite() {
  if (child?.pid && child.exitCode === null) {
    const stopped = new Promise<void>((resolve) => child!.once('exit', () => resolve()));
    process.kill(-child.pid, 'SIGTERM');
    await stopped;
  }
  child = undefined;
  started = undefined;
}

async function open(
  path: string,
  options: BrowserContextOptions = {},
  withSessionCookie = true,
): Promise<{ page: Page; origin: string }> {
  const origin = await site();
  browser ??= await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    reducedMotion: 'reduce',
    locale: 'en',
    ...options,
    javaScriptEnabled: true,
  });
  if (withSessionCookie)
    await context.addCookies([
      { name: 'auth_session', value: session, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' },
    ]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  try {
    const response = await page.goto(`${origin}${path}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
    expect(response?.status(), `the documented dev server serves ${path}`).toBe(200);
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
    return { page, origin };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function contactHref(page: Page, contact: string) {
  const link = page.getByRole('link', { name: contact, exact: true });
  await link.waitFor({ state: 'visible' });
  return link.getAttribute('href');
}

async function followPrivacyEntry(page: Page, origin: string, entry: '/login' | '/') {
  const response = await page.goto(origin + entry, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  if (entry === '/login') {
    await page.getByRole('textbox', { name: 'Email', exact: true }).waitFor({ state: 'visible' });
  }
  const link = page.getByRole('link', { name: 'Privacy contact', exact: true });
  await link.waitFor({ state: 'visible' });
  expect(await link.getAttribute('href')).toBe('/privacy-contact');
  await Promise.all([page.waitForURL(origin + '/privacy-contact'), link.click()]);
}

async function readPublicPrivacyContact(contact: string) {
  const before = calls.length;
  const { page, origin } = await open('/privacy-contact', {}, false);
  try {
    expect(page.url()).toBe(origin + '/privacy-contact');
    const href = await contactHref(page, contact);
    expect(href).toBe(contact);
    expect(calls.slice(before)).toEqual([]);

    for (const entry of ['/login', '/'] as const) {
      await followPrivacyEntry(page, origin, entry);
      expect(await contactHref(page, contact)).toBe(href);
    }
    expect(calls.slice(before).filter((call) => call.url.startsWith('/account-operations/'))).toEqual([]);
    return href;
  } finally {
    await page.context().close();
  }
}

const confirmations = {
  en: ['delete my account', 'Type “delete my account” to confirm.', 'Deletion is final and cannot be undone.'],
  de: [
    'mein Konto löschen',
    'Gib zur Bestätigung „mein Konto löschen“ ein.',
    'Die Löschung ist endgültig und kann nicht rückgängig gemacht werden.',
  ],
  es: [
    'eliminar mi cuenta',
    'Escribe «eliminar mi cuenta» para confirmar.',
    'La eliminación es definitiva y no se puede deshacer.',
  ],
  fr: [
    'supprimer mon compte',
    'Saisissez « supprimer mon compte » pour confirmer.',
    'La suppression est définitive et irréversible.',
  ],
  ja: [
    'アカウントを削除',
    '確認のため「アカウントを削除」と入力してください。',
    'アカウントの削除は確定後に取り消せません。',
  ],
  ko: ['내 계정 삭제', '확인하려면 “내 계정 삭제”를 입력하세요.', '계정을 삭제하면 되돌릴 수 없습니다.'],
  'zh-Hans': ['删除我的账户', '请输入“删除我的账户”以确认。', '账户一经删除便无法恢复。'],
  'zh-Hant': ['刪除我的帳號', '請輸入「刪除我的帳號」以確認。', '帳號一經刪除便無法復原。'],
} as const;

const copy = {
  en: {
    erased: 'Erased',
    erasedItems: [
      'Your profile, name, handle and avatar.',
      'Your whole library: shelf entries, reading progress and history, copies and follows.',
      'Your private, unlisted and deleted Collections.',
      'Reading logs you explicitly published.',
    ],
    retained: 'Stays, without your name',
    retainedItems: ['Your public Collections as they are now, with their current notes.', 'Your posts and reviews.'],
    attribution:
      'These stay attributed to “Deleted account”. No one can edit them, and no replacement curator is assigned.',
    prepare: 'If you do not want something to stay, make the Collection private or delete the post first.',
    privacy: 'To get a copy of your data, before or after deletion, contact mailto:privacy@example.test.',
  },
  de: {
    erased: 'Wird gelöscht',
    erasedItems: [
      'Dein Profil, Name, Benutzername und Avatar.',
      'Deine gesamte Bibliothek: Regaleinträge, Lesefortschritt und Leseverlauf, Exemplare und gefolgte Inhalte.',
      'Deine privaten, nicht gelisteten und gelöschten Sammlungen.',
      'Leseprotokolle, die du ausdrücklich veröffentlicht hast.',
    ],
    retained: 'Bleibt ohne deinen Namen erhalten',
    retainedItems: [
      'Deine öffentlichen Sammlungen im jetzigen Zustand mit ihren aktuellen Notizen.',
      'Deine Beiträge und Rezensionen.',
    ],
    attribution:
      'Diese bleiben „Gelöschtes Konto“ zugeordnet. Niemand kann sie bearbeiten, und es wird kein Ersatzkurator zugewiesen.',
    prepare: 'Wenn etwas nicht erhalten bleiben soll, stelle die Sammlung vorher auf privat oder lösche den Beitrag.',
    privacy: 'Für eine Kopie deiner Daten, vor oder nach der Löschung, wende dich an mailto:privacy@example.test.',
  },
  es: {
    erased: 'Se elimina',
    erasedItems: [
      'Tu perfil, nombre, nombre de usuario y avatar.',
      'Toda tu biblioteca: entradas de estantería, progreso e historial de lectura, ejemplares y seguimientos.',
      'Tus colecciones privadas, no listadas y eliminadas.',
      'Los registros de lectura que publicaste expresamente.',
    ],
    retained: 'Se conserva, sin tu nombre',
    retainedItems: [
      'Tus colecciones públicas tal como están ahora, con sus notas actuales.',
      'Tus publicaciones y reseñas.',
    ],
    attribution: 'Siguen a nombre de «Cuenta eliminada». Nadie puede editarlos y no se asigna un curador sustituto.',
    prepare: 'Si no quieres que algo se conserve, haz privada la colección o elimina la publicación primero.',
    privacy:
      'Para obtener una copia de tus datos, antes o después de eliminar la cuenta, contacta con mailto:privacy@example.test.',
  },
  fr: {
    erased: 'Ce qui est effacé',
    erasedItems: [
      'Votre profil, votre nom, votre identifiant et votre avatar.',
      'Toute votre bibliothèque : entrées sur les étagères, progression et historique de lecture, exemplaires et suivis.',
      'Vos collections privées, non répertoriées et supprimées.',
      'Les journaux de lecture que vous avez expressément publiés.',
    ],
    retained: 'Ce qui reste, sans votre nom',
    retainedItems: [
      'Vos collections publiques dans leur état actuel, avec leurs notes actuelles.',
      'Vos publications et vos critiques.',
    ],
    attribution:
      'Ces éléments restent attribués à « Compte supprimé ». Personne ne peut les modifier, et aucun responsable de remplacement n’est désigné.',
    prepare:
      'Si vous ne voulez pas conserver un contenu, rendez la collection privée ou supprimez la publication au préalable.',
    privacy:
      'Pour obtenir une copie de vos données, avant ou après la suppression, contactez mailto:privacy@example.test.',
  },
  ja: {
    erased: '削除されるもの',
    erasedItems: [
      'プロフィール、名前、ハンドル、アバター。',
      'ライブラリ全体：本棚の登録、読書の進捗と履歴、所蔵本、フォロー。',
      '非公開、限定公開、削除済みのコレクション。',
      '自分の意思で公開した読書記録。',
    ],
    retained: '名前を伏せて残るもの',
    retainedItems: ['公開コレクションとその現在のメモ。今の状態のまま残ります。', '投稿とレビュー。'],
    attribution:
      'これらは「削除されたアカウント」によるものとして残ります。誰も編集できず、代わりの管理者は割り当てられません。',
    prepare: '残したくないものがある場合は、先にコレクションを非公開にするか、投稿を削除してください。',
    privacy:
      '削除の前後を問わず、データのコピーをご希望の場合は、プライバシー窓口 mailto:privacy@example.test にご連絡ください。',
  },
  ko: {
    erased: '삭제되는 항목',
    erasedItems: [
      '프로필, 이름, 핸들, 아바타.',
      '서재 전체: 책장 항목, 독서 진행 상황과 기록, 소장본, 팔로우.',
      '비공개, 미등록, 삭제된 컬렉션.',
      '직접 공개한 독서 일지.',
    ],
    retained: '이름 없이 남는 항목',
    retainedItems: ['현재 메모를 포함한 공개 컬렉션이 지금 상태 그대로 남습니다.', '게시물과 리뷰.'],
    attribution:
      '이것들은 “삭제된 계정”의 것으로 남습니다. 누구도 수정할 수 없으며, 대신 관리할 사람은 지정되지 않습니다.',
    prepare: '남기고 싶지 않은 항목이 있다면 먼저 컬렉션을 비공개로 바꾸거나 게시물을 삭제하세요.',
    privacy: '삭제 전이나 후에 데이터 사본을 받으려면 mailto:privacy@example.test에 연락하세요.',
  },
  'zh-Hans': {
    erased: '将被清除',
    erasedItems: [
      '你的个人资料、姓名、用户名和头像。',
      '你的整个书库：书架条目、阅读进度和历史、藏本以及关注。',
      '你的私人、未列出和已删除的收藏集。',
      '你主动发布的阅读日志。',
    ],
    retained: '保留，但不再显示你的姓名',
    retainedItems: ['你的公开收藏集及其当前笔记，按现状保留。', '你的帖子和书评。'],
    attribution: '这些仍归于“已删除的账户”。任何人都不能编辑，也不会指定接替的管理者。',
    prepare: '如果不希望某项内容被保留，请先将收藏集设为私人或删除帖子。',
    privacy: '如需在删除之前或之后获取你的数据副本，请联系 mailto:privacy@example.test。',
  },
  'zh-Hant': {
    erased: '會抹除',
    erasedItems: [
      '你的個人資料、姓名、使用者名稱和頭像。',
      '你的整個書庫：書架項目、閱讀進度與歷史、藏本以及追蹤。',
      '你的私人、不公開列出和已刪除的收藏集。',
      '你明確發布的閱讀日誌。',
    ],
    retained: '保留，但不再顯示你的姓名',
    retainedItems: ['你的公開收藏集及其目前筆記，按現狀保留。', '你的貼文和書評。'],
    attribution: '這些仍會標示為「已刪除的帳號」。任何人都不能編輯，也不會指派接手的策展人。',
    prepare: '如果不希望某項內容被保留，請先將收藏集設為私人或刪除貼文。',
    privacy: '如需在刪除前或刪除後取得你的資料副本，請聯絡 mailto:privacy@example.test。',
  },
};

afterAll(async () => {
  await browser?.close();
  fake.stop(true);
  await stopSite();
});

for (const locale of Object.keys(copy) as (keyof typeof copy)[]) {
  const expected = copy[locale];
  const [phrase, label, outcome] = confirmations[locale];
  test(
    `${locale} deletion discloses erasure, retention, contact and finality before exact phrase confirmation`,
    async () => {
      const start = calls.length;
      const { page } = await open('/account/delete', {
        locale,
        extraHTTPHeaders: { 'Accept-Language': locale },
      });
      try {
        const input = page.getByRole('textbox', { name: label, exact: true });
        await input.waitFor();
        expect(await page.locator('html').getAttribute('lang')).toBe(locale);
        for (const [heading, items] of [
          [expected.erased, expected.erasedItems],
          [expected.retained, expected.retainedItems],
        ] as const) {
          const section = page.getByRole('region', { name: heading, exact: true });
          expect(await section.getByRole('heading', { name: heading, level: 2, exact: true }).isVisible()).toBe(true);
          expect((await section.getByRole('listitem').allTextContents()).sort()).toEqual([...items].sort());
        }
        expect(await page.getByText(expected.attribution, { exact: true }).isVisible()).toBe(true);
        expect(await page.getByText(expected.prepare, { exact: true }).isVisible()).toBe(true);
        expect(await page.getByText(expected.privacy, { exact: true }).isVisible()).toBe(true);
        const contact = page.getByRole('link', { name: 'mailto:privacy@example.test', exact: true });
        expect(await contact.isVisible()).toBe(true);
        expect(await contact.getAttribute('href')).toBe('mailto:privacy@example.test');
        expect(await page.locator('main').innerText()).not.toMatch(
          /\b(immediately|instantly|at once|within \d+|by \d{4}|sofort|unverzüglich|inmediatamente|de inmediato|immédiatement)\b|即時|立即|马上|馬上|すぐに|直ちに|즉시/iu,
        );
        const notices = await Bun.file(join(app, 'messages', `${locale}.json`)).json();
        const main = page.getByRole('main');
        expect(await main.getByText(notices.auth_account_delete_description, { exact: true }).isVisible()).toBe(true);
        expect(await main.getByText(notices.auth_account_delete_retention_limits, { exact: true }).isVisible()).toBe(true);
        const warning = main.getByText(outcome, { exact: true });
        expect(await warning.isVisible()).toBe(true);
        expect(
          await input.evaluate(
            (field, message) => Boolean(message.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING),
            await warning.elementHandle(),
          ),
        ).toBe(true);
        expect(await main.getByText(label, { exact: true }).isVisible()).toBe(true);
        const button = main.getByRole('button', { name: notices.auth_account_delete_submit, exact: true });
        expect(await button.isDisabled()).toBe(true);
        for (const invalid of [
          '   ',
          phrase.slice(0, -1),
          `${phrase}!`,
          `x${phrase}`,
          ...(phrase.includes(' ') ? [phrase.replace(' ', '  ')] : []),
        ]) {
          await input.fill(invalid);
          expect(await button.isDisabled(), `${locale}: ${invalid}`).toBe(true);
        }
        for (const valid of [phrase, ` \t${phrase}\u3000`, phrase.toLocaleUpperCase(locale).normalize('NFD')]) {
          await input.fill(valid);
          expect(await button.isEnabled(), `${locale}: ${valid}`).toBe(true);
        }
        await input.fill('');
        expect(await button.isDisabled()).toBe(true);
        expect(calls.slice(start).filter((call) => call.method !== 'GET')).toEqual([
          expect.objectContaining({ method: 'POST', url: '/account-management/deletion-page', body: '{}' }),
        ]);
      } finally {
        await page.context().close();
      }
    },
    timeout,
  );
}

test('configuration loads without validating PRIVACY_CONTACT_URL so dev, route generation, typecheck and build can start', async () => {
  for (const value of [
    undefined,
    '',
    '   ',
    'privacy@example.test',
    '/privacy',
    'http://example.test/privacy',
    'javascript:alert(1)',
    'https://',
    'mailto:',
  ]) {
    const env = { ...process.env };
    delete env.PRIVACY_CONTACT_URL;
    if (value !== undefined) env.PRIVACY_CONTACT_URL = value;
    const child = Bun.spawn(['bun', '-e', "await import('./cloudflare.config.ts')"], {
      cwd: app,
      env,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    expect(code, `configuration must load with ${JSON.stringify(value)}:\n${stderr}`).toBe(0);
  }
  for (const value of ['mailto:privacy@example.test', 'https://example.test/privacy']) {
    const child = Bun.spawn(
      [
        'bun',
        '-e',
        "const { default: config } = await import('./cloudflare.config.ts'); console.log(config.worker.env.PRIVACY_CONTACT_URL.value)",
      ],
      {
        cwd: app,
        env: { ...process.env, PRIVACY_CONTACT_URL: value },
        stdout: 'pipe',
        stderr: 'pipe',
      },
    );
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    expect(code, stderr).toBe(0);
    expect(stdout.trim()).toBe(value);
  }
});

test(
  'public privacy contact HTTP document uses the configured binding without issuer access',
  async () => {
    try {
      for (const contact of [
        'mailto:privacy@example.test',
        'https://example.test/privacy',
        null,
        'mailto:not-an-address',
      ]) {
        await stopSite();
        const origin = await site(contact);
        const before = calls.length;
        for (const headers of [{}, { cookie: `auth_session=${session}` }]) {
          const response = await fetch(origin + '/privacy-contact', { headers, redirect: 'manual' });
          expect(response.status).toBe(200);
          const html = await response.text();
          const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
          expect(main).toContain(en.auth_privacy_contact_heading);
          if (contact && contact !== 'mailto:not-an-address') {
            expect(main).toContain(en.auth_privacy_contact_description);
            expect(main).toContain(`href="${contact}"`);
            expect(main).not.toContain('/account/delete');
            expect(main).not.toContain('/login');
          } else {
            expect(main).toContain(en.auth_privacy_contact_unavailable);
            expect(main).not.toContain('href=');
          }
        }
        expect(calls.slice(before)).toEqual([]);
      }
    } finally {
      await stopSite();
    }
  },
  timeout,
);

test(
  'public privacy contact uses the same mailto address before and after account deletion',
  async () => {
    const contact = 'mailto:privacy@example.test';
    const href = await readPublicPrivacyContact(contact);
    const { page, origin } = await open('/account/delete');
    try {
      expect(await contactHref(page, contact)).toBe(href);
      expect((await page.context().cookies(origin)).some((cookie) => cookie.name === 'auth_session')).toBe(true);
      const before = calls.length;
      await page.getByRole('textbox').fill('delete my account');
      await page.getByRole('button', { name: 'Delete account', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Your account has been deleted.' }).waitFor();
      expect(state.signedOut).toBe(true);
      expect((await page.context().cookies(origin)).some((cookie) => cookie.name === 'auth_session')).toBe(false);
      expect(calls.slice(before).filter((call) => call.url === '/account-operations/execute')).toHaveLength(1);

      const afterDeletion = calls.length;
      await followPrivacyEntry(page, origin, '/login');
      expect(await contactHref(page, contact)).toBe(href);
      expect(calls.slice(afterDeletion).filter((call) => call.url.startsWith('/account-operations/'))).toEqual([]);
    } finally {
      state.signedOut = false;
      await page.context().close();
    }
  },
  timeout,
);

test(
  'public privacy contact and the signed-in deletion review use the same HTTPS address',
  async () => {
    const contact = 'https://example.test/privacy';
    await stopSite();
    await site(contact);
    const href = await readPublicPrivacyContact(contact);
    const { page } = await open('/account/delete');
    try {
      await page.getByRole('textbox').waitFor({ state: 'visible' });
      expect(await contactHref(page, contact)).toBe(href);
      expect(
        await page
          .getByText('To get a copy of your data, before or after deletion, contact https://example.test/privacy.', {
            exact: true,
          })
          .isVisible(),
      ).toBe(true);
      await page.getByRole('textbox').fill('delete my account');
      expect(await page.getByRole('button', { name: 'Delete account', exact: true }).isEnabled()).toBe(true);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

for (const contact of [null, 'http://example.test/privacy', 'mailto:', 'mailto:not-an-address']) {
  test(
    `public privacy contact is unavailable and deletion fails closed for ${JSON.stringify(contact)}`,
    async () => {
      await stopSite();
      await site(contact);
      const before = calls.length;
      const { page: publicPage, origin } = await open('/privacy-contact', {}, false);
      try {
        expect(publicPage.url()).toBe(origin + '/privacy-contact');
        await publicPage.getByText('The privacy contact is currently unavailable.', { exact: true }).waitFor();
        expect(
          await publicPage.locator('main a[href^="http:"], main a[href^="https:"], main a[href^="mailto:"]').count(),
        ).toBe(0);
        expect(calls.slice(before)).toEqual([]);
      } finally {
        await publicPage.context().close();
      }
      const { page } = await open('/account/delete');
      try {
        await page.getByRole('textbox').waitFor({ state: 'visible' });
        for (const [heading, items] of [
          [copy.en.erased, copy.en.erasedItems],
          [copy.en.retained, copy.en.retainedItems],
        ] as const) {
          expect(
            await page.getByRole('region', { name: heading, exact: true }).getByRole('listitem').allTextContents(),
          ).toEqual(items);
        }
        expect(
          await page
            .getByRole('alert')
            .getByText('Account deletion is unavailable right now.', { exact: true })
            .isVisible(),
        ).toBe(true);
        expect(await page.getByRole('link', { name: /privacy/ }).count()).toBe(0);
        await page.getByRole('textbox').fill('delete my account');
        expect(await page.getByRole('button', { name: 'Delete account', exact: true }).isDisabled()).toBe(true);
        const writesBefore = calls.filter((call) => call.method !== 'GET').length;
        await page.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
        await page.waitForTimeout(300);
        expect(calls.filter((call) => call.method !== 'GET')).toHaveLength(writesBefore);
        expect(serverOutput).toContain('PRIVACY_CONTACT_URL');
      } finally {
        await page.context().close();
      }
    },
    timeout,
  );
}
