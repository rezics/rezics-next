import { getLocale, type Locale } from './paraglide/runtime.js';

const en = {
  heading: 'App directory',
  about:
    'Find apps that support Sign in with REZICS. Only apps reviewed by REZICS and listed by their developers appear here.',
  visit: 'Visiting an app’s website gives it no access to your account.',
  homepage: 'Homepage',
  privacy: 'Privacy policy',
  support: 'Support',
  loading: 'Loading apps…',
  empty: 'No apps are listed yet',
  emptyPage: 'No apps are listed on this page',
  unavailable: 'We couldn’t load the requested page.',
  page: (n: number) => `Page ${n}`,
};

const messages: Record<Locale, typeof en> = {
  en,
  de: {
    heading: 'App-Verzeichnis',
    about:
      'Hier findest du Apps, bei denen du dich mit REZICS anmelden kannst. Wir zeigen nur Apps, die REZICS geprüft und deren Entwickler für das Verzeichnis freigegeben haben.',
    visit: 'Wenn du die Website einer App besuchst, erhält die App dadurch keinen Zugriff auf dein Konto.',
    homepage: 'Startseite',
    privacy: 'Datenschutzerklärung',
    support: 'Support',
    loading: 'Apps werden geladen…',
    empty: 'Noch keine Apps eingetragen',
    emptyPage: 'Auf dieser Seite sind keine Apps eingetragen',
    unavailable: 'Die angeforderte Seite konnte nicht geladen werden.',
    page: (n) => `Seite ${n}`,
  },
  es: {
    heading: 'Directorio de aplicaciones',
    about:
      'Descubre aplicaciones que permiten iniciar sesión con REZICS. Solo aparecen las que REZICS ha revisado y cuyos desarrolladores han elegido incluir aquí.',
    visit: 'Visitar el sitio web de una aplicación no le da acceso a tu cuenta.',
    homepage: 'Página de inicio',
    privacy: 'Política de privacidad',
    support: 'Soporte',
    loading: 'Cargando aplicaciones…',
    empty: 'Aún no hay aplicaciones en el directorio',
    emptyPage: 'No hay aplicaciones en esta página',
    unavailable: 'No se pudo cargar la página solicitada.',
    page: (n) => `Página ${n}`,
  },
  fr: {
    heading: 'Répertoire des applications',
    about:
      'Découvrez des applications auxquelles vous pouvez vous connecter avec REZICS. Seules les applications examinées par REZICS et inscrites par leurs développeurs figurent ici.',
    visit: 'Visiter le site d’une application ne lui donne aucun accès à votre compte.',
    homepage: 'Accueil',
    privacy: 'Politique de confidentialité',
    support: 'Assistance',
    loading: 'Chargement des applications…',
    empty: 'Aucune application inscrite pour le moment',
    emptyPage: 'Aucune application sur cette page',
    unavailable: 'Impossible de charger la page demandée.',
    page: (n) => `Page ${n}`,
  },
  ja: {
    heading: 'アプリ一覧',
    about:
      '「REZICS でログイン」に対応するアプリを探せます。REZICS の審査を通過し、開発者が掲載を希望したアプリのみを表示しています。',
    visit: 'アプリのウェブサイトを開くだけで、アプリにアカウントへのアクセス権が付与されることはありません。',
    homepage: 'ホームページ',
    privacy: 'プライバシーポリシー',
    support: 'サポート',
    loading: 'アプリを読み込んでいます…',
    empty: '掲載されているアプリはまだありません',
    emptyPage: 'このページに掲載されているアプリはありません',
    unavailable: '指定されたページを読み込めませんでした。',
    page: (n) => `${n} ページ目`,
  },
  ko: {
    heading: '앱 디렉터리',
    about: 'REZICS로 로그인할 수 있는 앱을 찾아보세요. REZICS 심사를 통과하고 개발자가 공개를 선택한 앱만 표시됩니다.',
    visit: '앱 웹사이트를 방문하는 것만으로는 앱에 계정 접근 권한이 부여되지 않습니다.',
    homepage: '홈페이지',
    privacy: '개인정보 처리방침',
    support: '고객 지원',
    loading: '앱을 불러오는 중…',
    empty: '아직 등록된 앱이 없습니다',
    emptyPage: '이 페이지에 표시할 앱이 없습니다',
    unavailable: '요청한 페이지를 불러올 수 없습니다.',
    page: (n) => `${n}페이지`,
  },
  'zh-Hans': {
    heading: '应用目录',
    about: '查找支持使用 REZICS 登录的应用。这里只列出已通过 REZICS 审核且开发者自愿公开的应用。',
    visit: '仅访问应用网站不会授予该应用访问你账户的权限。',
    homepage: '主页',
    privacy: '隐私政策',
    support: '支持',
    loading: '正在加载应用…',
    empty: '目录中暂无应用',
    emptyPage: '本页没有可显示的应用',
    unavailable: '无法加载请求的页面。',
    page: (n) => `第 ${n} 页`,
  },
  'zh-Hant': {
    heading: '應用程式目錄',
    about: '尋找支援使用 REZICS 登入的應用程式。這裡只列出已通過 REZICS 審核且開發者自願公開的應用程式。',
    visit: '只瀏覽應用程式的網站並不會授予該程式存取你帳戶的權限。',
    homepage: '首頁',
    privacy: '隱私權政策',
    support: '支援',
    loading: '正在載入應用程式…',
    empty: '目錄中尚無應用程式',
    emptyPage: '本頁沒有可顯示的應用程式',
    unavailable: '無法載入要求的頁面。',
    page: (n) => `第 ${n} 頁`,
  },
};

export function appDirectoryMessages(locale: Locale = getLocale()) {
  return messages[locale];
}
