/** Original editorial copy shared by the series site and catalogue examples. */
export const copy = (en: string, ja: string, traditional: string) => ({ en, ja, 'zh-Hant': traditional });
export type Copy = ReturnType<typeof copy>;

export const series = {
  labels: copy('Last Post at Rainfall Station', '雨降り駅の最終郵便', '雨落車站的末班郵件'),
  descriptions: copy(
    'When it rains, a platform appears beyond the last stop. Every night Mio delivers one letter to someone who has died. Tonight, someone wrote back.',
    '雨の日だけ、終点の先にホームが現れる。澪の仕事は、一晩に一通、亡くなった人に手紙を届けること。今夜、初めて返事が来た。',
    '只有下雨時，終點站外才會浮現一座月台。澪每晚要送一封信給已經離世的人。今晚，她第一次收到了回信。',
  ),
};

export const volumes = [
  {
    labels: copy('1 · The Empty Platform', '第1巻　誰もいないホーム', '第 1 集　無人的月台'),
    descriptions: copy(
      'A summer job at the station post office comes with a brass key, a bottomless mailbag and one rule. Never read the return address.',
      '駅の郵便局で夏のアルバイトを始めた澪。渡されたのは真鍮の鍵と底なしの鞄。決まりは一つ、差出人の住所を見ないこと。',
      '澪到車站郵局打暑期工，領到一把黃銅鑰匙、一個無底郵袋，還有一條規矩。絕對不能看寄件人的地址。',
    ),
    year: 2024,
  },
  {
    labels: copy('2 · A Letter in Salt', '第2巻　潮の手紙', '第 2 集　海鹽來信'),
    descriptions: copy(
      'A letter crusted with salt leads Mio and Ren to a fishing village under the bay. The tide will turn in forty minutes.',
      '塩の結晶に覆われた手紙を頼りに、澪と蓮は海に沈んだ漁村へ向かう。潮が満ちるまで、あと四十分。',
      '一封結滿鹽晶的信帶著澪和蓮前往沉在海灣底下的漁村。距離漲潮只剩四十分鐘。',
    ),
    year: 2025,
  },
  {
    labels: copy('3 · Tomorrow’s Postmark', '第3巻　明日の消印', '第 3 集　明天的郵戳'),
    descriptions: copy(
      'The reply is in Mio’s handwriting. It asks her to miss the last train tomorrow. Ren has already bought two tickets.',
      '返事の筆跡は澪のものだった。「明日の終電には乗らないで」。蓮はもう、切符を二枚買っていた。',
      '回信上竟然是澪自己的筆跡。「明天別搭末班車。」可是蓮已經買好了兩張車票。',
    ),
    year: 2026,
  },
];

export const characters = [
  {
    labels: copy('Mio Asanagi', '朝凪 澪', '朝凪 澪'),
    descriptions: copy(
      'Postal apprentice. She knows every house in town by its letterbox and keeps a spare stamp inside her watch.',
      '郵便配達の見習い。町中の家を郵便受けだけで見分けられる。腕時計の裏には予備の切手が一枚。',
      '見習郵差，光看信箱就能認出鎮上的每一戶人家。手錶背面總藏著一枚備用郵票。',
    ),
  },
  {
    labels: copy('Ren Shigure', '時雨 蓮', '時雨 蓮'),
    descriptions: copy(
      'The ghost stationmaster clocks in at the first drop of rain. He remembers the departure time of every train except his own.',
      '雨が一粒落ちると出勤する幽霊駅長。すべての列車の発車時刻を覚えているのに、自分の列車だけが思い出せない。',
      '第一滴雨落下就來上班的幽靈站長。每一班列車的發車時間他都記得，唯獨忘了自己的那一班。',
    ),
  },
];

export const comic = {
  labels: copy('Rainfall Station · The Lost Property Office', '雨降り駅の忘れ物係', '雨落車站失物招領處'),
  descriptions: copy(
    'A companion manga about Ren’s first hundred years at the station, told through the things passengers left behind.',
    '乗客の忘れ物を通して、蓮が駅で過ごした最初の百年を描くスピンオフ漫画。',
    '以乘客遺落的物品為線索，描繪蓮在車站度過的第一個百年的外傳漫畫。',
  ),
};
