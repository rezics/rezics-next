import type { Locale } from '../paraglide/runtime.js';

const en = {
  proof: 'Paper proof',
  print: 'Print proof',
  large: 'Larger type',
  blank: 'Blank page before chapter',
  driver:
    'Each chapter starts a new page. Check page numbers, sides and margins in print preview. They vary by printer. Turn off browser headers and footers and choose a private destination.',
  failed: 'Print preview could not open. Check your browser’s print settings and try again.',
  limit: 'This proof is too large. Choose fewer chapters or use the text file.',
};

export const proofCopy: Record<Locale, typeof en> = {
  en,
  'zh-Hans': {
    proof: '预览校样',
    print: '打印校样',
    large: '大号字体',
    blank: '本章前插入空白页',
    driver:
      '每章另起一页。页码、左右页和页边距因打印机而异，请在打印预览中核对。关闭浏览器页眉和页脚，选择私密的打印或保存位置。',
    failed: '无法打开打印预览。请检查浏览器打印设置后重试。',
    limit: '校样过大。请减少章节或改用文本文件。',
  },
  'zh-Hant': {
    proof: '預覽校樣',
    print: '列印校樣',
    large: '較大字體',
    blank: '在此章前插入空白頁',
    driver:
      '每章另起一頁。頁碼、左右頁和邊界因印表機而異，請在預覽列印中核對。關閉瀏覽器頁首和頁尾，選擇私密的列印或儲存位置。',
    failed: '無法開啟預覽列印。請檢查瀏覽器列印設定後再試。',
    limit: '校樣過大。請減少章節或改用文字檔。',
  },
  ja: {
    proof: '校正刷り',
    print: '校正刷りを印刷',
    large: '大きな文字',
    blank: 'この章の前に白紙を挿入',
    driver:
      '各章の前で改ページします。ページ番号、左右の配置、余白はプリンターによって異なるため印刷プレビューで確認してください。ブラウザーのヘッダーとフッターをオフにし、非公開の出力先を選んでください。',
    failed: '印刷プレビューを開けません。ブラウザーの印刷設定を確認して再試行してください。',
    limit: '校正刷りが大きすぎます。章を減らすかテキストファイルを使ってください。',
  },
  ko: {
    proof: '교정본 미리보기',
    print: '교정본 인쇄',
    large: '큰 글자',
    blank: '이 장 앞에 빈 페이지 삽입',
    driver:
      '각 장은 새 페이지에서 시작합니다. 프린터에 따라 페이지 번호, 좌우 배치와 여백이 달라지므로 인쇄 미리보기에서 확인하세요. 브라우저 머리글과 바닥글을 끄고 비공개로 출력할 곳을 선택하세요.',
    failed: '인쇄 미리보기를 열 수 없습니다. 브라우저 인쇄 설정을 확인한 후 다시 시도하세요.',
    limit: '교정본이 너무 큽니다. 장을 줄이거나 텍스트 파일을 사용하세요.',
  },
  de: {
    proof: 'Druckvorschau',
    print: 'Probedruck',
    large: 'Größere Schrift',
    blank: 'Leerseite vor diesem Kapitel',
    driver:
      'Jedes Kapitel beginnt auf einer neuen Seite. Prüfe Nummerierung, linke und rechte Seiten sowie Ränder in der Druckvorschau. Sie hängen vom Drucker ab. Deaktiviere die Kopf- und Fußzeilen des Browsers und wähle ein privates Ziel.',
    failed: 'Druckvorschau nicht verfügbar. Prüfe die Druckeinstellungen des Browsers und versuche es erneut.',
    limit: 'Der Probedruck ist zu groß. Wähle weniger Kapitel oder verwende die Textdatei.',
  },
  fr: {
    proof: 'Épreuve papier',
    print: 'Imprimer l’épreuve',
    large: 'Grands caractères',
    blank: 'Page blanche avant ce chapitre',
    driver:
      'Chaque chapitre commence sur une nouvelle page. Dans l’aperçu avant impression, vérifiez les numéros, le recto verso et les marges qui varient selon l’imprimante. Désactivez les en-têtes et pieds de page du navigateur et choisissez une destination privée.',
    failed: 'Impossible d’ouvrir l’aperçu. Vérifiez les paramètres d’impression du navigateur et réessayez.',
    limit: 'Épreuve trop volumineuse. Réduisez le nombre de chapitres ou utilisez le fichier texte.',
  },
  es: {
    proof: 'Prueba en papel',
    print: 'Imprimir prueba',
    large: 'Letra grande',
    blank: 'Página en blanco antes del capítulo',
    driver:
      'Cada capítulo empieza en una página nueva. Revisa la numeración, las caras y los márgenes en la vista previa de impresión. Varían según la impresora. Desactiva los encabezados y pies del navegador y elige un destino privado.',
    failed: 'No se pudo abrir la vista previa. Revisa los ajustes de impresión del navegador e inténtalo de nuevo.',
    limit: 'La prueba es demasiado grande. Elige menos capítulos o usa el archivo de texto.',
  },
};
