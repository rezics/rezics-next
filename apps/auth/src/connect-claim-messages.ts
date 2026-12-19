import { getLocale, type Locale } from './paraglide/runtime.js';

const en = {
  test: 'Test client · Owner only',
  identity: 'When you sign in, REZICS gives this app its own identifier for you. Your Library stays private.',
  plain: 'This sign-in leaves earlier optional access unchanged.',
  optional: 'Optional details',
  profile: 'Profile',
  name: 'Display name',
  verified: 'Verified email',
  unverified: 'Unverified email',
  risk: 'These details could identify you across services.',
  access: 'The app can read selected details only through UserInfo for five minutes after approval.',
  replace:
    'Continuing replaces all earlier optional access for this client with your choices. Leave all boxes unchecked to remove that access.',
  revoke: 'You can revoke optional access. You can’t recall copies the app already saved.',
  sharing: 'Manage sharing',
  only: 'Sign in only',
  share: 'Sign in and share selected details',
};

const messages: Record<Locale, typeof en> = {
  en,
  de: {
    test: 'Testzugang · Nur für Eigentümer',
    identity: 'Bei der Anmeldung erhält die App eine nur für sie geltende Kennung. Deine Bibliothek bleibt privat.',
    plain: 'Die Anmeldung ändert nichts an früheren freiwilligen Freigaben.',
    optional: 'Freiwillige Angaben',
    profile: 'Profil',
    name: 'Anzeigename',
    verified: 'Bestätigte E-Mail-Adresse',
    unverified: 'Unbestätigte E-Mail-Adresse',
    risk: 'Anhand dieser Angaben könntest du über mehrere Dienste hinweg erkannt werden.',
    access:
      'Nach deiner Zustimmung kann die App die ausgewählten Angaben fünf Minuten lang ausschließlich über UserInfo abrufen.',
    replace:
      'Wenn du fortfährst, ersetzt deine Auswahl alle bisherigen freiwilligen Freigaben für diesen Client. Lass alle Kästchen leer, um diese Freigaben aufzuheben.',
    revoke:
      'Du kannst weitere Zugriffe verhindern. Bereits von der App gespeicherte Kopien kannst du nicht zurückholen.',
    sharing: 'Freigaben verwalten',
    only: 'Nur anmelden',
    share: 'Anmelden und Auswahl teilen',
  },
  es: {
    test: 'En pruebas · Solo el propietario',
    identity:
      'Al iniciar sesión, la aplicación recibe un identificador exclusivo para ella. Tu biblioteca sigue siendo privada.',
    plain: 'Este inicio de sesión conserva los permisos opcionales anteriores.',
    optional: 'Datos opcionales',
    profile: 'Perfil',
    name: 'Nombre visible',
    verified: 'Correo verificado',
    unverified: 'Correo sin verificar',
    risk: 'Estos datos podrían identificarte en distintos servicios.',
    access:
      'La aplicación solo podrá consultar los datos seleccionados mediante UserInfo durante los cinco minutos posteriores a tu aprobación.',
    replace:
      'Al continuar, tu selección sustituye todos los permisos opcionales anteriores de este cliente. Deja todas las casillas sin marcar para retirarlos.',
    revoke: 'Puedes impedir nuevos accesos. No puedes recuperar las copias que la aplicación ya haya guardado.',
    sharing: 'Gestionar datos compartidos',
    only: 'Solo iniciar sesión',
    share: 'Iniciar sesión y compartir la selección',
  },
  fr: {
    test: 'Test · Propriétaire uniquement',
    identity:
      'À la connexion, l’application reçoit un identifiant qui lui est propre. Votre bibliothèque reste privée.',
    plain: 'Cette connexion conserve les autorisations facultatives précédentes.',
    optional: 'Informations facultatives',
    profile: 'Profil',
    name: 'Nom affiché',
    verified: 'Adresse e-mail vérifiée',
    unverified: 'Adresse e-mail non vérifiée',
    risk: 'Ces informations pourraient permettre de vous identifier sur plusieurs services.',
    access:
      'L’application pourra lire votre sélection uniquement via UserInfo pendant les cinq minutes qui suivent votre accord.',
    replace:
      'En continuant, vous remplacez toutes les autorisations facultatives précédentes de ce client par votre sélection. Laissez toutes les cases vides pour retirer ces autorisations.',
    revoke:
      'Vous pouvez bloquer les accès futurs. Vous ne pouvez pas récupérer les copies déjà enregistrées par l’application.',
    sharing: 'Gérer le partage',
    only: 'Se connecter uniquement',
    share: 'Se connecter et partager la sélection',
  },
  ja: {
    test: 'テスト中 · 所有者のみ',
    identity: 'ログインすると、アプリにこのアプリ専用の識別子が渡されます。ライブラリは非公開のままです。',
    plain: '今回のログインでは、以前に許可した任意のアクセス権は変わりません。',
    optional: '共有する情報（任意）',
    profile: 'プロフィール',
    name: '表示名',
    verified: '確認済みのメールアドレス',
    unverified: '未確認のメールアドレス',
    risk: 'これらの情報から、複数のサービスで同一人物だと特定される可能性があります。',
    access: '承認後 5 分間、アプリは UserInfo からのみ選択した情報を取得できます。',
    replace:
      '続行すると、このクライアントに以前許可した任意のアクセス権はすべて今回の選択に置き換わります。すべてのチェックを外して続行すると、以前の許可は取り消されます。',
    revoke: '今後のアクセスは停止できます。アプリがすでに保存したコピーは回収できません。',
    sharing: '共有を管理',
    only: 'ログインのみ',
    share: 'ログインして選択した情報を共有',
  },
  ko: {
    test: '테스트 중 · 소유자만',
    identity: '로그인하면 앱에 해당 앱 전용 식별자가 전달됩니다. 라이브러리는 비공개로 유지됩니다.',
    plain: '이번 로그인으로 기존의 선택 정보 접근 권한은 변경되지 않습니다.',
    optional: '공유할 정보 선택',
    profile: '프로필',
    name: '표시 이름',
    verified: '인증된 이메일',
    unverified: '인증되지 않은 이메일',
    risk: '이 정보를 통해 여러 서비스에서 동일한 사용자임을 알아볼 수 있습니다.',
    access: '앱은 승인 후 5분 동안 UserInfo를 통해서만 선택한 정보를 읽을 수 있습니다.',
    replace:
      '계속하면 이 클라이언트에 이전에 허용한 모든 선택 권한이 이번 선택으로 대체됩니다. 모든 항목을 선택 해제한 채 계속하면 기존 선택 권한이 취소됩니다.',
    revoke: '추가 접근은 차단할 수 있습니다. 앱이 이미 저장한 사본은 회수할 수 없습니다.',
    sharing: '공유 관리',
    only: '로그인만 하기',
    share: '로그인하고 선택한 정보 공유',
  },
  'zh-Hans': {
    test: '测试中 · 仅限所有者',
    identity: '登录时，应用会收到该应用专用的标识符。你的资料库仍为私密内容。',
    plain: '此次登录不会更改之前授予的可选权限。',
    optional: '可选共享信息',
    profile: '个人资料',
    name: '显示名称',
    verified: '邮箱已验证',
    unverified: '邮箱未验证',
    risk: '这些信息可能让不同服务识别出你是同一人。',
    access: '批准后的 5 分钟内，应用只能通过 UserInfo 读取你选择的信息。',
    replace: '继续后，此客户端之前获得的所有可选权限将由本次选择取代。保持全部未勾选并继续，即可撤销之前的可选权限。',
    revoke: '你可以停止后续访问，但无法收回应用已保存的副本。',
    sharing: '管理共享',
    only: '仅登录',
    share: '登录并共享所选信息',
  },
  'zh-Hant': {
    test: '測試中 · 僅限擁有者',
    identity: '登入時，應用程式會收到該程式專用的識別碼。你的資料庫仍為私人內容。',
    plain: '這次登入不會變更先前授予的選用權限。',
    optional: '選擇性分享資訊',
    profile: '個人檔案',
    name: '顯示名稱',
    verified: '電子郵件已驗證',
    unverified: '電子郵件尚未驗證',
    risk: '這些資訊可能讓不同服務辨識出你是同一人。',
    access: '核准後的 5 分鐘內，應用程式只能透過 UserInfo 讀取你選取的資訊。',
    replace: '繼續後，本次選擇會取代此用戶端先前獲得的所有選用權限。保持全部未勾選並繼續，即可撤銷先前的選用權限。',
    revoke: '你可以停止後續存取，但無法收回應用程式已儲存的副本。',
    sharing: '管理分享',
    only: '僅登入',
    share: '登入並分享所選資訊',
  },
};

export function connectClaimMessages(locale: Locale = getLocale()) {
  return messages[locale];
}
