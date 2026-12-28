import type { Locale } from '../../paraglide/runtime.js';

export const quotationCopy = {
  en: {
    title: 'Quotation sync',
    scope:
      'Device bookmarks stay separate. Copy a name and exact position here to sync them. The quoted text stays out.',
    pick: 'From this chapter on this device',
    hint: 'Save an exact match in Device bookmarks, then choose it here.',
    add: 'Copy for sync',
    kept: 'Saved for sync',
    changed: 'Bookmarks changed. Reopen to check them.',
    full: 'Quotation storage is full. Remove a saved copy to make room.',
    paused: 'Copies already here stay available. Resume sync to copy a device bookmark to your account.',
  },
  de: {
    title: 'Zitatstellen synchronisieren',
    scope:
      'Gerätelesezeichen bleiben getrennt. Nur kopierte Namen und genaue Stellen werden synchronisiert. Der Wortlaut bleibt außen vor.',
    pick: 'Aus diesem Kapitel auf diesem Gerät',
    hint: 'Speichere einen genauen Treffer in den Gerätelesezeichen und wähle ihn dann hier aus.',
    add: 'Für die Synchronisierung kopieren',
    kept: 'Für die Synchronisierung gespeichert',
    changed: 'Die Lesezeichen haben sich geändert. Öffne die Liste erneut.',
    full: 'Der Speicher ist voll. Entferne eine gespeicherte Kopie.',
    paused:
      'Kopien auf diesem Gerät bleiben verfügbar. Aktiviere die Synchronisierung, um ein Gerätelesezeichen ins Konto zu kopieren.',
  },
  es: {
    title: 'Sincronizar citas',
    scope:
      'Los marcadores del dispositivo se guardan aparte. Solo se sincronizan los nombres y las posiciones que copies, sin el texto citado.',
    pick: 'De este capítulo en el dispositivo',
    hint: 'Guarda una coincidencia exacta en los marcadores del dispositivo y selecciónala aquí.',
    add: 'Copiar para sincronizar',
    kept: 'Guardado para sincronizar',
    changed: 'Los marcadores cambiaron. Vuelve a abrir la lista.',
    full: 'No hay espacio. Elimina una copia guardada.',
    paused:
      'Las copias de este dispositivo siguen disponibles. Reanuda la sincronización para copiar un marcador del dispositivo a tu cuenta.',
  },
  fr: {
    title: 'Synchroniser les citations',
    scope:
      'Les marque-pages de cet appareil restent séparés. Seuls le nom et la position que vous copiez sont synchronisés, sans le texte cité.',
    pick: 'Dans ce chapitre sur cet appareil',
    hint: 'Enregistrez une correspondance exacte dans les signets de l’appareil, puis sélectionnez-la ici.',
    add: 'Copier pour synchroniser',
    kept: 'Enregistré pour la synchronisation',
    changed: 'Les signets ont changé. Rouvrez la liste pour les vérifier.',
    full: 'Espace insuffisant. Supprimez une copie enregistrée.',
    paused:
      'Les copies restent disponibles ici. Réactivez la synchronisation pour copier un marque-page de cet appareil dans votre compte.',
  },
  ja: {
    title: '引用位置の同期',
    scope: '端末のしおりは別に残ります。コピーした名前と正確な位置だけを同期し、引用文は含めません。',
    pick: 'この端末に保存したこの章の引用位置',
    hint: '端末のしおりに一致箇所を保存してから、ここで選んでください。',
    add: '同期用にコピー',
    kept: '同期用に保存済み',
    changed: 'しおりが変更されました。開き直して確認してください。',
    full: '空き容量がありません。保存したコピーを削除してください。',
    paused: 'この端末のコピーは引き続き使えます。端末のしおりをアカウントにコピーするには同期を再開してください。',
  },
  ko: {
    title: '인용 위치 동기화',
    scope: '기기 책갈피는 별도로 유지합니다. 직접 복사한 이름과 위치만 동기화하며 인용문은 제외합니다.',
    pick: '이 기기에 저장된 이 장의 인용 위치',
    hint: '일치하는 위치를 기기 책갈피에 저장한 뒤 여기에서 선택하세요.',
    add: '동기화용으로 복사',
    kept: '동기화용으로 저장됨',
    changed: '책갈피가 변경되었습니다. 다시 열어 확인하세요.',
    full: '저장 공간이 부족합니다. 저장한 사본을 삭제하세요.',
    paused: '이 기기에 저장한 사본은 계속 사용할 수 있습니다. 기기 책갈피를 계정에 복사하려면 동기화를 재개하세요.',
  },
  'zh-Hans': {
    title: '同步引文位置',
    scope: '设备书签单独保留。只有手动复制的名称和准确位置才会同步，不含引文。',
    pick: '本设备上保存的本章引文位置',
    hint: '先在设备书签中保存准确的匹配位置，再到这里选择。',
    add: '复制到同步列表',
    kept: '已保存到同步列表',
    changed: '书签已更改，请重新打开列表查看。',
    full: '存储空间已满，请删除已保存的副本。',
    paused: '本机的副本仍可用。若要将设备书签复制到你的账号，请恢复同步。',
  },
  'zh-Hant': {
    title: '同步引文位置',
    scope: '裝置書籤會分開保留。只有手動複製的名稱和確切位置才會同步，不含引文。',
    pick: '此裝置儲存的本章引文位置',
    hint: '先在裝置書籤中儲存確切的相符位置，再到這裡選取。',
    add: '複製到同步清單',
    kept: '已儲存到同步清單',
    changed: '書籤已變更，請重新開啟清單查看。',
    full: '儲存空間已滿，請刪除已儲存的副本。',
    paused: '本機上的副本仍可使用。若要將裝置書籤複製到你的帳號，請恢復同步。',
  },
} satisfies Record<Locale, Record<string, string>>;
