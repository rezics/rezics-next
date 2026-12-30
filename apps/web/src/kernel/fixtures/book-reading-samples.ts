// Original reading samples. The indexed edition supplies chapter labels, never the generated prose.
// Deal phrases without replacement so adjacent scenes differ. The chapter number alone determines the
// sequence, independent of UI language, request order, or whether another page evicted the document.
function chapterDecks(chapter: number) {
  let seed = Math.imul(chapter, 2_654_435_761);
  return function deck<T>(items: readonly T[]) {
    let bag: T[] = [];
    return () => {
      if (!bag.length) bag = [...items];
      seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
      return bag.splice(Math.floor((seed / 2 ** 32) * bag.length), 1)[0]!;
    };
  };
}

const courtyardScenes = [
  '風從庭前過，替窗下的人翻了一頁書。她伸手去按，卻有一瓣桃花先落在紙上，恰恰遮住一個「歸」字。',
  '次日清早，她拿了書往園裡去。昨夜風大，滿地花瓣都濕了。惟獨書裡那一瓣還是乾的，帶著一點墨香。',
  '廊下有人喚她。回頭看時，只見竹簾微動，一隻燕子貼著簷角飛了出去。石階上擱著一封沒有封口的信。',
  '信紙上並無一字，迎著日光，才看出一行細細的針腳。她把紙反過來，認出那是母親從前繡過的花樣。',
  '針線匣在西屋的櫃頂，已經多年沒有人動了。她搬來一張矮凳，剛要去取，身後便有人替她扶住了凳子。',
  '「那年繡到這裡，天便黑了。」老人指著半枝桃花說。她等著聽下文，老人卻叫她先去把窗子推開。',
  '窗外那株桃樹，從這裡看去，枝條正好接上繡片缺了的半邊。兩個人一時都笑了，誰也沒說話。',
  '到了掌燈時分，她把信和繡片一同夾進書裡。合上書以前，又將那一瓣桃花往旁邊挪了挪。',
];

const letters = [
  '你的信和新茶一同到了。拆開時，茶末落在紙上，正巧把那一行「幾時回來」染成了淡綠色。看來這話連春天也要問我一遍。',
  '問我幾時回來，倒是難住了我。這裡的船要等潮水，潮水要等月亮。我只好天天隔著一枝梨花，替你望著天。今晚，月亮又圓了一點。',
  '院裡新添了一窩小燕子。母親叫我別動窗戶，免得驚著牠們。如今我進出都走後門，倒像是牠們借了一間屋子給我住。',
  '你信裡畫的那扇門，我在舊圖上找到了。門外果然有一道橋，橋頭卻添了一棵樹。我記得那兒向來只有一口井，井水涼得能冰西瓜。',
  '橋頭的樹是你走後種的。那日井裡映著一朵雲，我失手把銀簪子掉了下去。若有人問起，便說我拿簪子換了雲罷。你可別笑我。',
  '託船家送來一包蓮子。紅線扎的留給你，青線扎的拿去種。若是分不清顏色，索性全種了，明年我回來陪你吃，就在那口老井旁邊。',
  '兩包都種了。你既這樣說，我便把明年的今日記在曆上。到時候少一朵花也罷，少一個人可不成。這張紙條我可要好好收著。',
  '此間落了第一場雪。我拿小碟盛了一點放在窗臺上，想著畫完了便寫信給你。誰知畫上還白著，碟裡已是一汪水了。',
  '剛才有人來報，說南邊來的船已經靠了岸。我帶著兩把傘趕去接你，走到橋上才想起來，今日並沒有下雨，連雲影也沒有一片。',
  '兩把傘都用上了。到家時天色已晚，你忙著點燈，我忙著看那一缸才冒尖兒的荷葉，竟忘了問你收到我末一封信沒有。',
];

