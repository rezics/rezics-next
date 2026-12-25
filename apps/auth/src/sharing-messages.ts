import type { DeveloperClaim } from '@rezics/auth-contract';
import { getLocale, type Locale } from './paraglide/runtime.js';

type SharingMessages = Record<DeveloperClaim, string> & {
  heading: string;
  connection: string;
  about: string;
  limits: string;
  disconnected: string;
  disconnect: string;
  until: string;
  stopProfile: string;
  stopEmail: string;
  stopReading: string;
  stopAll: string;
  confirm: string;
  updated: string;
  empty: string;
  emptyPage: string;
  stale: string;
  earlier: string;
  unconfirmed: string;
  unavailable: string;
};

const messages: Record<Locale, SharingMessages> = {
  en: {
    heading: 'Optional data sharing',
    connection: 'Sign-in is separate from optional data sharing. This app cannot act on your behalf.',
    about:
      'Apps can read the details you approve for up to five minutes. Access may end sooner if your session ends or your data changes.',
    limits: 'Stopping sharing keeps sign-in connected. It cannot erase copies an app already received.',
    disconnected: 'Sign-in disconnected. Your sessions stay active.',
    disconnect: 'Disconnect sign-in in Connected apps',
    until: 'Approved until',
    profile: 'Public name or handle, or both',
    email: 'Email address and verification status',
    reading_status: 'Reading status for one book',
    stopProfile: 'Stop sharing profile',
    stopEmail: 'Stop sharing email',
    stopReading: 'Stop sharing reading status',
    stopAll: 'Stop all sharing with this app',
    confirm: 'Confirm change',
    updated: 'Sharing updated. Sign-in stays connected.',
    empty: 'No current approvals to share optional data',
    emptyPage: 'No more approvals on this page',
    stale: 'The account or approval changed. Reload the list before making a change.',
    earlier: 'An earlier sharing change may have taken effect. The current permissions can’t confirm that request.',
    unconfirmed: 'We couldn’t confirm this change. Reload the list to check what’s still shared.',
    unavailable: 'We couldn’t load your sharing permissions.',
  },
  de: {
    heading: 'Optionale Datenfreigaben',
    connection: 'Anmeldung und optionale Datenfreigaben sind getrennt. Diese App kann nicht in deinem Namen handeln.',
    about:
      'Apps können freigegebene Daten bis zu fünf Minuten lang lesen. Der Zugriff kann früher enden, wenn deine Sitzung endet oder sich deine Daten ändern.',
    limits:
      'Wenn du die Freigabe beendest, bleibt die Anmeldung verknüpft. Bereits erhaltene Kopien werden dadurch nicht gelöscht.',
    disconnected: 'Anmeldung getrennt. Deine Sitzungen bleiben aktiv.',
    disconnect: 'Anmeldung unter „Verbundene Apps“ trennen',
    until: 'Freigegeben bis',
    profile: 'Öffentlicher Name oder Benutzername oder beides',
    email: 'E-Mail-Adresse und Bestätigungsstatus',
    reading_status: 'Lesestatus für ein Buch',
    stopProfile: 'Profilfreigabe beenden',
    stopEmail: 'E-Mail-Freigabe beenden',
    stopReading: 'Lesestatus nicht mehr teilen',
    stopAll: 'Alle Freigaben für diese App beenden',
    confirm: 'Änderung bestätigen',
    updated: 'Freigaben aktualisiert. Die Anmeldung bleibt verknüpft.',
    empty: 'Derzeit sind keine optionalen Daten freigegeben',
    emptyPage: 'Keine weiteren Freigaben auf dieser Seite',
    stale: 'Das Konto oder die Freigabe hat sich geändert. Lade die Liste vor einer Änderung neu.',
    earlier:
      'Eine frühere Änderung der Freigaben wurde möglicherweise übernommen. Die aktuellen Berechtigungen bestätigen diese Anfrage nicht.',
    unconfirmed: 'Wir konnten diese Änderung nicht bestätigen. Lade die Liste neu, um die Freigaben zu prüfen.',
    unavailable: 'Deine Datenfreigaben konnten nicht geladen werden.',
  },
  es: {
    heading: 'Datos compartidos opcionalmente',
    connection:
      'El inicio de sesión es independiente de los datos que decidas compartir. Esta aplicación no puede actuar en tu nombre.',
    about:
      'Las aplicaciones pueden consultar los datos que autorices durante un máximo de cinco minutos. El acceso puede terminar antes si se cierra tu sesión o cambian tus datos.',
    limits:
      'Si dejas de compartir datos, el inicio de sesión seguirá vinculado. No se borrarán las copias que la aplicación ya haya recibido.',
    disconnected: 'Inicio de sesión desvinculado. Tus sesiones siguen activas.',
    disconnect: 'Desvincular el inicio de sesión en Aplicaciones conectadas',
    until: 'Acceso autorizado hasta',
    profile: 'Nombre público, nombre de usuario o ambos',
    email: 'Correo electrónico y estado de verificación',
    reading_status: 'Estado de lectura de un libro',
    stopProfile: 'Dejar de compartir el perfil',
    stopEmail: 'Dejar de compartir el correo',
    stopReading: 'Dejar de compartir el estado de lectura',
    stopAll: 'Dejar de compartir todo con esta aplicación',
    confirm: 'Confirmar cambio',
    updated: 'Permisos actualizados. El inicio de sesión sigue vinculado.',
    empty: 'No hay autorizaciones vigentes para compartir datos opcionales',
    emptyPage: 'No hay más autorizaciones en esta página',
    stale: 'La cuenta o la autorización ha cambiado. Recarga la lista antes de hacer cambios.',
    earlier: 'Es posible que se haya aplicado un cambio anterior. Los permisos actuales no confirman esa solicitud.',
    unconfirmed: 'No hemos podido confirmar el cambio. Recarga la lista para comprobar qué datos sigues compartiendo.',
    unavailable: 'No hemos podido cargar tus permisos para compartir datos.',
  },
  fr: {
    heading: 'Partage facultatif de données',
    connection:
      'La connexion est indépendante du partage facultatif de données. Cette application ne peut pas agir en votre nom.',
    about:
      'Les applications peuvent lire les données autorisées pendant cinq minutes au maximum. L’accès peut se terminer plus tôt si votre session prend fin ou si vos données changent.',
    limits:
      'L’arrêt du partage maintient le lien de connexion. Il ne supprime pas les copies déjà reçues par l’application.',
    disconnected: 'Connexion dissociée. Vos sessions restent actives.',
    disconnect: 'Retirer l’accès à la connexion dans Applications associées',
    until: 'Accès autorisé jusqu’au',
    profile: 'Nom public, identifiant public ou les deux',
    email: 'Adresse e-mail et état de vérification',
    reading_status: 'État de lecture d’un livre',
    stopProfile: 'Arrêter le partage du profil',
    stopEmail: 'Arrêter le partage de l’adresse e-mail',
    stopReading: 'Arrêter le partage de l’état de lecture',
    stopAll: 'Arrêter tout partage avec cette application',
    confirm: 'Confirmer la modification',
    updated: 'Partage mis à jour. La connexion reste associée.',
    empty: 'Aucune autorisation de partage facultatif en cours',
    emptyPage: 'Aucune autre autorisation sur cette page',
    stale: 'Le compte ou l’autorisation a changé. Rechargez la liste avant toute modification.',
    earlier:
      'Une modification précédente du partage a peut-être été appliquée. Les autorisations actuelles ne confirment pas cette demande.',
    unconfirmed:
      'Nous n’avons pas pu confirmer cette modification. Rechargez la liste pour vérifier les données encore partagées.',
    unavailable: 'Impossible de charger vos autorisations de partage.',
  },
  ja: {
    heading: '任意のデータ共有',
    connection: 'サインインと任意のデータ共有は別々に管理されます。このアプリはあなたに代わって操作できません。',
    about:
      'アプリは許可された情報を最長 5 分間読み取れます。セッションが終了した場合やデータが変更された場合は、それより早くアクセスできなくなることがあります。',
    limits: '共有を停止してもサインインの連携は維持されます。アプリがすでに受け取ったコピーは削除できません。',
    disconnected: 'サインインの連携を解除しました。セッションは継続します。',
    disconnect: '「連携アプリ」でサインインの連携を解除する',
    until: '共有の有効期限',
    profile: '公開名とユーザー名の一方または両方',
    email: 'メールアドレスと確認状況',
    reading_status: '本 1 冊の読書状況',
    stopProfile: 'プロフィールの共有を停止',
    stopEmail: 'メールアドレスの共有を停止',
    stopReading: '読書状況の共有を停止',
    stopAll: 'このアプリへの共有をすべて停止',
    confirm: '変更を確定',
    updated: '共有設定を更新しました。サインインの連携は維持されています。',
    empty: '現在有効な任意のデータ共有の許可はありません',
    emptyPage: 'このページにほかの許可はありません',
    stale: 'アカウントまたは許可内容が変わりました。変更する前に一覧を再読み込みしてください。',
    earlier:
      '以前の共有設定の変更が反映された可能性があります。現在の権限だけでは、そのリクエストの結果は確認できません。',
    unconfirmed: '変更を確認できませんでした。一覧を再読み込みして、現在の共有内容を確認してください。',
    unavailable: 'データの共有設定を読み込めませんでした。',
  },
  ko: {
    heading: '선택적 데이터 공유',
    connection: '로그인과 선택적 데이터 공유는 별도로 관리됩니다. 이 앱은 회원님을 대신해 작업할 수 없습니다.',
    about:
      '앱은 공유를 허용한 정보를 최대 5분 동안 읽을 수 있습니다. 세션이 끝나거나 데이터가 변경되면 더 일찍 접근이 종료될 수 있습니다.',
    limits: '공유를 중지해도 로그인 연결은 유지됩니다. 앱이 이미 받은 사본은 삭제할 수 없습니다.',
    disconnected: '로그인 연결을 해제했습니다. 세션은 유지됩니다.',
    disconnect: '연결된 앱에서 로그인 연결 해제하기',
    until: '공유 만료 시각',
    profile: '공개 이름과 사용자 아이디 중 하나 또는 둘 다',
    email: '이메일 주소와 인증 여부',
    reading_status: '한 권의 독서 상태',
    stopProfile: '프로필 공유 중지',
    stopEmail: '이메일 공유 중지',
    stopReading: '독서 상태 공유 중지',
    stopAll: '이 앱과의 모든 공유 중지',
    confirm: '변경 확인',
    updated: '공유 설정을 변경했습니다. 로그인 연결은 유지됩니다.',
    empty: '현재 선택적 데이터 공유를 허용한 앱이 없습니다',
    emptyPage: '이 페이지에 더 이상 공유 권한이 없습니다',
    stale: '계정이나 공유 권한이 변경되었습니다. 변경하기 전에 목록을 새로고침하세요.',
    earlier: '이전 공유 설정 변경이 적용되었을 수 있습니다. 현재 권한만으로는 해당 요청의 결과를 확인할 수 없습니다.',
    unconfirmed: '변경 여부를 확인할 수 없습니다. 목록을 새로고침하여 현재 공유 중인 정보를 확인하세요.',
    unavailable: '공유 권한을 불러올 수 없습니다.',
  },
  'zh-Hans': {
    heading: '可选数据共享',
    connection: '登录与可选数据共享分别管理。此应用无法代表你执行操作。',
    about: '应用最多可在获准后的五分钟内读取你同意共享的信息。如果会话结束或数据发生变化，访问权限可能提前失效。',
    limits: '停止共享后仍会保留登录关联。应用已经收到的数据副本无法撤回。',
    disconnected: '已解除登录关联。现有会话仍然有效。',
    disconnect: '前往“已关联的应用”解除登录关联',
    until: '授权截止时间',
    profile: '公开名称、用户名或两者',
    email: '电子邮箱地址及验证状态',
    reading_status: '一本书的阅读状态',
    stopProfile: '停止共享个人资料',
    stopEmail: '停止共享邮箱',
    stopReading: '停止共享阅读状态',
    stopAll: '停止向此应用共享所有数据',
    confirm: '确认更改',
    updated: '共享设置已更新。登录关联仍然保留。',
    empty: '当前没有有效的可选数据共享授权',
    emptyPage: '本页没有其他授权',
    stale: '账号或授权已变更。请重新加载列表后再进行更改。',
    earlier: '之前的共享更改可能已生效。当前权限无法确认那次请求的结果。',
    unconfirmed: '无法确认更改是否生效。请重新加载列表，查看仍在共享的信息。',
    unavailable: '无法加载你的共享权限。',
  },
  'zh-Hant': {
    heading: '選用資料分享',
    connection: '登入與選用資料分享分開管理。此應用程式無法代表你執行操作。',
    about: '應用程式可在獲准後最多五分鐘內讀取你同意分享的資訊。如果工作階段結束或資料變更，存取權可能提早失效。',
    limits: '停止分享後仍會保留登入連結。應用程式已收到的資料副本無法收回。',
    disconnected: '已解除登入連結。現有工作階段仍然有效。',
    disconnect: '前往「已連結的應用程式」解除登入連結',
    until: '授權截止時間',
    profile: '公開名稱、使用者名稱或兩者',
    email: '電子郵件地址與驗證狀態',
    reading_status: '一本書的閱讀狀態',
    stopProfile: '停止分享個人資料',
    stopEmail: '停止分享電子郵件地址',
    stopReading: '停止分享閱讀狀態',
    stopAll: '停止與此應用程式分享所有資料',
    confirm: '確認變更',
    updated: '分享設定已更新。登入連結仍然保留。',
    empty: '目前沒有有效的選用資料分享授權',
    emptyPage: '此頁沒有其他授權',
    stale: '帳號或授權已變更。請重新載入清單後再進行變更。',
    earlier: '先前的分享設定變更可能已生效。目前的權限無法確認該次請求的結果。',
    unconfirmed: '無法確認變更是否生效。請重新載入清單，查看仍在分享的資訊。',
    unavailable: '無法載入你的分享權限。',
  },
};

export function sharingMessages(locale: Locale = getLocale()) {
  return messages[locale];
}
