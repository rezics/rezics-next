import type { Locale } from '../../paraglide/runtime.js';

const en = {
  keep: 'Save order',
  hint: 'Choose up to eight chapters across books. Only saved orders sync. Your saved places stay put.',
  scope: 'Keep up to eight orders. Names and chapter references sync with your account. Use a trusted browser.',
  remove: 'Remove this order on synced devices? The open order, saved places and read marks stay.',
  deleted: 'Order removed here',
  conflict: 'Saved orders changed. Review the latest copy before editing again.',
  queue: 'Marks follow the exact text. Tap “Read” to undo. Your saved place stays put.',
  reader: 'This marks only this text. Your saved place stays put.',
};

export const syncedReadingCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    keep: '儲存順序',
    hint: '可從不同書籍挑選最多八章。只有已存的順序會同步，閱讀位置不變。',
    scope: '最多可保留八份順序。名稱和章節參照會同步到你的帳號。請使用可信任的瀏覽器。',
    remove: '要從同步的裝置移除這份順序嗎？已開啟的順序、閱讀位置和已讀標記都會保留。',
    deleted: '已在此裝置移除順序',
    conflict: '已存順序有變動。請先查看最新版本再編輯。',
    queue: '已讀標記只適用於相同的章節內容。點選「已讀」可取消，閱讀位置不變。',
    reader: '只標記這個版本的章節，閱讀位置不變。',
  },
  'zh-Hans': {
    keep: '保存顺序',
    hint: '可从不同书籍挑选最多八章。只有已保存的顺序会同步，阅读位置不变。',
    scope: '最多可保留八份顺序。名称和章节引用会同步到你的账号。请使用可信的浏览器。',
    remove: '从同步的设备移除这份顺序吗？已打开的顺序、阅读位置和已读标记都会保留。',
    deleted: '已在此设备移除顺序',
    conflict: '已保存的顺序有变动。请先查看最新版本再编辑。',
    queue: '已读标记只适用于相同的章节内容。点按“已读”可取消，阅读位置不变。',
    reader: '只标记这个版本的章节，阅读位置不变。',
  },
  ja: {
    keep: '順番を保存',
    hint: '複数の本から合計8章まで選べます。保存した順番だけを同期し、読書位置は変えません。',
    scope: '8件まで保存できます。名前と章の参照先をアカウントと同期します。信頼できるブラウザを使ってください。',
    remove: '同期した端末からこの順番を削除しますか？開いている順番、保存位置、既読の印は残ります。',
    deleted: 'この端末から順番を削除しました',
    conflict: '保存した順番に変更があります。最新版を確認してから編集してください。',
    queue: '既読の印は同じ本文にだけ適用されます。「既読」で取り消せます。読書位置は変わりません。',
    reader: 'この本文だけを既読にします。保存位置は変わりません。',
  },
  ko: {
    keep: '순서 저장',
    hint: '여러 책에서 최대 8개 장을 선택하세요. 저장한 순서만 동기화하며 읽던 위치는 바뀌지 않습니다.',
    scope:
      '순서는 8개까지 저장할 수 있습니다. 이름과 장 참조가 계정과 동기화됩니다. 신뢰할 수 있는 브라우저를 사용하세요.',
    remove: '동기화한 기기에서 이 순서를 지울까요? 열어 둔 순서, 저장 위치, 읽음 표시는 유지됩니다.',
    deleted: '이 기기에서 순서를 삭제했습니다',
    conflict: '저장한 순서가 바뀌었습니다. 최신 내용을 확인한 후 다시 편집하세요.',
    queue: '같은 본문에만 읽음 표시가 적용됩니다. “읽음”을 누르면 취소됩니다. 저장한 위치는 바뀌지 않습니다.',
    reader: '이 본문만 표시합니다. 저장한 위치는 바뀌지 않습니다.',
  },
  de: {
    keep: 'Reihenfolge speichern',
    hint: 'Wähle bis zu acht Kapitel aus mehreren Büchern. Nur gespeicherte Reihenfolgen werden synchronisiert. Deine Lesestellen bleiben erhalten.',
    scope:
      'Bis zu acht Reihenfolgen. Namen und Kapitelverweise werden mit deinem Konto synchronisiert. Nutze einen vertrauenswürdigen Browser.',
    remove:
      'Diese Reihenfolge auf synchronisierten Geräten entfernen? Offene Reihenfolge, Lesestellen und Markierungen bleiben erhalten.',
    deleted: 'Reihenfolge hier entfernt',
    conflict: 'Die gespeicherten Reihenfolgen haben sich geändert. Prüfe vor dem Bearbeiten die aktuelle Version.',
    queue:
      'Markierungen gelten für denselben Text. Tippe zum Zurücknehmen auf „Gelesen“. Deine Lesestelle bleibt erhalten.',
    reader: 'Nur dieser Text wird markiert. Deine Lesestelle bleibt erhalten.',
  },
  es: {
    keep: 'Guardar orden',
    hint: 'Elige hasta ocho capítulos de varios libros. Solo se sincronizan los órdenes guardados. Tus posiciones no cambian.',
    scope:
      'Guarda hasta ocho órdenes. Los nombres y las referencias a capítulos se sincronizan con tu cuenta. Usa un navegador de confianza.',
    remove:
      '¿Quitar este orden de los dispositivos sincronizados? Se conservan el orden abierto, las posiciones y las marcas de lectura.',
    deleted: 'Orden eliminado de este dispositivo',
    conflict: 'Los órdenes guardados han cambiado. Revisa la última versión antes de editar.',
    queue: 'Las marcas solo se aplican al mismo texto. Pulsa «Leído» para deshacer. Tu posición se conserva.',
    reader: 'Solo se marca este texto. Tu posición se conserva.',
  },
  fr: {
    keep: 'Enregistrer l’ordre',
    hint: 'Choisissez jusqu’à huit chapitres de plusieurs livres. Seuls les ordres enregistrés sont synchronisés. Vos positions sont conservées.',
    scope:
      'Gardez jusqu’à huit ordres. Les noms et les références des chapitres sont synchronisés avec votre compte. Utilisez un navigateur de confiance.',
    remove:
      'Supprimer cet ordre sur les appareils synchronisés ? L’ordre ouvert, les positions et les marques de lecture restent.',
    deleted: 'Ordre retiré de cet appareil',
    conflict: 'Les ordres enregistrés ont changé. Vérifiez la dernière version avant de modifier.',
    queue: 'Les marques concernent le même texte. Touchez « Lu » pour annuler. Votre position est conservée.',
    reader: 'Seul ce texte est marqué. Votre position est conservée.',
  },
};
