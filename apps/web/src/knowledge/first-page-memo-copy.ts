import type { Locale } from '../paraglide/runtime.js';

const en = {
  draft: 'No notebook yet? Keep this page in Notes.',
  review:
    'Save a private copy in your account. The page title becomes the first heading. Editing this page later won’t change the memo.',
  details:
    'Memos can’t keep a custom page language or licence. Keep a draft file or save in a notebook to preserve these settings.',
  unsupported:
    'This page can’t fit in a memo intact. Check for hidden text, links outside Reader, references, special blocks, custom page details or a size over 2 MiB. Keep a draft file or save in a notebook.',
  saved: 'Saved as a private memo.',
  later: 'The memo holds the earlier version. Your edits here are still a draft.',
  retry: 'The save is unconfirmed. Retry the version shown here. Later edits stay on this page.',
};
export const firstMemoCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    draft: '還沒選筆記本？可以先存到「筆記」。',
    review: '在帳號中儲存一則私人隨記。頁名會成為第一個標題。之後在這裡修改，不會改到隨記。',
    details: '隨記無法保留自訂的頁面語言或授權。請保留草稿檔或存入筆記本，以保留這些設定。',
    unsupported:
      '這一頁無法完整存成隨記。請檢查隱藏文字、閱讀器以外的連結、參照、特殊區塊、自訂頁面資訊，或大小是否超過 2 MiB。可以保留草稿檔或存入筆記本。',
    saved: '已存成私人隨記。',
    later: '隨記保留先前版本。這裡的新修改仍是草稿。',
    retry: '還無法確認是否儲存成功。重試時只會送出這裡顯示的版本，後續修改仍留在原頁。',
  },
  'zh-Hans': {
    draft: '还没选笔记本？可以先存到“笔记”。',
    review: '在账号里保存一条私人随记。页面名称会成为第一个标题。之后在这里编辑不会改动随记。',
    details: '随记无法保留自定义的页面语言或许可。请保留草稿文件或存入笔记本，以保留这些设置。',
    unsupported:
      '这一页无法完整保存为随记。请检查隐藏文字、阅读器以外的链接、引用、特殊区块、自定义页面信息，或大小是否超过 2 MiB。可以保留草稿文件或存入笔记本。',
    saved: '已保存为私人随记。',
    later: '随记保留的是之前的版本。这里的新修改仍是草稿。',
    retry: '暂时无法确认是否保存成功。重试时只会提交这里显示的版本，后续修改仍保留在原页面。',
  },
  de: {
    draft: 'Noch kein Notizbuch? Diese Seite kann in Notizen bleiben.',
    review:
      'Speichere eine private Kopie in deinem Konto. Der Seitentitel wird zur ersten Überschrift. Spätere Änderungen an dieser Seite ändern das Memo nicht.',
    details:
      'Ein Memo übernimmt keine eigene Seitensprache oder Lizenz. Sichere den Entwurf als Datei oder in einem Notizbuch, um diese Einstellungen zu behalten.',
    unsupported:
      'Diese Seite lässt sich nicht vollständig als Memo speichern. Prüfe verborgenen Text, Links außerhalb des Readers, Verweise, besondere Blöcke, geänderte Seitenangaben und die Größe (max. 2 MiB). Sichere den Entwurf als Datei oder in einem Notizbuch.',
    saved: 'Als privates Memo gespeichert.',
    later: 'Das Memo enthält die frühere Fassung. Deine Änderungen hier sind noch ein Entwurf.',
    retry:
      'Das Speichern ist unbestätigt. Ein erneuter Versuch sendet nur die hier gezeigte Fassung. Spätere Änderungen bleiben auf der Seite.',
  },
  es: {
    draft: '¿Aún sin cuaderno? Guarda la página en Notas.',
    review:
      'Guarda una copia privada en tu cuenta. El título de la página será el primer encabezado. Los cambios que hagas aquí después no modificarán la nota.',
    details:
      'Las notas no conservan el idioma o la licencia personalizados de la página. Para conservarlos, guarda el borrador en un archivo o en un cuaderno.',
    unsupported:
      'No se puede guardar la página completa como nota. Revisa el texto oculto, los enlaces fuera del lector, las referencias, los bloques especiales, los datos de la página y el tamaño (máx. 2 MiB). Guarda el borrador en un archivo o en un cuaderno.',
    saved: 'Guardada como nota privada.',
    later: 'La nota contiene la versión anterior. Tus cambios aquí siguen en borrador.',
    retry:
      'No se ha confirmado el guardado. El reintento solo enviará la versión que ves aquí. Los cambios posteriores se quedan en la página.',
  },
  fr: {
    draft: 'Pas encore de carnet ? Conservez la page dans Notes.',
    review:
      'Enregistrez une copie privée dans votre compte. Le titre de la page devient le premier titre du mémo. Les modifications ultérieures de la page ne changeront pas le mémo.',
    details:
      'Un mémo ne conserve pas la langue ou la licence personnalisée de la page. Gardez un fichier de brouillon ou enregistrez la page dans un carnet pour conserver ces réglages.',
    unsupported:
      'Impossible de conserver toute la page dans un mémo. Vérifiez le texte masqué, les liens hors du lecteur, les références, les blocs spéciaux, les propriétés de la page et la taille (2 Mio maximum). Gardez un fichier de brouillon ou enregistrez dans un carnet.',
    saved: 'Mémo privé enregistré.',
    later: 'Le mémo contient la version précédente. Vos modifications ici restent en brouillon.',
    retry:
      'Enregistrement non confirmé. Seule la version affichée sera renvoyée. Les modifications ultérieures restent sur la page.',
  },
  ja: {
    draft: 'ノートブックを選ぶ前に、ノートに保存できます。',
    review:
      'アカウントに非公開のメモとして保存します。ページ名が最初の見出しになります。あとでこのページを編集してもメモは変わりません。',
    details:
      'ページに設定した独自の言語やライセンスはメモに保存できません。設定を残すには、下書きファイルを保管するかノートブックに保存してください。',
    unsupported:
      'ページ全体をメモに保存できません。非表示の文章、リーダー以外へのリンク、参照、特殊なブロック、ページ設定、サイズ（上限 2 MiB）を確認してください。下書きファイルを残すか、ノートブックに保存してください。',
    saved: '非公開のメモに保存しました。',
    later: 'メモには前の内容が保存されています。ここでの変更はまだ下書きです。',
    retry: '保存を確認できません。再試行では表示中の内容だけを送信します。その後の編集はページに残ります。',
  },
  ko: {
    draft: '아직 노트북이 없나요? 먼저 노트에 저장하세요.',
    review:
      '계정에 비공개 메모로 저장합니다. 페이지 제목이 첫 번째 제목이 됩니다. 나중에 이 페이지를 수정해도 메모는 바뀌지 않습니다.',
    details:
      '페이지에 따로 지정한 언어나 라이선스는 메모에 저장할 수 없습니다. 설정을 유지하려면 초안 파일로 보관하거나 노트북에 저장하세요.',
    unsupported:
      '페이지 전체를 메모로 저장할 수 없습니다. 숨긴 글, 리더 밖으로 연결되는 링크, 참조, 특수 블록, 페이지 설정과 크기(최대 2 MiB)를 확인하세요. 초안 파일로 보관하거나 노트북에 저장하세요.',
    saved: '비공개 메모로 저장했습니다.',
    later: '메모에 이전 버전이 저장되어 있습니다. 여기에서 변경한 내용은 아직 초안입니다.',
    retry:
      '저장 여부를 확인할 수 없습니다. 다시 시도하면 표시된 버전만 전송됩니다. 이후 수정한 내용은 페이지에 남습니다.',
  },
};
