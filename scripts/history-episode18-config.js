export const americasSlug = 'americas-before-columbus.html';

// Figure provenance for Episode 1.8. The two Codex Mendoza assets are Mindrink
// crops of the linked Bodleian folio images (CC BY 4.0); the crop is disclosed
// in each localized caption. The Metropolitan Museum asset is the public-domain
// object image, downscaled only. Los Bebedores (Cholula) keeps its linked
// caption text without an image while reproduction rights are unconfirmed.
export const americasFigures = {
  'codex-wedding': {
    file: 'codex-wedding-61r.jpg',
    record: 'https://commons.wikimedia.org/wiki/File:Bodl_Arch.Selden.A.1_roll113D_frame63.jpg',
    image: 'https://upload.wikimedia.org/wikipedia/commons/e/e3/Bodl_Arch.Selden.A.1_roll113D_frame63.jpg',
    sha256: '688b79ff1644000727c37ee9fbd8ba86b63c15a46d342b418ba77267add5961e',
    position: '1.1',
    crop: 'lower wedding panel',
  },
  'met-hand': {
    file: 'met-hand-beaker.jpg',
    record: 'https://www.metmuseum.org/art/collection/search/313289',
    image: 'https://images.metmuseum.org/CRDImages/ao/original/DP-33254-001.jpg',
    sha256: '2dec0e2513f3386914df54b760f8a0211666c1b4c6b4ecebeb85a898fb121b51',
    position: '1.2',
    crop: null,
  },
  'cholula': {
    file: null,
    record: 'https://www.mener.inah.gob.mx/archivos/17-1443626859.PDF#page=17',
    image: null,
    sha256: null,
    position: '2.2',
    crop: null,
  },
  'codex-pulque': {
    file: 'codex-pulque-70r.jpg',
    record: 'https://commons.wikimedia.org/wiki/File:Bodl_Arch.Selden.A.1_roll113D_frame72.jpg',
    image: 'https://upload.wikimedia.org/wikipedia/commons/e/e5/Bodl_Arch.Selden.A.1_roll113D_frame72.jpg',
    sha256: '34d77e986e1dd1fbaaac5646815b5bd66883b4e5c891e93e1b5bdfc4f33a6778',
    position: '2.3',
    crop: 'drinkers and looted chest vignette',
  },
};

