import type { Locale } from '../../paraglide/runtime.js';

const en = {
  consent: 'Start with your account layout or standard settings. You can copy this browser’s choices separately.',
  scope: 'Changes apply to books on synced devices. Stop syncing here to restore this browser’s layout.',
  copy: 'Use this browser’s layout',
  review: 'Replace your account layout with these choices from this browser?',
  confirm: 'Copy to account',
  changed: 'The layout changed. Review the current choices again.',
  saved: 'Browser layout copied. Changes will sync when connected.',
};

export const displaySyncCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    consent: '先使用帳號排版或標準設定。你可以另行複製這個瀏覽器的設定。',
    scope: '變更會套用到已同步裝置上的書籍。在此停止同步即可恢復這個瀏覽器的排版。',
    copy: '使用這個瀏覽器的排版',
    review: '要用下列瀏覽器設定取代帳號排版嗎？',
    confirm: '複製到帳號',
    changed: '排版已變更，請重新確認目前的設定。',
    saved: '已複製瀏覽器排版，連線時會同步。',
  },
  'zh-Hans': {
    consent: '先使用账号排版或标准设置。你可以单独复制此浏览器的设置。',
    scope: '更改会应用到已同步设备上的书籍。在这里停止同步可恢复此浏览器的排版。',
    copy: '使用此浏览器的排版',
    review: '用以下浏览器设置替换账号排版？',
    confirm: '复制到账号',
    changed: '排版已更改，请重新确认当前设置。',
    saved: '已复制浏览器排版，联网时会同步。',
  },
  ja: {
    consent: 'アカウントの設定または標準の表示で始めます。このブラウザーの設定は別途コピーできます。',
    scope: '変更は同期中の端末で読む本に適用されます。ここで同期を停止すると、このブラウザーの表示に戻ります。',
    copy: 'このブラウザーの設定を使う',
    review: 'アカウントの表示設定をこのブラウザーの設定で置き換えますか？',
    confirm: 'アカウントにコピー',
    changed: '表示設定が変わりました。現在の設定を再確認してください。',
    saved: 'ブラウザーの設定をコピーしました。接続時に同期します。',
  },
  ko: {
    consent: '계정의 읽기 설정이나 기본 설정으로 시작합니다. 이 브라우저의 설정은 따로 복사할 수 있습니다.',
    scope: '변경 사항이 동기화 중인 기기의 책에 적용됩니다. 여기서 동기화를 중지하면 브라우저 설정으로 돌아갑니다.',
    copy: '이 브라우저의 설정 사용',
    review: '계정의 읽기 설정을 아래 브라우저 설정으로 바꿀까요?',
    confirm: '계정에 복사',
    changed: '읽기 설정이 바뀌었습니다. 현재 설정을 다시 확인하세요.',
    saved: '브라우저 설정을 복사했습니다. 연결되면 동기화됩니다.',
  },
  de: {
    consent:
      'Du startest mit deinem Kontolayout oder den Standardwerten. Die Einstellungen dieses Browsers kannst du separat kopieren.',
    scope:
      'Änderungen gelten für Bücher auf synchronisierten Geräten. Stoppe die Synchronisierung hier, um zum Browserlayout zurückzukehren.',
    copy: 'Layout dieses Browsers verwenden',
    review: 'Das Kontolayout durch diese Einstellungen des Browsers ersetzen?',
    confirm: 'Ins Konto kopieren',
    changed: 'Das Layout hat sich geändert. Prüfe die aktuellen Einstellungen erneut.',
    saved: 'Browserlayout kopiert. Änderungen werden bei bestehender Verbindung synchronisiert.',
  },
  es: {
    consent:
      'Empieza con la vista de tu cuenta o los ajustes predeterminados. Puedes copiar los ajustes de este navegador por separado.',
    scope:
      'Los cambios se aplican a los libros en dispositivos sincronizados. Detén la sincronización aquí para recuperar la vista de este navegador.',
    copy: 'Usar la vista de este navegador',
    review: '¿Reemplazar la vista de tu cuenta con estos ajustes del navegador?',
    confirm: 'Copiar a la cuenta',
    changed: 'La vista ha cambiado. Revisa los ajustes actuales.',
    saved: 'Vista copiada. Los cambios se sincronizarán cuando tengas conexión.',
  },
  fr: {
    consent:
      'La lecture commence avec les réglages du compte ou les valeurs par défaut. Vous pouvez copier ceux de ce navigateur séparément.',
    scope:
      'Les changements concernent les livres sur les appareils synchronisés. Arrêtez la synchronisation ici pour retrouver les réglages du navigateur.',
    copy: 'Utiliser les réglages du navigateur',
    review: 'Remplacer les réglages du compte par ceux de ce navigateur ?',
    confirm: 'Copier dans le compte',
    changed: 'Les réglages ont changé. Vérifiez les valeurs actuelles.',
    saved: 'Réglages copiés. Les modifications seront synchronisées une fois en ligne.',
  },
};
