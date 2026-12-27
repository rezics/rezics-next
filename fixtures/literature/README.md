# Classical literature fixtures

`classics.json` is shared by the Book catalogue, Books Zone, Storybook and Semantic checks. Its stable UUIDs
are fixture identities. Backend checks can map them to the IDs assigned by the native creation API.
Localized titles and one-sentence Summaries use `title` and `descriptions`. The separate `synopsis` supplies
the reading document. Directed character relationships carry source URLs. A spoiler flag maps to the
released level-one spoiler qualifier.

| Work                     | Text                                                                                                          | Art                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dream of the Red Chamber | [1791 Cheng–Jia edition, especially chapters 2–4](https://zh.wikisource.org/wiki/紅樓夢（程甲本）/紅樓夢目錄) | [Cheng–Jia edition illustration](https://commons.wikimedia.org/wiki/File:Illustration_Dream_of_the_red_chamber,_Cheng-A_edition_紅樓夢程甲本插圖_Chapter_8_B.png) |
| War and Peace            | [Maude translation, Project Gutenberg no. 2600](https://www.gutenberg.org/files/2600/2600-h/2600-h.htm)       | [1868 Moscow edition title page](https://catalog.shm.ru/entity/OBJECT/133950)                                                                                     |
| Les Misérables           | [Hapgood translation, Project Gutenberg no. 135](https://www.gutenberg.org/ebooks/135)                        | [Jean Valjean, Gustave Brion, 1862](https://commons.wikimedia.org/wiki/File:Gustave_Brion,_Jean_Valjean,_1862_-_Les_Misérables,_G._Routledge_and_Sons.jpg)        |
| Ulysses                  | [English text, Project Gutenberg no. 4300](https://www.gutenberg.org/ebooks/4300)                             | [1922 first-edition cover](https://commons.wikimedia.org/wiki/File:Ulysses22.jpg)                                                                                 |

`red-chamber-contents.json` pins the Cheng–Jia chapter index at Wikisource revision 2450685. It preserves
all 120 chapter labels and the source page coordinates in their published order.

The four graphs cover principal families and documented ties. Add further edges with a verifiable source.
Keep kinship, marriage, antagonism and coappearance distinct. Record one directed claim per edge and use the
catalogue's released inverse projection. Each cover record gives its source and rights information.

Large catalogues and adverse transport states use separate fixture identities and generated data. Acceptance
records distinguish a real Kernel run from a Storybook response.
