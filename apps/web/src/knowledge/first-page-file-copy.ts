import type { Locale } from '../paraglide/runtime.js';

export const pageFilename = 'rezics-unfinished-page.json';

const en = {
  open: 'Open draft file',
  keep: 'Keep draft file',
  pick: 'Choose your own unfinished page from this account (JSON, up to 2 MiB). Check the copy before you continue writing. Choose a notebook later.',
  scope:
    'This file keeps your title, formatting and links. To continue later, open a blank private note in this account and choose Open draft file. It won’t save the page to a notebook.',
  include: 'Include hidden text, references and Subject IDs in this copy',
  invalid: 'Check the file and account. Choose an unfinished page, up to 2 MiB. Nothing was added.',
  unsupported:
    'Keep this tab open. Check the page size (2 MiB), mentions, media, special blocks and links. Save in a notebook to keep the whole page.',
};
export const pageFileCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hant': {
    open: '開啟草稿檔',
    keep: '保留草稿檔',
    pick: '請選擇這個帳號的未完成筆記（JSON，最多 2 MiB）。核對內容後繼續寫，稍後再選筆記本。',
    scope: '檔案保留標題、格式和連結。下次用同一帳號新增空白私人筆記，選「開啟草稿檔」即可繼續寫。筆記尚未存入筆記本。',
    include: '在這份副本中保留隱藏文字、參照和條目識別碼',
    invalid: '請確認檔案和帳號。請選擇不超過 2 MiB 的未完成筆記。目前沒有加入任何內容。',
    unsupported: '請先保留這個分頁。檢查大小（最多 2 MiB）、提及、多媒體、特殊區塊和連結。可存入筆記本以保留整頁。',
  },
  'zh-Hans': {
    open: '打开草稿文件',
    keep: '保留草稿文件',
    pick: '请选择这个账号的未完成笔记（JSON，最多 2 MiB）。核对内容后继续写，稍后再选笔记本。',
    scope:
      '文件保留标题、格式和链接。下次用同一账号新建空白私人笔记，选择“打开草稿文件”即可继续写。笔记尚未存入笔记本。',
    include: '在这份副本中保留隐藏文字、引用和条目标识符',
    invalid: '请确认文件和账号。请选择不超过 2 MiB 的未完成笔记。目前没有添加任何内容。',
    unsupported: '请先保留这个标签页。检查大小（最多 2 MiB）、提及、多媒体、特殊区块和链接。可保存到笔记本以保留整页。',
  },
  de: {
    open: 'Entwurfsdatei öffnen',
    keep: 'Entwurf als Datei sichern',
    pick: 'Wähle deine unfertige Seite aus diesem Konto (JSON, bis 2 MiB). Prüfe die Kopie und schreibe weiter. Das Notizbuch wählst du später.',
    scope:
      'Die Datei enthält Titel, Formatierung und Links. Öffne später mit diesem Konto eine leere private Notiz und wähle „Entwurfsdatei öffnen“. Die Seite ist noch in keinem Notizbuch gespeichert.',
    include: 'Verborgenen Text, Verweise und Themen-IDs in diese Kopie aufnehmen',
    invalid: 'Prüfe Datei und Konto. Wähle eine unfertige Seite mit höchstens 2 MiB. Es wurde nichts eingefügt.',
    unsupported:
      'Lass diesen Tab offen. Prüfe Größe (2 MiB), Erwähnungen, Medien, Sonderblöcke und Links. Speichere die ganze Seite in einem Notizbuch.',
  },
  es: {
    open: 'Abrir archivo de borrador',
    keep: 'Guardar borrador en archivo',
    pick: 'Elige tu página sin terminar de esta cuenta (JSON, hasta 2 MiB). Revisa la copia para seguir escribiendo. Podrás elegir el cuaderno después.',
    scope:
      'El archivo conserva el título, el formato y los enlaces. Para continuar, abre una nota privada en blanco con esta cuenta y elige «Abrir archivo de borrador». La página aún no se guarda en un cuaderno.',
    include: 'Incluir el texto oculto, las referencias y los identificadores de temas en esta copia',
    invalid: 'Comprueba el archivo y la cuenta. Elige una página sin terminar de hasta 2 MiB. No se añadió nada.',
    unsupported:
      'Deja esta pestaña abierta. Revisa el tamaño (2 MiB), las menciones, los archivos multimedia, los bloques especiales y los enlaces. Guarda la página completa en un cuaderno.',
  },
  fr: {
    open: 'Ouvrir un brouillon',
    keep: 'Garder le brouillon en fichier',
    pick: 'Choisissez votre page inachevée de ce compte (JSON, 2 Mio maximum). Vérifiez la copie avant de reprendre. Vous choisirez le carnet plus tard.',
    scope:
      'Le fichier garde le titre, la mise en forme et les liens. Pour reprendre, ouvrez une note privée vierge avec ce compte et choisissez « Ouvrir un brouillon ». La page reste hors du carnet.',
    include: 'Inclure le texte masqué, les références et les identifiants des sujets dans cette copie',
    invalid: 'Vérifiez le fichier et le compte. Choisissez une page inachevée de 2 Mio maximum. Aucun ajout.',
    unsupported:
      'Gardez cet onglet ouvert. Vérifiez la taille (2 Mio), les mentions, les médias, les blocs spéciaux et les liens. Enregistrez la page entière dans un carnet.',
  },
  ja: {
    open: '下書きファイルを開く',
    keep: '下書きをファイルに保存',
    pick: 'このアカウントで書きかけのページを選びます（JSON、最大 2 MiB）。内容を確認して続きを書き、あとでノートブックを選べます。',
    scope:
      'タイトル、書式、リンクをファイルに残します。再開するときは同じアカウントで空の非公開ノートを作り、「下書きファイルを開く」を選んでください。ノートブックにはまだ保存されません。',
    include: 'このコピーに非表示のテキスト、参照、項目 ID を含める',
    invalid: 'ファイルとアカウントを確認し、2 MiB 以内の書きかけのページを選んでください。何も追加されていません。',
    unsupported:
      'このタブを開いたまま、容量（最大 2 MiB）、メンション、メディア、特殊ブロック、リンクを確認してください。ページ全体を残すにはノートブックに保存してください。',
  },
  ko: {
    open: '초안 파일 열기',
    keep: '초안을 파일로 보관',
    pick: '이 계정에서 쓰던 페이지를 선택하세요(JSON, 최대 2 MiB). 내용을 확인하고 이어 쓴 뒤 노트를 선택할 수 있습니다.',
    scope:
      '파일에 제목, 서식, 링크가 유지됩니다. 이어 쓰려면 같은 계정에서 새 비공개 노트를 열고 ‘초안 파일 열기’를 선택하세요. 노트에는 아직 저장되지 않습니다.',
    include: '이 사본에 숨긴 글, 참조, 항목 ID 포함',
    invalid: '파일과 계정을 확인하세요. 최대 2 MiB의 미완성 페이지를 선택하세요. 추가된 내용이 없습니다.',
    unsupported:
      '이 탭을 닫지 말고 용량(최대 2 MiB), 멘션, 미디어, 특수 블록, 링크를 확인하세요. 전체 페이지를 보관하려면 노트에 저장하세요.',
  },
};
