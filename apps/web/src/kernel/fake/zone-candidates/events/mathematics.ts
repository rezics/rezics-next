import type { CalendarEventDate, EventSource } from '@rezics/filter';
import {
  author,
  entry,
  exampleId,
  kind,
  location,
  parent,
  participant,
  previous,
  publication,
  term,
  topic,
  work,
  type Example,
  type Link,
} from './catalogue';

const archive = 'https://mathshistory.st-andrews.ac.uk/';
const source = (name: string, path: string): EventSource => ({
  label: 'MacTutor · ' + name,
  url: archive + path + '/',
});
const biography = (name: string, key: string) => source(name, 'Biographies/' + key);
const fermatSource = source("Fermat's Last Theorem", 'HistTopics/Fermat%27s_last_theorem');
const annals = { label: 'Annals of Mathematics · 141 (3)', url: 'https://annals.math.princeton.edu/1995/141-3' };

const date = (year: number, month?: number, day?: number): CalendarEventDate => ({
  axis: 'calendar',
  start: { year, ...(month && { month }), ...(day && { day }) },
});
const geometry = term(100, 'Geometry', '几何学');
const algebra = term(101, 'Algebra', '代数学');
const arithmetic = term(102, 'Arithmetic', '算术');
const calculus = term(103, 'Calculus', '微积分');
const numbers = term(104, 'Number theory', '数论');
const problems = term(105, 'Open problems', '数学问题');
const lecture = term(106, 'Lecture', '演讲');
const letter = term(107, 'Correspondence', '通信');
const research = term(108, 'Research', '研究');
const proof = term(109, 'Proof', '证明');
const award = term(110, 'Prize', '奖项');
const commentary = term(111, 'Commentary', '注释');
const speaker = term(112, 'Speaker', '报告人');
const recipient = term(113, 'Recipient', '收件人');
const paris = term(114, 'Paris', '巴黎');
const wiles = term(115, 'Andrew Wiles', '安德鲁·怀尔斯');
const taylor = term(116, 'Richard Taylor', '理查德·泰勒');
const faltings = term(117, 'Gerd Faltings', '格尔德·法尔廷斯');
const lame = term(118, 'Gabriel Lamé', '加布里埃尔·拉梅');
const dirichlet = term(119, 'Peter Gustav Lejeune Dirichlet', '狄利克雷');
const zhu = term(120, 'Zhu Shijie', '朱世杰');
const question = term(121, 'Fermat’s Last Theorem', '费马大定理');
export const contextId = exampleId(122);
export const problem = {
  property: 'c' + contextId.replaceAll('-', '') + ':problem',
  target: question,
  propertyLabel: ['Problem studied', '研究问题'],
} satisfies Link;
const authorOf = (id: number, en: string, zh: string) => participant(term(id, en, zh), author);

const congress = entry(
  201,
  ['Paris hosts the second International Congress of Mathematicians', '第二届国际数学家大会在巴黎举行'],
  ['Mathematicians met for a week at the Sorbonne.', '来自各地的数学家在索邦大学聚会一周。'],
  { ...date(1900, 8, 6), end: { year: 1900, month: 8, day: 12 } },
  [kind(term(123, 'Congress', '学术会议')), topic(problems), location(paris)],
  source('Paris 1900', 'ICM/ICM_Paris_1900'),
);

