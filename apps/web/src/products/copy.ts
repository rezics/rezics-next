import type { Locale } from '../paraglide/runtime.js';
import type { ProductId } from '../shell/product-navigation';

type DirectoryCopy = {
  find: string;
  findTool: string;
  publicExamples: string;
  noMatch: string;
  writing: string;
  showAll: string;
  help: string;
  access: string;
  returning: string;
  directLink: string;
  sites: string;
  signIn: string;
  reading: string;
  community: string;
  guides: string;
  example: string;
  unavailable: string;
  imports: string;
  shortGuides: string;
  openFile: string;
  pickSource: string;
  filter: string;
  noSource: string;
  folder: string;
  project: string;
  openOriginal: string;
  activeTitle: string;
  tasks: Record<ProductId, string>;
};

export const directoryCopy: Record<Locale, DirectoryCopy> = {
  en: {
    findTool: 'Find a tool',
    publicExamples: 'Examples from public Zones',
    find: 'Find a product or task',
    noMatch: 'No match. Try a tool, a task or a file type.',
    writing: 'Writing',
    showAll: 'Show all products',
    imports: 'Imports',
    shortGuides: 'Guides',
    openFile: 'Open an export',
    pickSource: 'Choose a source, then select your file in the tool. Some imports need extra permissions.',
    filter: 'Filter by source or format',
    noSource: 'No matching source. Try a file type such as CSV or JSON.',
    folder: 'Markdown folder',
    project: 'Cite project',
    openOriginal: 'Open the original file first',
    activeTitle: 'Choose the active title',
    reading: 'Reading',
    community: 'Community',
    help: 'Help & direct links',
    access:
      'Use your REZICS account for private work. If a tool is unavailable, check which account you’re using. Some tools need extra permissions.',
    returning:
      'Bookmark a product or copy its start link in the current language. The link opens the product without sharing your work.',
    directLink: 'Product link on REZICS',
    sites:
      'Choose a product to stay on REZICS, or open its website using the address below it. You may need to sign in again.',
    signIn: 'Sign-in required',
    guides: 'Topic guides',
    example:
      'A book club can publish chapter notes and a games group can explain its house rules. Each Zone has its own pages and menu.',
    unavailable: 'Public guides are unavailable right now.',
    tasks: {
      notes: 'Write a note and download it or sign in to save it.',
      studio: 'Draft a chapter and preview what readers will see.',
      dialogue: 'Review a conversation and remove personal details.',
      research: 'Check a claim against passages from several sources.',
      compare: 'See how two editions differ in language, date or publisher.',
      cite: 'Cite a page or timestamp and build a bibliography.',
      lists: 'Follow a reading order or make a list with your own notes.',
      rank: 'Reorder a board and compare your picks with the original.',
      worlds: 'Explore a story map at a chosen point in time.',
    },
  },
  'zh-Hant': {
    findTool: '找工具',
    publicExamples: '公開專區範例',
    find: '尋找產品或功能',
    noMatch: '找不到相符的項目。試試工具、功能或檔案格式。',
    writing: '寫作',
    showAll: '顯示全部產品',
    imports: '匯入',
    shortGuides: '指南',
    openFile: '開啟匯出的檔案',
    pickSource: '先選來源，再到對應工具中選擇檔案。部分匯入需要額外權限。',
    filter: '依來源或格式篩選',
    noSource: '找不到相符的來源。試試 CSV 或 JSON 等檔案格式。',
    folder: 'Markdown 資料夾',
    project: '引用專案',
    openOriginal: '先開啟原始檔案',
    activeTitle: '選擇進行中的作品',
    reading: '閱讀',
    community: '社群',
    help: '說明與直接連結',
    access: '登入 REZICS 帳號即可處理私人內容。如果某項工具無法使用，請確認目前登入的帳號。有些工具需要額外權限。',
    returning: '將產品加入書籤，或複製目前語言的首頁連結。連結只會開啟產品，不會分享你的內容。',
    directLink: 'REZICS 產品連結',
    sites: '選擇產品即可在 REZICS 開啟，也可點選下方的網址前往專屬網站。你可能需要重新登入。',
    signIn: '需登入',
    guides: '主題指南',
    example: '讀書會可以發布各章筆記，遊戲社團也能介紹自訂規則。每個 Zone 都有自己的頁面和選單。',
    unavailable: '目前無法載入公開指南。',
    tasks: {
      notes: '寫一則隨記，下載副本或登入儲存。',
      studio: '撰寫章節草稿，預覽讀者看到的內容。',
      dialogue: '檢查對話內容，移除私人資訊。',
      research: '比對多個來源的段落，查證一項說法。',
      compare: '比較兩個版本的語言、日期或出版社。',
      cite: '標註引用的頁碼或時間點，整理參考書目。',
      lists: '瀏覽公開收藏集，或編排自己的閱讀清單。',
      rank: '重排榜單，再與原本的排名比較。',
      worlds: '在地圖集裡切換時間，看看世界如何改變。',
    },
  },
  'zh-Hans': {
    findTool: '找工具',
    publicExamples: '公开专区示例',
    find: '查找产品或功能',
    noMatch: '没有匹配项。试试工具、功能或文件格式。',
    writing: '写作',
    showAll: '显示全部产品',
    imports: '导入',
    shortGuides: '指南',
    openFile: '打开导出的文件',
    pickSource: '先选来源，再到对应工具中选择文件。部分导入需要额外权限。',
    filter: '按来源或格式筛选',
    noSource: '找不到相符的来源。试试 CSV 或 JSON 等文件格式。',
    folder: 'Markdown 文件夹',
    project: '引用项目',
    openOriginal: '先打开原始文件',
    activeTitle: '选择进行中的作品',
    reading: '阅读',
    community: '社区',
    help: '帮助与直达链接',
    access: '登录 REZICS 账号即可处理私人内容。如果某项工具无法使用，请确认当前登录的账号。有些工具需要额外权限。',
    returning: '将产品加入书签，或复制当前语言的首页链接。链接只会打开产品，不会分享你的内容。',
    directLink: 'REZICS 产品链接',
    sites: '选择产品即可在 REZICS 打开，也可点击下方的网址前往专属网站。你可能需要重新登录。',
    signIn: '需登录',
    guides: '主题指南',
    example: '读书会可以发布章节笔记，游戏社团也能介绍自定规则。每个 Zone 都有自己的页面和菜单。',
    unavailable: '暂时无法加载公开指南。',
    tasks: {
      notes: '写一条随记，下载副本或登录保存。',
      studio: '撰写章节草稿，预览读者看到的内容。',
      dialogue: '检查对话内容，移除私人信息。',
      research: '对照多个来源的段落，核实一项说法。',
      compare: '比较两个版本的语言、日期或出版社。',
      cite: '标注引用的页码或时间点，整理参考文献。',
      lists: '浏览公开收藏集，或编排自己的阅读清单。',
      rank: '重新排列榜单，与原排名比较。',
      worlds: '在地图集中切换时间，看看世界如何变化。',
    },
  },
  ja: {
    findTool: 'ツール検索',
    publicExamples: '公開ゾーンの例',
    find: '製品や機能を探す',
    noMatch: '一致する項目がありません。ツール名や機能、ファイル形式をお試しください。',
    writing: '執筆',
    showAll: 'すべての製品を表示',
    imports: '取込',
    shortGuides: 'ガイド',
    openFile: '書き出したファイルを開く',
    pickSource: '移行元を選び、移動先のツールでファイルを選択します。一部の取り込みには追加の権限が必要です。',
    filter: '移行元や形式で絞り込む',
    noSource: '一致する移行元がありません。CSV や JSON などの形式でお試しください。',
    folder: 'Markdown フォルダ',
    project: '引用プロジェクト',
    openOriginal: '先に元のファイルを開く',
    activeTitle: '進行中の作品を選ぶ',
    reading: '読書',
    community: 'コミュニティ',
    help: 'ヘルプと直接リンク',
    access:
      '非公開の作業には REZICS アカウントを使います。ツールが使えないときは、ログイン中のアカウントをご確認ください。追加の権限が必要な場合もあります。',
    returning:
      'ブックマークに追加するか、現在の言語で開くリンクをコピーできます。リンクを共有しても作業内容は公開されません。',
    directLink: 'REZICS 内のリンク',
    sites:
      'プロダクト名を選ぶと REZICS 内で開きます。下のアドレスから専用サイトを開く場合は、再度ログインが必要なことがあります。',
    signIn: 'ログインが必要',
    guides: 'テーマ別ガイド',
    example:
      '読書会なら章ごとのメモ、ゲーム仲間なら独自のルールを掲載できます。ゾーンごとにページとメニューを設定できます。',
    unavailable: '現在、公開ガイドを読み込めません。',
    tasks: {
      notes: 'メモを書いてダウンロードするか、ログインして保存する。',
      studio: '章の下書きを書き、読者にどう見えるか確認する。',
      dialogue: '会話を確認し、個人情報を取り除く。',
      research: '複数の資料の記述を照らし合わせて主張を検証する。',
      compare: '二つの版の言語、刊行日、出版社を比較する。',
      cite: '引用箇所のページや時刻を指定して参考文献をまとめる。',
      lists: 'おすすめの順番で読むか、自分のメモ付きリストを作る。',
      rank: 'ボードの項目を並べ替え、元の順位と比較する。',
      worlds: '物語の時点を選んで、そのときの地図を探索する。',
    },
  },
  ko: {
    findTool: '도구 찾기',
    publicExamples: '공개 존 예시',
    find: '제품 또는 기능 찾기',
    noMatch: '일치하는 항목이 없습니다. 도구, 기능 또는 파일 형식으로 찾아보세요.',
    writing: '글쓰기',
    showAll: '모든 제품 보기',
    imports: '가져오기',
    shortGuides: '가이드',
    openFile: '내보낸 파일 열기',
    pickSource: '출처를 고른 뒤 해당 도구에서 파일을 선택하세요. 추가 권한이 필요한 경우도 있어요.',
    filter: '출처 또는 형식으로 필터링',
    noSource: '일치하는 출처가 없어요. CSV나 JSON 같은 파일 형식을 입력해 보세요.',
    folder: 'Markdown 폴더',
    project: '인용 프로젝트',
    openOriginal: '원본 파일 먼저 열기',
    activeTitle: '진행 중인 작품 선택',
    reading: '독서',
    community: '커뮤니티',
    help: '도움말 및 바로가기',
    access:
      '비공개 작업에는 REZICS 계정이 필요합니다. 도구를 사용할 수 없다면 로그인한 계정을 확인하세요. 별도 권한이 필요한 도구도 있습니다.',
    returning:
      '제품을 북마크하거나 현재 언어로 열리는 시작 링크를 복사하세요. 링크를 공유해도 작업 내용은 공개되지 않습니다.',
    directLink: 'REZICS 제품 링크',
    sites: '제품을 선택하면 REZICS에서 열립니다. 아래 주소로 전용 사이트를 열면 다시 로그인해야 할 수 있습니다.',
    signIn: '로그인 필요',
    guides: '주제별 가이드',
    example:
      '독서 모임은 장별 메모를 게시하고 게임 모임은 자체 규칙을 소개할 수 있어요. 각 존은 고유한 페이지와 메뉴를 갖습니다.',
    unavailable: '지금은 공개 가이드를 불러올 수 없습니다.',
    tasks: {
      notes: '메모를 쓰고 내려받거나 로그인해서 저장하세요.',
      studio: '한 장을 쓰고 독자에게 어떻게 보일지 미리 보세요.',
      dialogue: '대화 내용을 검토하고 개인 정보를 지우세요.',
      research: '여러 출처의 구절을 대조해 주장을 검증하세요.',
      compare: '두 판본의 언어, 발행일, 출판사를 비교하세요.',
      cite: '쪽수나 시각을 표시하고 참고 문헌을 정리하세요.',
      lists: '추천 순서로 읽거나 메모가 담긴 목록을 만드세요.',
      rank: '보드를 재정렬하고 원래 순위와 비교하세요.',
      worlds: '이야기 속 한 시점을 골라 지도를 탐색하세요.',
    },
  },
  de: {
    findTool: 'Tool finden',
    publicExamples: 'Beispiele aus öffentlichen Zonen',
    find: 'Produkt oder Aufgabe suchen',
    noMatch: 'Kein Treffer. Versuche es mit einem Werkzeug, einer Aufgabe oder einem Dateityp.',
    writing: 'Schreiben',
    showAll: 'Alle Produkte anzeigen',
    imports: 'Import',
    shortGuides: 'Ratgeber',
    openFile: 'Export öffnen',
    pickSource:
      'Wähle die Quelle aus und öffne die Datei im passenden Tool. Einige Importe erfordern zusätzliche Rechte.',
    filter: 'Nach Quelle oder Format filtern',
    noSource: 'Keine passende Quelle. Versuche es mit einem Format wie CSV oder JSON.',
    folder: 'Markdown-Ordner',
    project: 'Zitationsprojekt',
    openOriginal: 'Zuerst die Originaldatei öffnen',
    activeTitle: 'Aktiven Titel wählen',
    reading: 'Lesen',
    community: 'Community',
    help: 'Hilfe und Direktlinks',
    access:
      'Für private Inhalte brauchst du dein REZICS-Konto. Prüfe bei Problemen, mit welchem Konto du angemeldet bist. Einige Werkzeuge erfordern zusätzliche Rechte.',
    returning:
      'Setze ein Lesezeichen oder kopiere den Startlink in der aktuellen Sprache. Der Link öffnet das Produkt, ohne deine Inhalte zu teilen.',
    directLink: 'Produktlink auf REZICS',
    sites:
      'Wähle ein Produkt, um auf REZICS zu bleiben. Über die Adresse darunter öffnest du die eigene Website des Produkts. Dort musst du dich eventuell erneut anmelden.',
    signIn: 'Anmeldung nötig',
    guides: 'Themenführer',
    example:
      'Ein Lesekreis kann Kapitelnotizen veröffentlichen, eine Spielrunde ihre Hausregeln. Jede Zone hat eigene Seiten und ein eigenes Menü.',
    unavailable: 'Öffentliche Themenführer sind gerade nicht verfügbar.',
    tasks: {
      notes: 'Schreibe eine Notiz und lade sie herunter oder melde dich zum Speichern an.',
      studio: 'Schreibe ein Kapitel und prüfe es in der Leseansicht.',
      dialogue: 'Prüfe ein Gespräch und entferne persönliche Angaben.',
      research: 'Prüfe eine Behauptung anhand von Passagen aus mehreren Quellen.',
      compare: 'Vergleiche Sprache, Datum oder Verlag zweier Ausgaben.',
      cite: 'Gib eine Seite oder Zeitmarke an und erstelle ein Quellenverzeichnis.',
      lists: 'Folge einer Leseliste oder erstelle eine eigene mit Notizen.',
      rank: 'Ordne ein Board neu und vergleiche deine Rangfolge mit dem Original.',
      worlds: 'Erkunde eine Karte zu einem bestimmten Zeitpunkt der Geschichte.',
    },
  },
  fr: {
    findTool: 'Un outil…',
    publicExamples: 'Exemples de zones publiques',
    find: 'Trouver un produit ou une fonction',
    noMatch: 'Aucun résultat. Essayez un outil, une fonction ou un format de fichier.',
    writing: 'Écriture',
    showAll: 'Afficher tous les produits',
    imports: 'Importer',
    shortGuides: 'Guides',
    openFile: 'Ouvrir un export',
    pickSource:
      'Choisissez la source, puis le fichier dans l’outil. Certaines importations exigent des droits supplémentaires.',
    filter: 'Filtrer par source ou format',
    noSource: 'Aucune source ne correspond. Essayez un format comme CSV ou JSON.',
    folder: 'Dossier Markdown',
    project: 'Projet de citations',
    openOriginal: 'Ouvrir d’abord le fichier d’origine',
    activeTitle: 'Choisir un titre en cours',
    reading: 'Lecture',
    community: 'Communauté',
    help: 'Aide et liens directs',
    access:
      'Utilisez votre compte REZICS pour vos travaux privés. Si un outil est indisponible, vérifiez le compte utilisé. Certains outils exigent des droits supplémentaires.',
    returning:
      'Ajoutez un produit à vos favoris ou copiez son lien dans la langue actuelle. Le lien ouvre le produit sans partager votre travail.',
    directLink: 'Lien du produit sur REZICS',
    sites:
      'Choisissez un produit pour rester sur REZICS ou ouvrez son site via l’adresse indiquée sous son nom. Vous devrez peut-être vous reconnecter.',
    signIn: 'Connexion requise',
    guides: 'Guides thématiques',
    example:
      'Un cercle de lecture peut publier des notes par chapitre et un club de jeux ses règles maison. Chaque zone a ses propres pages et son menu.',
    unavailable: 'Les guides publics sont indisponibles pour le moment.',
    tasks: {
      notes: 'Écrivez une note et téléchargez-la ou connectez-vous pour l’enregistrer.',
      studio: 'Rédigez un chapitre et voyez ce que liront vos lecteurs.',
      dialogue: 'Relisez une conversation et retirez les informations personnelles.',
      research: 'Vérifiez une affirmation à partir de passages de plusieurs sources.',
      compare: 'Comparez la langue, la date ou la maison d’édition de deux éditions.',
      cite: 'Citez une page ou un instant précis et créez une bibliographie.',
      lists: 'Suivez un parcours de lecture ou créez votre liste annotée.',
      rank: 'Réorganisez un tableau et comparez votre classement à l’original.',
      worlds: 'Explorez une carte à un moment précis du récit.',
    },
  },
  es: {
    findTool: 'Herramienta…',
    publicExamples: 'Ejemplos de zonas públicas',
    find: 'Buscar un producto o una tarea',
    noMatch: 'Sin resultados. Prueba con una herramienta, tarea o tipo de archivo.',
    writing: 'Escritura',
    showAll: 'Ver todos los productos',
    imports: 'Importar',
    shortGuides: 'Guías',
    openFile: 'Abrir una exportación',
    pickSource:
      'Elige el origen y selecciona el archivo en la herramienta. Algunas importaciones requieren permisos adicionales.',
    filter: 'Filtrar por origen o formato',
    noSource: 'No hay coincidencias. Prueba con un formato como CSV o JSON.',
    folder: 'Carpeta Markdown',
    project: 'Proyecto de citas',
    openOriginal: 'Abre primero el archivo original',
    activeTitle: 'Elige el título en curso',
    reading: 'Lectura',
    community: 'Comunidad',
    help: 'Ayuda y enlaces directos',
    access:
      'Usa tu cuenta de REZICS para trabajar en privado. Si una herramienta no está disponible, comprueba qué cuenta usas. Algunas requieren permisos adicionales.',
    returning:
      'Guarda el producto en favoritos o copia el enlace de inicio en el idioma actual. El enlace abre el producto sin compartir tu trabajo.',
    directLink: 'Enlace del producto en REZICS',
    sites:
      'Elige un producto para seguir en REZICS o abre su sitio web con la dirección que aparece debajo. Puede que tengas que iniciar sesión de nuevo.',
    signIn: 'Requiere iniciar sesión',
    guides: 'Guías temáticas',
    example:
      'Un club de lectura puede publicar notas por capítulo y un grupo de juegos sus propias reglas. Cada zona tiene sus páginas y su menú.',
    unavailable: 'Las guías públicas no están disponibles en este momento.',
    tasks: {
      notes: 'Escribe una nota y descárgala o inicia sesión para guardarla.',
      studio: 'Escribe un capítulo y revisa cómo lo verán tus lectores.',
      dialogue: 'Revisa una conversación y elimina los datos personales.',
      research: 'Contrasta una afirmación con pasajes de varias fuentes.',
      compare: 'Compara el idioma, la fecha o la editorial de dos ediciones.',
      cite: 'Cita una página o un momento preciso y crea una bibliografía.',
      lists: 'Sigue un orden de lectura o crea una lista con tus notas.',
      rank: 'Reordena un tablero y compara tu clasificación con la original.',
      worlds: 'Explora un mapa en un momento concreto de la historia.',
    },
  },
};
