import type { Locale } from '../../paraglide/runtime.js';

const en = {
  consent: 'Your account choices take priority. Other settings use this browser’s layout.',
  scope:
    'Changes here are saved for this account. Browser choices stay on this device unless you copy them. Pause sync to use the browser layout.',
  copy: 'Use this browser’s layout',
  review: 'Replace your account layout with these choices from this browser?',
  confirm: 'Copy to account',
  changed: 'The layout changed. Review the current choices again.',
  saved: 'Copied on this device. Check sync status before switching devices.',
  paused: 'Account settings saved on this device',
  inherited: 'This browser only',
};

export const displaySyncCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    consent: '優先使用帳號排版，未設定的選項沿用瀏覽器排版。',
    scope: '在這裡變更的選項會為這個帳號儲存。瀏覽器原有的選項須主動複製才會同步。暫停同步可使用瀏覽器排版。',
    copy: '使用這個瀏覽器的排版',
    review: '要用下列瀏覽器設定取代帳號排版嗎？',
    confirm: '複製到帳號',
    changed: '排版已變更，請重新確認目前的設定。',
    saved: '已複製到本機。換裝置前請確認同步狀態。',
    paused: '本機儲存的帳號排版',
    inherited: '只在這個瀏覽器',
  },
  'zh-Hans': {
    consent: '优先使用账号排版，未设置的选项沿用浏览器排版。',
    scope: '在这里更改的选项会为此账号保存。浏览器原有的选项只有主动复制后才会同步。暂停同步可使用浏览器排版。',
    copy: '使用此浏览器的排版',
    review: '用以下浏览器设置替换账号排版？',
    confirm: '复制到账号',
    changed: '排版已更改，请重新确认当前设置。',
    saved: '已复制到本机。换设备前请确认同步状态。',
    paused: '本机保存的账号排版',
    inherited: '仅限此浏览器',
  },
  ja: {
    consent: 'アカウントで設定していない項目は、このブラウザーの設定を使います。',
    scope:
      'ここでの変更はアカウント用に保存します。ブラウザーの設定はコピーするまで端末に残ります。同期を止めるとブラウザーの設定に戻ります。',
    copy: 'このブラウザーの設定を使う',
    review: 'アカウントの表示設定をこのブラウザーの設定で置き換えますか？',
    confirm: 'アカウントにコピー',
    changed: '表示設定が変わりました。現在の設定を再確認してください。',
    saved: '端末にコピーしました。端末を切り替える前に同期状況を確認してください。',
    paused: 'この端末に保存したアカウントの設定',
    inherited: 'このブラウザーのみ',
  },
  ko: {
    consent: '계정에서 설정하지 않은 항목은 이 브라우저의 설정을 따릅니다.',
    scope:
      '변경한 항목은 이 계정용으로 저장합니다. 브라우저 설정은 직접 복사하기 전까지 이 기기에만 남습니다. 동기화를 멈추면 브라우저 설정으로 돌아갑니다.',
    copy: '이 브라우저의 설정 사용',
    review: '계정의 읽기 설정을 아래 브라우저 설정으로 바꿀까요?',
    confirm: '계정에 복사',
    changed: '읽기 설정이 바뀌었습니다. 현재 설정을 다시 확인하세요.',
    saved: '기기에 복사했습니다. 기기를 바꾸기 전에 동기화 상태를 확인하세요.',
    paused: '이 기기에 저장한 계정 설정',
    inherited: '이 브라우저에만 적용',
  },
  de: {
    consent: 'Die Kontoeinstellungen haben Vorrang. Für die übrigen Werte gilt das Browserlayout.',
    scope:
      'Änderungen hier werden für dieses Konto gespeichert. Nur kopierte Browserwerte werden übernommen. Pausiere die Synchronisierung für das Browserlayout.',
    copy: 'Layout dieses Browsers verwenden',
    review: 'Das Kontolayout durch diese Einstellungen des Browsers ersetzen?',
    confirm: 'Ins Konto kopieren',
    changed: 'Das Layout hat sich geändert. Prüfe die aktuellen Einstellungen erneut.',
    saved: 'Auf dieses Gerät kopiert. Prüfe die Synchronisierung vor dem Gerätewechsel.',
    paused: 'Kontoeinstellungen auf diesem Gerät',
    inherited: 'Nur in diesem Browser',
  },
  es: {
    consent: 'Se usan los ajustes de tu cuenta y, para el resto, los de este navegador.',
    scope:
      'Los cambios se guardan para esta cuenta. Solo se transfieren los ajustes del navegador que copies. Pausa la sincronización para usar el diseño del navegador.',
    copy: 'Usar la vista de este navegador',
    review: '¿Reemplazar la vista de tu cuenta con estos ajustes del navegador?',
    confirm: 'Copiar a la cuenta',
    changed: 'La vista ha cambiado. Revisa los ajustes actuales.',
    saved: 'Copia guardada en este dispositivo. Comprueba la sincronización antes de cambiar de dispositivo.',
    paused: 'Ajustes de la cuenta en este dispositivo',
    inherited: 'Solo en este navegador',
  },
  fr: {
    consent: 'Les réglages du compte priment. Les autres suivent ce navigateur.',
    scope:
      'Les changements sont enregistrés pour ce compte. Seuls les réglages du navigateur que vous copiez seront repris. Suspendez la synchronisation pour utiliser ceux du navigateur.',
    copy: 'Utiliser les réglages du navigateur',
    review: 'Remplacer les réglages du compte par ceux de ce navigateur ?',
    confirm: 'Copier dans le compte',
    changed: 'Les réglages ont changé. Vérifiez les valeurs actuelles.',
    saved: 'Copié sur cet appareil. Vérifiez la synchronisation avant de changer d’appareil.',
    paused: 'Réglages du compte sur cet appareil',
    inherited: 'Ce navigateur uniquement',
  },
};