const mathematics = [
  entry(
    202,
    ['Euclid compiles the Elements', '欧几里得编成《几何原本》'],
    [
      'The books build a sequence of proofs from definitions and starting assumptions. The date is approximate.',
      '从定义和公设出发，书中的命题逐一推演。成书年代为约数。',
    ],
    { axis: 'calendar', start: { year: -299, approximate: true } },
    [kind(publication), topic(geometry), authorOf(124, 'Euclid', '欧几里得'), work(term(125, 'Elements', '几何原本'))],
    source('Non-Euclidean geometry', 'HistTopics/Non-Euclidean_geometry'),
  ),
  entry(
    203,
    ['Liu Hui annotates the Nine Chapters', '刘徽为《九章算术》作注'],
    [
      'Liu explains why the procedures work. A later commentary dates his notes to 263.',
      '刘徽逐条解释算法为何成立。263 年这一年款来自后人的记述。',
    ],
    date(263),
    [
      kind(commentary),
      topic(geometry),
      authorOf(126, 'Liu Hui', '刘徽'),
      work(term(127, 'The Nine Chapters on the Mathematical Art', '九章算术')),
    ],
    biography('Liu Hui', 'Liu_Hui'),
  ),
  entry(
    204,
    ['Brahmagupta writes the Brāhmasphuṭasiddhānta', '婆罗摩笈多写成《婆罗摩修正体系》'],
    [
      'His treatise includes rules for computing with debts, fortunes and zero.',
      '书中用负债和财产说明负数与正数的运算，也讨论了零。',
    ],
    date(628),
    [kind(publication), topic(arithmetic), authorOf(128, 'Brahmagupta', '婆罗摩笈多')],
    biography('Brahmagupta', 'Brahmagupta'),
  ),
  entry(
    205,
    ['Qin Jiushao completes a treatise in nine sections', '秦九韶完成《数书九章》'],
    [
      'The opening section studies how different remainders can specify the same number.',
      '全书开篇讨论如何由若干余数求出原数。',
    ],
    date(1247),
    [
      kind(publication),
      topic(numbers),
      authorOf(129, 'Qin Jiushao', '秦九韶'),
      work(term(130, 'Shushu Jiuzhang', '数书九章')),
    ],
    biography('Qin Jiushao', 'Qin_Jiushao'),
  ),
  entry(
    206,
    ['Zhu Shijie publishes an introduction to mathematics', '朱世杰刊行《算学启蒙》'],
    [
      'The textbook proceeds from elementary arithmetic to problems in algebra.',
      '这部算学教材从基本运算讲到代数问题。',
    ],
    date(1299),
    [kind(publication), topic(arithmetic), participant(zhu, author)],
    biography('Zhu Shijie', 'Zhu_Shijie'),
  ),
  entry(
    207,
    ['Jade Mirror of the Four Unknowns appears', '《四元玉鉴》问世'],
    [
      'Zhu Shijie presents methods for equations with several unknowns.',
      '朱世杰在书中演示如何处理含有多个未知数的方程。',
    ],
    date(1303),
    [
      kind(publication),
      topic(algebra),
      participant(zhu, author),
      work(term(131, 'Jade Mirror of the Four Unknowns', '四元玉鉴')),
    ],
    biography('Zhu Shijie', 'Zhu_Shijie'),
  ),
  entry(
    208,
    ['Descartes publishes La Géométrie', '笛卡尔发表《几何学》'],
    [
      'A supplement to the Discourse on Method brings algebraic methods to geometric problems.',
      '《方法论》的这篇附录用代数方法处理几何问题。',
    ],
    date(1637),
    [
      kind(publication),
      topic(geometry),
      topic(algebra),
      authorOf(132, 'René Descartes', '勒内·笛卡尔'),
      location(term(133, 'Leiden', '莱顿')),
    ],
    biography('Descartes', 'Descartes'),
  ),
  entry(
    209,
    ['Newton works at Woolsthorpe', '牛顿在伍尔索普研究流数法'],
    [
      'While Cambridge was disrupted by plague, Newton developed early ideas about rates of change.',
      '剑桥因瘟疫停课期间，牛顿在家乡研究描述变化率的方法。',
    ],
    { ...date(1665), end: { year: 1666 } },
    [
      kind(research),
      topic(calculus),
      participant(term(134, 'Isaac Newton', '艾萨克·牛顿')),
      location(term(135, 'Woolsthorpe', '伍尔索普')),
    ],
    { label: 'Trinity College Cambridge', url: 'https://www.trin.cam.ac.uk/news/illuminating-newtons-discoveries/' },
  ),
  entry(
    210,
    ['Leibniz publishes his differential calculus', '莱布尼茨发表微分法'],
    [
      'A paper in Acta Eruditorum explains how to find tangents and extrema.',
      '他在《学艺纪事》上介绍了求切线与极值的方法。',
    ],
    date(1684),
    [kind(publication), topic(calculus), authorOf(136, 'Gottfried Wilhelm Leibniz', '戈特弗里德·莱布尼茨')],
    biography('Leibniz', 'Leibniz'),
  ),
  entry(
    211,
    ['Gauss publishes Disquisitiones Arithmeticae', '高斯出版《算术研究》'],
    ['The book develops number theory through congruences.', '高斯从同余关系出发，系统整理数论研究。'],
    date(1801),
    [kind(publication), topic(numbers), authorOf(137, 'Carl Friedrich Gauss', '卡尔·弗里德里希·高斯')],
    biography('Gauss', 'Gauss'),
  ),
  entry(
    212,
    ['Riemann lectures on the foundations of geometry', '黎曼作几何学基础报告'],
    [
      'His Göttingen lecture asks which assumptions underlie our understanding of space.',
      '在哥廷根的任教资格演讲中，黎曼追问空间的几何性质依赖哪些假设。',
    ],
    date(1854, 6, 10),
    [
      kind(lecture),
      topic(geometry),
      participant(term(138, 'Bernhard Riemann', '伯恩哈德·黎曼'), speaker),
      location(term(139, 'Göttingen', '哥廷根')),
    ],
    biography('Riemann', 'Riemann'),
  ),
  congress,
  entry(
    213,
    ['Hilbert presents ten problems in Paris', '希尔伯特在巴黎提出十个问题'],
    [
      'His published list contains twenty-three problems. He selected ten for the talk.',
      '演讲选讲了十题，发表的完整清单共有二十三题。',
    ],
    date(1900, 8, 8),
    [
      kind(lecture),
      topic(problems),
      location(paris),
      parent(congress),
      participant(term(140, 'David Hilbert', '大卫·希尔伯特'), speaker),
    ],
    source('Hilbert’s problems', 'Extras/Hilbert_Problems'),
  ),
];