export function courtyardChapter(chapter: number, illustration: string): string[] {
  const letter = letters[chapter - 61];
  if (letter) return [letter];

  const deck = chapterDecks(chapter);
  const place = deck([
    '白石橋',
    '水閣',
    '聽雨軒',
    '茶寮',
    '南書房',
    '繡樓',
    '西廊',
    '荷塘',
    '月洞門',
    '桃花渡',
    '後園',
    '梨香院',
    '竹塢',
    '北山亭',
    '鐘樓',
    '舊學堂',
  ]);
  const name = deck([
    '素琴',
    '秋禾',
    '蘅娘',
    '蓉姐兒',
    '沈婆婆',
    '月嬋',
    '阿蘭',
    '秀姑',
    '雁聲',
    '小滿',
    '三姨',
    '陳嬸',
    '竹青',
    '芸香',
    '蕙心',
    '七娘',
  ]);
  const keepsake = deck([
    '半幅山水',
    '一把白紙扇',
    '一支舊玉簪',
    '一封家書',
    '一張琴譜',
    '一方藍手帕',
    '一張花箋',
    '兩枚銅錢',
    '一小盒胭脂',
    '一面菱花鏡',
    '一串鑰匙',
    '一張船票',
    '一截紅線',
    '一卷舊詩',
    '一隻瓷燕子',
  ]);
  const season = deck(['穀雨', '端午', '霜降', '清明', '中秋', '芒種', '小寒', '重陽', '立春', '七夕', '冬至', '上元']);
  const sound = deck([
    '賣花人的吆喝',
    '漁船上的笑語',
    '雨打芭蕉的聲音',
    '晚課的鐘聲',
    '兩三聲鳥鳴',
    '一陣簫聲',
    '水拍船舷的聲音',
    '小孩子的讀書聲',
    '鄰家搗衣的聲音',
    '竹葉的沙沙聲',
  ]);
  const light = deck([
    '水面上的波紋',
    '牆頭的瓦松',
    '一盞低垂的紗燈',
    '屋簷下的蛛網',
    '窗紙上的竹影',
    '亭子裡的石桌',
    '一池浮萍',
    '門上褪色的春聯',
    '階前的苔痕',
    '案頭的白瓷瓶',
  ]);
  const memory = deck([
    '有個小丫頭踮著腳要去夠簾子上的流蘇，兩手都伸得筆直，還差那麼一點兒。',
    '隔岸有兩個孩子在放紙鳶。線放得太遠，紙鳶已看不見了，倒是兩個孩子的影子還在水裡跑。',
    '巷口簷下掛著新糊的燈籠，裡頭還沒有點蠟燭，借了天光，遠望便覺得亮。',
    '看門的人正彎腰給一隻花貓梳毛，梳一下，貓就往前挪半步，到後來兩個都到了門外。',
    '船上的人把一籃果子遞上岸來，岸上的人又遞了一籃回去。兩下裡都嫌對方給得多。',
    '小販在路口攤開一幅畫，四角各壓一顆青杏。過路的孩子只管數杏子，大人卻湊過去看畫。',
    '裁衣裳的師傅捏著兩塊青緞子，說是顏色差得遠。把兩塊疊在一處，才看出深淺來。',
    '黃狗趴在階上打盹，太陽照到鼻尖就皺一皺眉，過一會兒，終於捨得翻了個身。',
    '兩個人隔窗下棋，一個人在裡，一個人在外。窗臺窄，吃掉的棋子只好往袖子裡藏。',
    '擔水人歇在樹下。風一吹，滿樹的葉子都在桶裡顫起來，閃得人睜不開眼睛。',
    '有人把洗過的白布曬在長竿上，一匹挨著一匹。穿過去的時候，恍惚以為自己也走在雲裡。',
    '一艘快船從橋洞裡鑽了出來。梢公頭上還別著根草，船頭倒已端端正正地擺好了一桌酒席。',
  ]);
  const note = deck([
    '那時候人人都說記得，真要問是哪一天，十個人倒有十個說法。',
    '這話她小時候聽過幾十遍，從前只顧聽熱鬧，今日才聽出了別的意思。',
    '她輕輕把那一頁壓平。紙薄得很，隔頁的墨跡透過來，恰好接在這一句後頭。',
    '當時也沒覺出什麼好來。如今閉著眼睛，竟能把一草一木的位置都指給人看。',
    '有心記下的話早忘了，這一點無關緊要的事，過了許多年，還記得清清楚楚。',
    '母親的字寫到這裡忽然小了，像是怕人聽見，湊到她耳朵邊來說的。',
    '她把鉛粉從紙上抖落，底下露出一道極淡的細線，曲曲折折，一直通到紙外去。',
    '墨色一深一淺，看得出是先寫下來，隔了好些日子又添上去的。',
    '話說到這裡就斷了。留白處有一隻極小的蝴蝶，兩隻翅膀還沒來得及填色。',
    '她也想添上一筆，提起筆來卻又捨不得，只在旁邊另放了一張素紙。',
  ]);

  const opening =
    courtyardScenes[chapter - 1] ??
    `那年${season()}前後，${name()}從${place()}捎來${keepsake()}。她這才想起，母親的舊冊子裡也曾提起過這件事。`;
  const paragraphs = [`試讀示例｜${opening}`];
  if (chapter === 2)
    paragraphs.push(
      '她把花瓣托在手心，沿著水邊慢慢地找。桃樹倒有七八株，花也開得正好，只是沒有一朵像書裡的這樣，從花心到尖上，細細地生著一道白紋。',
      '「姑娘找什麼呢？」',
      '隔著一池新水，有人把竹篙往岸邊一點。船頭轉了半個圈兒，一張曬得紅通通的圓臉，從一大捆才割下來的蘆葦後面露了出來。',
      '她把書舉高了一些。那人只瞧見封皮，便笑道：「我認得它。你母親在園子裡住的那年，日日帶著這本書。她說這園子一年有三百六十五天，少記了一天，來年就再也尋不著了。」',
      '她原以為那是一本花譜，聽了這話，便就近坐在石頭上，從頭讀了起來。',
    );
  if (chapter === 3)
    paragraphs.push(
      '信裡另夾著一張折了四折的舊書頁，空白處寫著兩行小字。',
      '> 一庭春雨收殘墨，半卷桃花帶水痕。\n> 借問隔溪雙燕子，去年曾叩幾家門？',
      `![《紅樓夢》程甲本第八回插圖](${illustration})`,
      '她把書頁攤在膝上，先看畫中人，又把那首小詩讀了一遍。',
    );

  const entry = deck([
    () => `${name()}記得最清楚的是${place()}。每到${season()}，她總要陪母親往那裡走一趟。`,
    () => `「你還記得${place()}嗎？」${name()}問道，「你小時候，總愛躲在那裡聽${sound()}。」`,
    () => `又一頁，紙上只畫了${keepsake()}。細看才發覺紙邊還有一個名字，依稀是${name()}的筆跡。`,
    () => `${season()}那日，從${place()}回來的路上，她們聽見了${sound()}。`,
    () => `母親在${place()}住過半個月。那半個月裡，${name()}隔三差五要來一趟，回回都帶著${keepsake()}。`,
    () => `「那就留給${name()}罷。」母親指著畫上的${place()}說，「那地方她最熟。」`,
    () => `輪到${name()}說起舊事，旁人都靜了下來。她說那時從${place()}往東走，走不到百步便能聽見${sound()}。`,
    () => `畫裡的${light()}叫她想起了${place()}。她在那兒也見過這樣的光景，只是一時說不準是哪一年。`,
    () => `「那是${season()}過後的第三天，我親眼瞧見的。」末尾署著${name()}的小名，旁邊歪歪斜斜畫了${keepsake()}。`,
    () => `冊子裡另收著${name()}寄來的短箋。頭一句便問${place()}可還是老樣子，後面幾行卻都在說${light()}。`,
    () => `過了許久，她才辨明那是${place()}。畫的人站得高，連${light()}都收進了尺把寬的紙裡。`,
    () => `「${place()}那條小路，${season()}時走過一回。」${name()}歇了一歇，又說，「路上還碰見一樁趣事。」`,
  ]);
  const aim = chapter === 91 ? 51_000 : 4_300 + ((chapter * 1297) % 3_250);
  let length = paragraphs.join('').length;
  while (length < aim) {
    const first = entry()();
    const glimpse = `${memory()}${note()}`;
    if (first.startsWith('「') || length % 3 === 0) paragraphs.push(first, glimpse);
    else paragraphs.push(first + glimpse);
    length += first.length + glimpse.length;
  }
  paragraphs.push(
    `等她合上冊子，${light()}已經隱入暮色。遠遠傳來${sound()}，一聲近，一聲遠。她在${place()}那一頁夾了一根細細的草莖，留待明日再看。`,
  );
  return paragraphs;
}

