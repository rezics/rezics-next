import { getLocale, type Locale } from '../../paraglide/runtime.js';

const en = {
  mine: 'My boards',
  browser: 'This browser',
  save: 'Save to My boards',
  saved: 'Saved locally in My boards',
  about: 'Rank saves a local copy for this account. Check sync status before switching devices.',
  include: 'Save this board with its labels, notes, Subject IDs and placements. Challenge passes and reasons stay out.',
  bring: 'To keep your own copy, open one board and choose Save → Save to My boards. The browser original stays here.',
  remove: 'Remove from My boards? This also removes the board on other devices when they sync.',
  changed: 'This saved board changed or was removed. Save a copy to keep your work or reopen Saved boards.',
  full: 'My boards holds 16 boards. Remove one or download an editable file.',
  empty: 'No boards for this account yet. Choose This browser to find earlier saves.',
};

const copy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    mine: '我的榜單',
    browser: '此瀏覽器',
    save: '儲存到我的榜單',
    saved: '已在本機儲存到我的榜單',
    about: '本機會為這個帳號保留榜單副本。換裝置前，請先查看同步狀態。',
    include: '一併儲存標籤、筆記、條目 ID 和排名。不含挑戰中略過的選擇和理由。',
    bring: '若要保留個人副本，請開啟一份榜單，選「儲存」→「儲存到我的榜單」。原本的榜單仍會留在此瀏覽器。',
    remove: '要從「我的榜單」移除嗎？其他裝置同步時也會移除這份榜單。',
    changed: '已儲存的榜單已變更或移除。請儲存副本以保留編輯內容，或重新開啟已儲存的榜單。',
    full: '「我的榜單」最多可存 16 份。請移除一份或下載可編輯的檔案。',
    empty: '「我的榜單」目前是空的。選「此瀏覽器」查看以前儲存的榜單。',
  },
  'zh-Hans': {
    mine: '我的榜单',
    browser: '此浏览器',
    save: '保存到我的榜单',
    saved: '已在本机保存到我的榜单',
    about: '本机会为此账号保留榜单副本。切换设备前请先查看同步状态。',
    include: '一并保存标签、笔记、条目 ID 和排名。不含挑战中跳过的选择和理由。',
    bring: '要保留个人副本，请打开一份榜单，选择“保存”→“保存到我的榜单”。原榜单仍会留在此浏览器。',
    remove: '从“我的榜单”移除吗？其他设备同步时也会移除此榜单。',
    changed: '已保存的榜单已更改或移除。请保存副本以保留编辑内容，或重新打开已保存的榜单。',
    full: '“我的榜单”最多可存 16 份。请移除一份或下载可编辑的文件。',
    empty: '“我的榜单”里还没有榜单。选择“此浏览器”查看以前保存的榜单。',
  },
  ja: {
    mine: 'マイボード',
    browser: 'このブラウザ',
    save: 'マイボードに保存',
    saved: 'この端末のマイボードに保存済み',
    about: 'このアカウント用にボードのコピーを端末に保存します。端末を替える前に同期状況を確認してください。',
    include: 'ラベル、メモ、項目 ID、配置を保存します。チャレンジでの見送りと理由は含みません。',
    bring:
      '自分のコピーを残すには、ボードを開き「保存」→「マイボードに保存」を選びます。元のボードはこのブラウザに残ります。',
    remove: 'マイボードから削除しますか？他の端末でも同期時に削除されます。',
    changed:
      '保存したボードが変更または削除されました。編集内容をコピーとして保存するか、保存済みボードを開き直してください。',
    full: 'マイボードの上限は16件です。1件削除するか編集用ファイルをダウンロードしてください。',
    empty: 'マイボードは空です。以前保存したものは「このブラウザ」で探せます。',
  },
  ko: {
    mine: '내 보드',
    browser: '이 브라우저',
    save: '내 보드에 저장',
    saved: '이 기기의 내 보드에 저장됨',
    about: '이 계정의 보드 사본을 기기에 저장합니다. 기기를 바꾸기 전에 동기화 상태를 확인하세요.',
    include: '이름, 메모, 항목 ID와 배치를 저장합니다. 챌린지에서 건너뛴 선택과 이유는 제외합니다.',
    bring: '개인 사본을 만들려면 보드를 하나 열고 저장 → 내 보드에 저장을 선택하세요. 원본은 이 브라우저에 남습니다.',
    remove: '내 보드에서 삭제할까요? 다른 기기에서도 동기화할 때 삭제됩니다.',
    changed: '저장한 보드가 변경되었거나 삭제되었습니다. 작업을 사본으로 저장하거나 저장한 보드 목록을 다시 여세요.',
    full: '내 보드는 16개까지 저장할 수 있습니다. 하나를 삭제하거나 편집 가능한 파일을 다운로드하세요.',
    empty: '내 보드가 비어 있습니다. 이전에 저장한 보드는 ‘이 브라우저’에서 찾아보세요.',
  },
  de: {
    mine: 'Meine Boards',
    browser: 'Dieser Browser',
    save: 'In „Meine Boards“ speichern',
    saved: 'Lokal in „Meine Boards“ gespeichert',
    about: 'Eine Kopie bleibt für dieses Konto auf dem Gerät. Prüfe vor dem Gerätewechsel den Synchronisierungsstatus.',
    include:
      'Enthält Beschriftungen, Notizen, Eintrags-IDs und Plätze. Ausgelassene Entscheidungen und Gründe aus der Challenge bleiben außen vor.',
    bring:
      'Für eine eigene Kopie ein Board öffnen und Speichern → In „Meine Boards“ speichern wählen. Das Original bleibt im Browser.',
    remove: 'Aus „Meine Boards“ entfernen? Beim Synchronisieren wird das Board auch auf anderen Geräten entfernt.',
    changed:
      'Dieses Board wurde geändert oder entfernt. Speichere deine Arbeit als Kopie oder öffne die gespeicherten Boards erneut.',
    full: '„Meine Boards“ fasst 16 Boards. Entferne eines oder lade eine bearbeitbare Datei herunter.',
    empty: '„Meine Boards“ ist leer. Unter „Dieser Browser“ findest du früher hier gespeicherte Boards.',
  },
  es: {
    mine: 'Mis tableros',
    browser: 'Este navegador',
    save: 'Guardar en Mis tableros',
    saved: 'Guardado localmente en Mis tableros',
    about: 'Se guarda una copia local para esta cuenta. Comprueba la sincronización antes de cambiar de dispositivo.',
    include:
      'Incluye etiquetas, notas, identificadores de fichas y posiciones. Se excluyen los pases y motivos del reto.',
    bring:
      'Para guardar tu copia, abre un tablero y elige Guardar → Guardar en Mis tableros. El original seguirá en este navegador.',
    remove: '¿Quitar de Mis tableros? También se quitará de otros dispositivos cuando se sincronicen.',
    changed:
      'El tablero guardado cambió o se eliminó. Guarda una copia para conservar tu trabajo o vuelve a abrir los tableros guardados.',
    full: 'Mis tableros admite 16 tableros. Elimina uno o descarga un archivo editable.',
    empty: 'No hay nada en Mis tableros. Elige Este navegador para buscar tableros anteriores.',
  },
  fr: {
    mine: 'Mes tableaux',
    browser: 'Ce navigateur',
    save: 'Enregistrer dans Mes tableaux',
    saved: 'Enregistré sur cet appareil dans Mes tableaux',
    about: 'Une copie locale est conservée pour ce compte. Vérifiez la synchronisation avant de changer d’appareil.',
    include:
      'Les libellés, notes, identifiants des fiches et positions sont inclus. Les choix passés et les motifs du défi sont exclus.',
    bring:
      'Pour garder une copie, ouvrez un tableau et choisissez Enregistrer → Enregistrer dans Mes tableaux. L’original reste dans ce navigateur.',
    remove:
      'Retirer de Mes tableaux ? Ce tableau sera également retiré des autres appareils à la prochaine synchronisation.',
    changed:
      'Le tableau enregistré a changé ou a été supprimé. Gardez une copie de votre travail ou rouvrez les tableaux enregistrés.',
    full: 'Mes tableaux peut contenir 16 tableaux. Retirez-en un ou téléchargez un fichier modifiable.',
    empty: 'La liste « Mes tableaux » est vide. Choisissez Ce navigateur pour retrouver vos anciens tableaux.',
  },
};

export const libraryCopy = () => copy[getLocale()];