const announcement = entry(
  307,
  ['Wiles announces a proof at Cambridge', '怀尔斯在剑桥宣布证明'],
  ['He states the theorem at the end of a series of lectures.', '系列报告的最后一讲，怀尔斯把费马大定理作为推论写出。'],
  date(1993, 6, 23),
  [kind(lecture), topic(numbers), participant(wiles, speaker), location(term(141, 'Cambridge', '剑桥')), problem],
  fermatSource,
);
const gap = entry(
  308,
  ['Wiles reports a gap', '怀尔斯说明证明仍有缺口'],
  ['One step remained unsettled during review.', '审阅过程中发现的一处关键问题仍待解决。'],
  date(1993, 12, 4),
  [kind(research), topic(numbers), participant(wiles), previous(announcement), problem],
  fermatSource,
);
const revision = entry(
  310,
  ['Wiles circulates a new proof', '怀尔斯把新证明寄给同行'],
  ['Faltings was among the first three readers.', '法尔廷斯是最先收到新版证明的三位同行之一。'],
  date(1994, 10, 6),
  [kind(letter), topic(numbers), participant(wiles, author), participant(faltings, recipient), problem],
  fermatSource,
);

const fermat = [
  entry(
    300,
    ['Fermat’s marginal note reaches print', '费马的页边批注付印'],
    ['Samuel de Fermat published his father’s notes on Diophantus.', '费马之子萨缪尔将父亲对丢番图著作的批注付印。'],
    date(1670),
    [
      kind(publication),
      topic(numbers),
      authorOf(142, 'Pierre de Fermat', '皮埃尔·德·费马'),
      participant(term(143, 'Samuel de Fermat', '萨缪尔·德·费马'), term(144, 'Editor', '编者')),
      problem,
    ],
    source('Weil on history', 'Extras/Weil_history'),
  ),
  entry(
    301,
    ['Euler writes to Goldbach about cubes', '欧拉致信哥德巴赫讨论三次方'],
    ['Euler claimed a proof for exponent three.', '欧拉在信中表示自己已得到指数为 3 时的证明。'],
    date(1753, 8, 4),
    [
      kind(letter),
      topic(numbers),
      authorOf(145, 'Leonhard Euler', '莱昂哈德·欧拉'),
      participant(term(146, 'Christian Goldbach', '克里斯蒂安·哥德巴赫'), recipient),
      problem,
    ],
    fermatSource,
  ),
  entry(
    302,
    ['Dirichlet presents one case for fifth powers', '狄利克雷报告五次方情形的部分证明'],
    ['He presented the result to the Paris academy.', '他向巴黎科学院报告了其中一种情况。'],
    date(1825, 7),
    [kind(lecture), topic(numbers), participant(dirichlet, speaker), location(paris), problem],
    fermatSource,
  ),
  entry(
    303,
    ['The proof for fifth powers is published', '五次方情形的完整证明发表'],
    ['Legendre supplied the remaining case.', '勒让德补上了另一种情况。'],
    date(1825, 9),
    [
      kind(proof),
      topic(numbers),
      participant(dirichlet),
      participant(term(147, 'Adrien-Marie Legendre', '勒让德')),
      problem,
    ],
    fermatSource,
  ),
  entry(
    304,
    ['Lamé settles seventh powers', '拉梅证明七次方情形'],
    ['The result covered another odd prime exponent.', '费马大定理又有一个奇素数指数得到解决。'],
    date(1839),
    [kind(proof), topic(numbers), participant(lame), problem],
    fermatSource,
  ),
  entry(
    305,
    ['Lamé announces a general argument', '拉梅宣布找到一般证明'],
    ['Liouville questioned its assumption of unique factorisation.', '刘维尔指出，论证依赖的唯一分解性仍需证明。'],
    date(1847, 3, 1),
    [kind(lecture), topic(numbers), participant(lame, speaker), location(paris), problem],
    fermatSource,
  ),
  entry(
    306,
    ['Liouville reads Kummer’s letter', '刘维尔宣读库默尔的来信'],
    ['The letter explains where unique factorisation fails.', '来信说明了唯一分解性为何可能失效。'],
    date(1847, 5, 24),
    [
      kind(letter),
      topic(numbers),
      authorOf(148, 'Ernst Kummer', '恩斯特·库默尔'),
      participant(term(149, 'Joseph Liouville', '约瑟夫·刘维尔'), speaker),
      location(paris),
      problem,
    ],
    fermatSource,
  ),
  entry(
    314,
    ['Faltings proves finiteness', '法尔廷斯得到有限性结果'],
    [
      'For each fixed exponent above two, only finitely many coprime solutions were possible.',
      '对每个固定的大于 2 的指数，互素解至多有有限组。',
    ],
    date(1983),
    [kind(proof), topic(numbers), participant(faltings), problem],
    fermatSource,
  ),
  announcement,
  gap,
  entry(
    309,
    ['Taylor and Wiles revisit the proof', '泰勒和怀尔斯合作修补证明'],
    ['They explored a new way to complete the argument.', '两人着手寻找补足论证的新方法。'],
    date(1994),
    [kind(research), topic(numbers), participant(taylor), participant(wiles), previous(gap), problem],
    fermatSource,
  ),
  revision,
  entry(
    311,
    ['Wiles’s paper appears in the Annals', '怀尔斯的论文在《数学年刊》发表'],
    ['The paper starts on page 443 of the May issue.', '《模椭圆曲线与费马大定理》刊于五月号，从第 443 页开始。'],
    date(1995, 5),
    [
      kind(publication),
      topic(numbers),
      participant(wiles, author),
      previous(revision),
      work(term(150, 'Modular Elliptic Curves and Fermat’s Last Theorem', '模椭圆曲线与费马大定理')),
      problem,
    ],
    annals,
  ),
  entry(
    312,
    ['Taylor and Wiles publish a companion paper', '泰勒与怀尔斯的合著论文同期发表'],
    ['Their article on Hecke algebras starts on page 553.', '两人关于赫克代数的论文从同一期的第 553 页开始。'],
    date(1995, 5),
    [
      kind(publication),
      topic(algebra),
      topic(numbers),
      participant(taylor, author),
      participant(wiles, author),
      problem,
    ],
    annals,
  ),
  entry(
    313,
    ['The Abel Prize announces Wiles as laureate', '阿贝尔奖公布怀尔斯获奖'],
    ['The award recognises the proof of Fermat’s Last Theorem.', '授奖理由特别提到他对费马大定理的证明。'],
    date(2016, 3, 15),
    [kind(award), topic(numbers), participant(wiles), problem],
    { label: 'The Abel Prize · 2016', url: 'https://abelprize.no/abel-prize-laureates/2016' },
  ),
];

const math = term(151, 'Mathematics', '数学');
for (const event of [...mathematics, ...fermat]) event.facts.push(topic(math));
export const problemFilter = { property: problem.property, in: [problem.target.id] };
const scope = { axis: 'calendar' as const, contextId, relations: [{ property: 'wdt:P921', in: [math.id] }] };
export const mathematicsExample: Example = {
  zone: term(1, 'History of mathematics', '数学史'),
  introduction: [
    'Browse a selection of mathematical milestones or follow the changing evidence for one theorem, from a marginal note to a prize.',
    '浏览数学史上的代表性事件，也可以从一条页边批注出发，追踪费马大定理的证明历程。',
  ],
  timelines: [
    {
      route: 'timeline',
      title: ['Mathematical milestones', '数学史大事记'],
      scope,
      source: 'scope',
      entries: [...mathematics, ...fermat],
    },
    {
      route: 'collection',
      title: ['Fermat’s Last Theorem', '费马大定理'],
      scope: { ...scope, relations: [...scope.relations, problemFilter] },
      source: 'collection',
      entries: fermat,
    },
  ],
};