export function registerChapter(chapter: number, opening: readonly string[]) {
  const deck = chapterDecks(chapter);
  const pier = deck([
    'the salt pier',
    'the lower ferry',
    'Miller’s Cut',
    'the windward quay',
    'the old customs shed',
    'the breakwater',
    'the net loft',
    'the boatyard',
    'the western lock',
    'the headland',
    'the watch house',
    'the bell tower',
  ]);
  const name = deck([
    'Mara',
    'Joseph',
    'Isabel',
    'Nell',
    'Francis',
    'Annika',
    'Lucien',
    'Edwin',
    'Pia',
    'Ben',
    'Rachel',
    'Elias',
  ]);
  const clue = deck([
    'a broken piece of green glass',
    'a letter folded into a square',
    'a receipt for two barrels of salt',
    'a scrap of sailcloth',
    'a brass number plate',
    'a striped gull feather',
    'a small brass key',
    'a penny with a hole in it',
    'a watercolour of the lights',
    'a timetable printed on blue paper',
  ]);
  const weather = deck([
    'the first morning of fog',
    'the last spring tide',
    'the day the lamps went out',
    'the coldest night of winter',
    'the first snow',
    'the last Sunday in June',
    'the driest day of summer',
    'the evening of the race',
    'the night the river froze',
    'the equinox',
  ]);
  const reports = deck([
    () =>
      `“You have left out ${pier()},” ${name()} told her. “Ask anyone who was out there on ${weather()}. They will tell you what the gauge was worth.”`,
    () =>
      `The note from ${pier()} was signed by ${name()}. It gave the date as ${weather()} and the depth of water as the length of a child’s arm.`,
    () =>
      `There was ${clue()} in the envelope. On the flap ${name()} had drawn the view from ${pier()}, down to the last iron ring on the steps.`,
    () =>
      `On ${weather()}, ${name()} had walked all the way to ${pier()} and returned with ${clue()}. The keeper could still picture that walk.`,
    () =>
      `Someone had marked ${pier()} with a cross. A line in the margin said, in the careful square hand of ${name()}, “Begin here and walk towards the town.”`,
    () =>
      `“Where did the water come to on ${weather()}?” she had asked. For an answer ${name()} had taken her to ${pier()} and pointed to the highest step.`,
    () =>
      `The handwriting changed halfway down the page. The rest of the entry was an inventory of things found at ${pier()}, beginning with ${clue()}.`,
    () =>
      `At ${pier()} a boy was mending a basket. He knew ${name()} and remembered the strange cargo that had arrived on ${weather()}.`,
    () =>
      `In the drawer marked “${name()}” she found ${clue()}. A little salt came away on the tips of her fingers when she picked it up.`,
    () =>
      `The register gave two different times for sunset at ${pier()}. The earlier one bore the signature of ${name()}, the later one a print of a small wet hand.`,
  ]);
  const details = deck([
    'She added a line to the chart, leaving room for the older soundings to show through.',
    'The paper was so thin that the small blue numerals on the other side shone through in reverse.',
    'She set the two accounts side by side. They agreed on every point except the direction of the wind.',
    'Outside, a cart went by on the stones, and the glass in the instrument case hummed for a moment.',
    'In the space reserved for a witness someone had pressed a single dark leaf.',
    'She copied the words exactly, including the curious spelling of the name.',
    'For once she could put a date to the story she had heard as a child.',
    'A rough sketch of a boat occupied the rest of the page. She counted the oars twice.',
    'It took the better part of an hour to find the corresponding mark on the old chart.',
    'She read it aloud to hear how the sentence ended, then pencilled in a question mark.',
  ]);

  const paragraphs = [...opening, `### Station log · ${chapter}`];
  const aim = 3_400 + ((chapter * 787) % 2_200);
  let length = paragraphs.join('').length;
  while (length < aim) {
    const account = reports()();
    const line = account.startsWith('“') ? account : `${account} ${details()}`;
    paragraphs.push(line);
    length += line.length;
  }
  return paragraphs.join('\n\n');
}
