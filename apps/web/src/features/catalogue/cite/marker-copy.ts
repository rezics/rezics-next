import type { Locale } from '../../../paraglide/runtime.js';

const en = {
  studio:
    'Writing in Studio? Open Chapter drafts, choose Find in drafts and select the two projects there to look for a pasted marker.',
  title: 'Compare Cite projects',
  match: 'Full marker, ignoring case',
  files: 'Choose the earlier and revised Cite files (.json). Both stay on this device for this search.',
  scope:
    'Pick a marker under Before to search saved chapters. Check the IDs against your bibliographies. This comparison uses saved files only.',
  long: 'This marker is too long for search. Try a shorter phrase in Find in drafts.',
  hint: 'Read the sentence before editing. The same text could be a label or a citation from the revised list.',
};

export const markerCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    studio: '在 Studio 写作？打开「章节草稿」，选择「在草稿中查找」，再选取这两个项目，即可查找粘贴的引文标记。',
    title: '比较 Cite 项目',
    match: '匹配完整标记，忽略大小写',
    files: '选择修改前后的 Cite 文件（.json）。两个文件仅供本次在此设备上查找时使用。',
    scope: '从修改前的列表中选一个标记，查找已保存的章节。这里只比较文件中的内容，请对照参考文献表核实条目编号。',
    long: '标记过长。请回到「在草稿中查找」，搜索较短的片段。',
    hint: '修改前请先读完整句子。相同的文字也可能是普通标签，或已按新版列表引用。',
  },
  'zh-Hant': {
    studio: '在 Studio 寫作嗎？開啟「章節草稿」，選擇「在草稿中尋找」，再選取這兩個專案，就能尋找貼上的引文標記。',
    title: '比較 Cite 專案',
    match: '比對完整標記，不分大小寫',
    files: '選取修改前後的 Cite 檔案（.json）。兩份檔案只在這台裝置上供本次搜尋使用。',
    scope: '從修改前的清單選取標記，尋找已儲存的章節。這裡只比較檔案內容，請對照參考書目核實條目識別碼。',
    long: '標記太長。請回到「在草稿中尋找」，搜尋較短的片段。',
    hint: '修改前請先讀完整句子。相同的文字也可能是一般標籤，或已按新版清單引用。',
  },
  ja: {
    studio:
      'Studio で執筆中ですか？「章の下書き」で「下書き内を検索」を開き、同じ2つのプロジェクトを選ぶと、貼り付けた引用記号を探せます。',
    title: 'Cite プロジェクトを比較',
    match: '大文字と小文字を区別せず、引用記号全体を照合',
    files: '改訂前と改訂後の Cite ファイル（.json）を選びます。両方ともこの端末で今回の検索にのみ使用します。',
    scope:
      '改訂前の引用記号を選び、保存済みの章を検索します。比較の対象はファイルの内容だけです。ID は参考文献一覧と照合してください。',
    long: '引用記号が長すぎます。「下書き内を検索」で短い語句を検索してください。',
    hint: '編集前に文脈を確認してください。同じ文字列がラベルや改訂後の引用に使われていることもあります。',
  },
  ko: {
    studio:
      'Studio에서 집필 중인가요? 장 초안에서 초안에서 찾기를 열고 두 프로젝트를 다시 선택하면 붙여넣은 인용 표시를 찾을 수 있습니다.',
    title: 'Cite 프로젝트 비교',
    match: '대소문자를 구분하지 않고 인용 표시 전체 검색',
    files: '수정 전후의 Cite 파일(.json)을 선택하세요. 두 파일은 이 기기에서 이번 검색에만 사용합니다.',
    scope:
      '수정 전 인용 표시를 골라 저장된 장을 검색하세요. 파일 내용만 비교하므로 각 ID는 참고 문헌 목록과 대조하세요.',
    long: '인용 표시가 너무 깁니다. 초안에서 찾기로 돌아가 더 짧은 구절을 검색하세요.',
    hint: '편집하기 전에 문장을 읽어 보세요. 같은 문구가 일반 표식이거나 수정된 목록을 따른 인용일 수도 있습니다.',
  },
  de: {
    studio:
      'In Studio finden Sie eingefügte Verweise unter „Kapitelentwürfe“ → „In Entwürfen suchen“. Wählen Sie dort beide Projekte aus.',
    title: 'Cite-Projekte vergleichen',
    match: 'Ganzer Verweis, unabhängig von Groß- und Kleinschreibung',
    files:
      'Wählen Sie die frühere und die überarbeitete Cite-Datei (.json) aus. Beide bleiben für diese Suche auf diesem Gerät.',
    scope:
      'Suchen Sie mit einem früheren Verweis in den gespeicherten Kapiteln. Der Vergleich nutzt nur die Dateien. Prüfen Sie die IDs in den Literaturverzeichnissen.',
    long: 'Der Verweis ist zu lang. Suchen Sie unter „In Entwürfen suchen“ nach einem kürzeren Ausschnitt.',
    hint: 'Lesen Sie vor dem Ändern den Satz. Der Treffer kann auch eine Beschriftung oder ein Verweis aus der neuen Liste sein.',
  },
  fr: {
    studio:
      'Vous écrivez dans Studio ? Dans « Brouillons de chapitres », choisissez « Rechercher dans les brouillons », puis les deux projets pour retrouver un appel de citation.',
    title: 'Comparer des projets Cite',
    match: 'Appel complet, sans distinction de casse',
    files:
      'Choisissez les fichiers Cite (.json) avant et après révision. Tous deux restent sur cet appareil pour cette recherche.',
    scope:
      'Sélectionnez un ancien appel de citation pour le chercher dans les chapitres enregistrés. Seuls les fichiers sont comparés. Vérifiez les identifiants dans vos bibliographies.',
    long: 'Cet appel de citation est trop long. Cherchez un extrait plus court dans « Rechercher dans les brouillons ».',
    hint: 'Relisez la phrase avant de la modifier. Le même texte peut désigner un repère ou une citation de la liste révisée.',
  },
  es: {
    studio:
      '¿Escribes en Studio? Abre «Borradores de capítulos», elige «Buscar en borradores» y selecciona los dos proyectos para localizar una cita que hayas pegado.',
    title: 'Comparar proyectos de Cite',
    match: 'Marca completa, sin distinguir mayúsculas y minúsculas',
    files:
      'Elige los archivos de Cite (.json) de antes y después de la revisión. Ambos se quedan en este dispositivo para esta búsqueda.',
    scope:
      'Elige una marca anterior para buscarla en los capítulos guardados. Solo se comparan los archivos. Comprueba los identificadores en tus bibliografías.',
    long: 'La marca es demasiado larga. Usa un fragmento más corto en «Buscar en borradores».',
    hint: 'Lee la frase antes de editarla. El mismo texto podría ser una etiqueta o una cita de la lista revisada.',
  },
};