// Public figure alternative text and crop disclosures. This implementation
// copy is separate from the verbatim manuscript text.
export const americasFigureText = {
  en: {
    'codex-wedding': 'A manuscript panel showing a couple seated on a woven mat at their wedding feast, four elderly guests around them and dishes of food and a pulque jar below.',
    'met-hand': 'A ceramic vessel shaped like a red-painted arm and hand with white fingernails, gripping a beaker.',
    'codex-pulque': 'A manuscript vignette showing a man and a woman drinking from cups on either side of an open chest, with a round vessel below.',
    cropPanel: 'Panel cropped by Mindrink from the full folio image.',
    cropVignette: 'Vignette cropped by Mindrink from the full folio image.',
  },
  de: {
    'codex-wedding': 'Ein Manuskriptbild zeigt ein Paar auf einer geflochtenen Matte bei seinem Hochzeitsfest, umgeben von vier älteren Gästen; darunter sind Speisen und ein Pulque-Krug zu sehen.',
    'met-hand': 'Ein Keramikgefäß in Form eines rot bemalten Arms und einer Hand mit weißen Fingernägeln, die einen Becher hält.',
    'codex-pulque': 'Eine Manuskript-Szene zeigt einen Mann und eine Frau, die beiderseits einer geöffneten Truhe aus Bechern trinken; darunter ist ein rundes Gefäß zu sehen.',
    cropPanel: 'Mindrink hat diesen Ausschnitt aus der vollständigen Folio-Abbildung erstellt.',
    cropVignette: 'Mindrink hat diese Szene aus der vollständigen Abbildung des Folios zugeschnitten.',
  },
  es: {
    'codex-wedding': 'Un panel del manuscrito muestra a una pareja sentada sobre una estera trenzada en su banquete de boda, con cuatro invitados ancianos alrededor y platos de comida y una jarra de pulque debajo.',
    'met-hand': 'Un recipiente de cerámica con forma de brazo y mano pintados de rojo, con las uñas blancas, que sujeta una copa.',
    'codex-pulque': 'Una viñeta del manuscrito muestra a un hombre y una mujer bebiendo de sendas copas a ambos lados de un cofre abierto, con un recipiente redondo debajo.',
    cropPanel: 'Panel recortado por Mindrink de la imagen completa del folio.',
    cropVignette: 'Viñeta recortada por Mindrink de la imagen completa del folio.',
  },
  fr: {
    'codex-wedding': 'Un panneau du manuscrit montre un couple assis sur une natte tressée lors de son festin de mariage, entouré de quatre invités âgés, avec des plats de nourriture et une jarre de pulque en dessous.',
    'met-hand': 'Un vase en céramique en forme de bras et de main peints en rouge, aux ongles blancs, tenant une coupe.',
    'codex-pulque': 'Une vignette du manuscrit montre un homme et une femme buvant dans des coupes de part et d’autre d’un coffre ouvert, avec un récipient rond en dessous.',
    cropPanel: 'Panneau recadré par Mindrink à partir de l’image complète du folio.',
    cropVignette: 'Vignette recadrée par Mindrink à partir de l’image complète du folio.',
  },
  id: {
    'codex-wedding': 'Panel naskah yang menunjukkan sepasang pengantin duduk di atas tikar anyaman dalam pesta pernikahan mereka, dikelilingi empat tamu lansia, dengan hidangan makanan dan kendi pulque di bawahnya.',
    'met-hand': 'Wadah keramik berbentuk lengan dan tangan yang dicat merah, dengan kuku putih, memegang sebuah cawan.',
    'codex-pulque': 'Ilustrasi naskah yang menunjukkan seorang pria dan seorang wanita minum dari cangkir di kedua sisi peti terbuka, dengan wadah bulat di bawahnya.',
    cropPanel: 'Panel yang dipangkas oleh Mindrink dari gambar folio lengkap.',
    cropVignette: 'Ilustrasi yang dipangkas oleh Mindrink dari gambar folio lengkap.',
  },
  it: {
    'codex-wedding': 'Un pannello del manoscritto mostra una coppia seduta su una stuoia intrecciata durante il banchetto nuziale, circondata da quattro ospiti anziani, con piatti di cibo e una giara di pulque sotto.',
    'met-hand': 'Un recipiente in ceramica a forma di braccio e mano dipinti di rosso, con le unghie bianche, che stringe un boccale.',
    'codex-pulque': 'Una vignetta del manoscritto mostra un uomo e una donna che bevono da due coppe ai lati di una cassa aperta, con un recipiente rotondo sotto.',
    cropPanel: 'Pannello ritagliato da Mindrink dall’immagine completa del folio.',
    cropVignette: 'Vignetta ritagliata da Mindrink dall’immagine completa del folio.',
  },
  ja: {
    'codex-wedding': '結婚の祝宴で、編んだマットに座る夫婦と、その周りに座る四人の年配の客、下には料理とプルケの壺が描かれた写本のパネル。',
    'met-hand': '赤く彩色された腕と、白い爪を持つ手が杯を握る形をした陶器の器。',
    'codex-pulque': '開いた箱の両側で男女が杯を傾ける様子と、その下の丸い容器を描いた写本の挿絵。',
    cropPanel: '元のフォリオ画像全体から、Mindrinkがパネル部分を切り出したものです。',
    cropVignette: '元のフォリオ画像全体から、Mindrinkがこの場面を切り出したものです。',
  },
  pt: {
    'codex-wedding': 'Um painel do manuscrito mostra um casal sentado numa esteira trançada no seu banquete de casamento, rodeado por quatro convidados idosos, com pratos de comida e um jarro de pulque por baixo.',
    'met-hand': 'Um recipiente de cerâmica em forma de braço e mão pintados de vermelho, com as unhas brancas, a segurar uma taça.',
    'codex-pulque': 'Uma vinheta do manuscrito mostra um homem e uma mulher a beber de taças dos dois lados de um baú aberto, com um recipiente redondo por baixo.',
    cropPanel: 'Painel recortado pela Mindrink da imagem completa do fólio.',
    cropVignette: 'Vinheta recortada pela Mindrink da imagem completa do fólio.',
  },
};
