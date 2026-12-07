// Offline instant English <-> Telugu Kirana glossary + phonetic transliterator.
// Used to auto-fill both Item Name (English) and Telugu Name simultaneously.

// Exact multi-word Kirana phrases (checked longest-first before word fallback)
const PHRASE_EN_TO_TE = [
  ['sona masoori rice', 'సోనా మసూరి బియ్యం'],
  ['toor dal (kandi pappu)', 'కంది పప్పు'],
  ['freedom sunflower oil', 'ఫ్రీడం సన్‌ఫ్లవర్ ఆయిల్'],
  ['sunflower oil', 'సన్‌ఫ్లవర్ ఆయిల్'],
  ['groundnut oil', 'వేరుశెనగ నూనె'],
  ['coconut oil', 'కొబ్బరి నూనె'],
  ['sesame oil', 'నువ్వుల నూనె'],
  ['mustard oil', 'ఆవాల నూనె'],
  ['palm oil', 'పామ్ ఆయిల్'],
  ['toned milk', 'టోన్డ్ పాలు'],
  ['full cream milk', 'ఫుల్ క్రీమ్ పాలు'],
  ['curd packet', 'పెరుగు ప్యాకెట్'],
  ['farm eggs', 'కోడి గుడ్లు'],
  ['red chilli powder', 'కారం పొడి'],
  ['chilli powder', 'కారం'],
  ['turmeric powder', 'పసుపు పొడి'],
  ['coriander powder', 'ధనియాల పొడి'],
  ['cumin seeds', 'జీలకర్ర'],
  ['mustard seeds', 'ఆవాలు'],
  ['fenugreek seeds', 'మెంతులు'],
  ['black pepper', 'మిరియాలు'],
  ['garam masala', 'గరం మసాలా'],
  ['sambar powder', 'సాంబార్ పొడి'],
  ['rasam powder', 'రసం పొడి'],
  ['biryani masala', 'బిర్యానీ మసాలా'],
  ['wheat flour', 'గోధుమ పిండి'],
  ['rice flour', 'బియ్యపు పిండి'],
  ['gram flour', 'శనగపిండి'],
  ['toor dal', 'కంది పప్పు'],
  ['kandi pappu', 'కంది పప్పు'],
  ['moong dal', 'పెసర పప్పు'],
  ['pesara pappu', 'పెసర పప్పు'],
  ['urad dal', 'మినప పప్పు'],
  ['minapa pappu', 'మినప పప్పు'],
  ['chana dal', 'శనగ పప్పు'],
  ['senaga pappu', 'శనగ పప్పు'],
  ['masoor dal', 'ఎర్ర పప్పు'],
  ['kabuli chana', 'కాబూలీ శనగలు'],
  ['tea powder', 'టీ పొడి'],
  ['coffee powder', 'కాఫీ పొడి'],
  ['milk powder', 'పాల పొడి'],
  ['washing powder', 'వాషింగ్ పౌడర్'],
  ['detergent powder', 'సర్ఫ్ పొడి'],
  ['surf excel', 'సర్ఫ్ ఎక్సెల్'],
  ['dishwash bar', 'గిన్నెల సబ్బు'],
  ['good day', 'గుడ్ డే'],
  ['parle g', 'పార్లే-జి'],
  ['parle-g', 'పార్లే-జి'],
  ['dark fantasy', 'డార్క్ ఫాంటసీ'],
  ['hide and seek', 'హైడ్ అండ్ సీక్'],
  ['marie gold', 'మారీ గోల్డ్'],
  ['red label', 'రెడ్ లేబుల్'],
  ['taj mahal', 'తాజ్ మహల్'],
  ['clinic plus', 'క్లినిక్ ప్లస్'],
  ['head and shoulders', 'హెడ్ అండ్ షోల్డర్స్'],
  ['green chilli', 'పచ్చిమిర్చి'],
  ['curry leaves', 'కరివేపాకు'],
  ['water bottle', 'వాటర్ బాటిల్'],
  ['cool drink', 'కూల్ డ్రింక్'],
  ['ice cream', 'ఐస్ క్రీమ్'],
  ['rock salt', 'రాళ్ల ఉప్పు'],
  ['tata salt', 'టాటా ఉప్పు'],
  ['onions (ullipayalu)', 'ఉల్లిపాయలు'],
  ['sugar (loose)', 'చక్కెర']
];

const PHRASE_TE_TO_EN = [
  ['సోనా మసూరి బియ్యం', 'Sona Masoori Rice'],
  ['కంది పప్పు', 'Toor Dal (Kandi Pappu)'],
  ['కందిపప్పు', 'Toor Dal (Kandi Pappu)'],
  ['పెసర పప్పు', 'Moong Dal (Pesara Pappu)'],
  ['పెసరపప్పు', 'Moong Dal (Pesara Pappu)'],
  ['మినప పప్పు', 'Urad Dal (Minapa Pappu)'],
  ['మినపప్పు', 'Urad Dal (Minapa Pappu)'],
  ['శనగ పప్పు', 'Chana Dal (Senaga Pappu)'],
  ['శనగపప్పు', 'Chana Dal (Senaga Pappu)'],
  ['ఎర్ర పప్పు', 'Masoor Dal'],
  ['వేరుశెనగ నూనె', 'Groundnut Oil'],
  ['కొబ్బరి నూనె', 'Coconut Oil'],
  ['నువ్వుల నూనె', 'Sesame Oil'],
  ['సన్‌ఫ్లవర్ ఆయిల్', 'Sunflower Oil'],
  ['ఫ్రీడం ఆయిల్', 'Freedom Oil'],
  ['ఫ్రీడం సన్‌ఫ్లవర్ ఆయిల్', 'Freedom Sunflower Oil'],
  ['టోన్డ్ పాలు', 'Toned Milk'],
  ['పెరుగు ప్యాకెట్', 'Curd Packet'],
  ['కోడి గుడ్లు', 'Farm Eggs'],
  ['గోధుమ పిండి', 'Wheat Flour (Atta)'],
  ['బియ్యపు పిండి', 'Rice Flour'],
  ['శనగపిండి', 'Besan (Gram Flour)'],
  ['కారం పొడి', 'Chilli Powder'],
  ['పసుపు పొడి', 'Turmeric Powder'],
  ['ధనియాల పొడి', 'Coriander Powder'],
  ['గరం మసాలా', 'Garam Masala'],
  ['సాంబార్ పొడి', 'Sambar Powder'],
  ['టీ పొడి', 'Tea Powder'],
  ['కాఫీ పొడి', 'Coffee Powder'],
  ['రాళ్ల ఉప్పు', 'Rock Salt'],
  ['టాటా ఉప్పు', 'Tata Salt'],
  ['వాటర్ బాటిల్', 'Water Bottle'],
  ['కూల్ డ్రింక్', 'Cool Drink'],
  ['గుడ్ డే', 'Good Day'],
  ['పార్లే-జి', 'Parle-G'],
  ['పార్లే జి', 'Parle-G'],
  ['సర్ఫ్ ఎక్సెల్', 'Surf Excel']
];

// Single-word English (including common brands & Romanized Telugu) -> Telugu
const WORD_EN_TO_TE = {
  rice: 'బియ్యం',
  dal: 'పప్పు',
  pappu: 'పప్పు',
  sugar: 'చక్కెర',
  jaggery: 'బెల్లం',
  salt: 'ఉప్పు',
  oil: 'నూనె',
  ghee: 'నెయ్యి',
  butter: 'వెన్న',
  milk: 'పాలు',
  curd: 'పెరుగు',
  buttermilk: 'మజ్జిగ',
  paneer: 'పనీర్',
  cheese: 'చీజ్',
  egg: 'గుడ్డు',
  eggs: 'గుడ్లు',
  onion: 'ఉల్లిపాయ',
  onions: 'ఉల్లిపాయలు',
  tomato: 'టమోటా',
  tomatoes: 'టమోటాలు',
  potato: 'బంగాళాదుంప',
  potatoes: 'బంగాళాదుంపలు',
  brinjal: 'వంకాయ',
  okra: 'బెండకాయ',
  carrot: 'క్యారెట్',
  cabbage: 'క్యాబేజీ',
  cauliflower: 'కాలీఫ్లవర్',
  lemon: 'నిమ్మకాయ',
  banana: 'అరటిపండు',
  apple: 'ఆపిల్',
  mango: 'మామిడి',
  coconut: 'కొబ్బరికాయ',
  garlic: 'వెల్లుల్లి',
  ginger: 'అల్లం',
  chilli: 'మిర్చి',
  mirchi: 'మిర్చి',
  turmeric: 'పసుపు',
  tamarind: 'చింతపండు',
  coriander: 'ధనియాలు',
  cumin: 'జీలకర్ర',
  jeera: 'జీలకర్ర',
  mustard: 'ఆవాలు',
  pepper: 'మిరియాలు',
  cloves: 'లవంగాలు',
  cardamom: 'యాలకులు',
  cinnamon: 'దాల్చిన చెక్క',
  hing: 'ఇంగువ',
  cashew: 'జీడిపప్పు',
  cashews: 'జీడిపప్పు',
  almond: 'బాదం',
  almonds: 'బాదం',
  badam: 'బాదం',
  peanuts: 'పల్లీలు',
  pista: 'పిస్తా',
  raisins: 'కిస్మిస్',
  dates: 'ఖర్జూరం',
  atta: 'గోధుమ పిండి',
  maida: 'మైదా',
  rava: 'రవ్వ',
  sooji: 'రవ్వ',
  poha: 'అటుకులు',
  besan: 'శనగపిండి',
  vermicelli: 'సేమియా',
  semiya: 'సేమియా',
  noodles: 'నూడిల్స్',
  papad: 'అప్పడాలు',
  pickle: 'పచ్చడి',
  honey: 'తేనె',
  bread: 'బ్రెడ్',
  bun: 'బన్',
  rusk: 'రస్క్',
  biscuit: 'బిస్కెట్',
  biscuits: 'బిస్కెట్లు',
  chocolate: 'చాక్లెట్',
  cake: 'కేక్',
  tea: 'టీ',
  coffee: 'కాఫీ',
  water: 'వాటర్',
  soda: 'సోడా',
  juice: 'జ్యూస్',
  soap: 'సబ్బు',
  shampoo: 'షాంపూ',
  toothpaste: 'టూత్‌పేస్ట్',
  toothbrush: 'టూత్‌బ్రష్',
  detergent: 'డిటర్జెంట్',
  matchbox: 'అగ్గిపెట్టె',
  agarbatti: 'అగరబత్తి',
  camphor: 'కర్పూరం',
  broom: 'చీపురు',
  packet: 'ప్యాకెట్',
  pack: 'ప్యాక్',
  loose: 'లూజ్',
  powder: 'పొడి',
  masala: 'మసాలా',
  flour: 'పిండి',
  gold: 'గోల్డ్',
  good: 'గుడ్',
  day: 'డే',
  sunflower: 'సన్‌ఫ్లవర్',
  freedom: 'ఫ్రీడం',
  santoor: 'సంతూర్',
  lux: 'లక్స్',
  lifebuoy: 'లైఫ్‌బాయ్',
  dettol: 'డెటాల్',
  rin: 'రిన్',
  vim: 'విమ్',
  surf: 'సర్ఫ్',
  colgate: 'కోల్‌గేట్',
  pepsodent: 'పెప్సోడెంట్',
  closeup: 'క్లోజప్',
  maggi: 'మ్యాగీ',
  yippee: 'యిప్పీ',
  amul: 'అమూల్',
  vijaya: 'విజయ',
  heritage: 'హెరిటేజ్',
  tata: 'టాటా',
  aashirvaad: 'ఆశీర్వాద్',
  ashirvaad: 'ఆశీర్వాద్',
  fortune: 'ఫార్చూన్',
  haldiram: 'హల్దీరామ్',
  lays: 'లేస్',
  kurkure: 'కుర్కురే',
  britannia: 'బ్రిటానియా',
  parle: 'పార్లే',
  oreo: 'ఓరియో',
  boost: 'బూస్ట్',
  horlicks: 'హార్లిక్స్',
  bournvita: 'బోర్న్విటా',
  bru: 'బ్రూ',
  nescafe: 'నెస్‌కెఫే',
  pepsi: 'పెప్సి',
  sprite: 'స్ప్రైట్',
  maaza: 'మాజా',
  frooti: 'ఫ్రూటీ',
  sona: 'సోనా',
  masoori: 'మసూరి',
  toor: 'కంది',
  moong: 'పెసర',
  urad: 'మినప',
  chana: 'శనగ',
  // Common Romanized Telugu words spoken in English mic
  biyyam: 'బియ్యం',
  chakkera: 'చక్కెర',
  chekkera: 'చక్కెర',
  panchadara: 'పంచదార',
  bellam: 'బెల్లం',
  uppu: 'ఉప్పు',
  nune: 'నూనె',
  noone: 'నూనె',
  neyyi: 'నెయ్యి',
  paalu: 'పాలు',
  perugu: 'పెరుగు',
  majjiga: 'మజ్జిగ',
  guddu: 'గుడ్డు',
  gudlu: 'గుడ్లు',
  ullipaya: 'ఉల్లిపాయ',
  ullipayalu: 'ఉల్లిపాయలు',
  bangaladumpa: 'బంగాళాదుంప',
  vankaya: 'వంకాయ',
  bendakaya: 'బెండకాయ',
  dondakaya: 'దొండకాయ',
  nimmakaya: 'నిమ్మకాయ',
  aratipandu: 'అరటిపండు',
  kobbarikaya: 'కొబ్బరికాయ',
  vellulli: 'వెల్లుల్లి',
  allam: 'అల్లం',
  pasupu: 'పసుపు',
  karam: 'కారం',
  chinthapandu: 'చింతపండు',
  chintapandu: 'చింతపండు',
  jeelakarra: 'జీలకర్ర',
  aavalu: 'ఆవాలు',
  menthulu: 'మెంతులు',
  atukulu: 'అటుకులు',
  ravva: 'రవ్వ',
  pindi: 'పిండి',
  sabbu: 'సబ్బు',
  karpooram: 'కర్పూరం',
  aggipette: 'అగ్గిపెట్టె'
};

// If a Romanized Telugu word was spoken, also suggest clean English display label
const ROMANIZED_TE_TO_EN = {
  biyyam: 'Rice (Biyyam)',
  chakkera: 'Sugar',
  chekkera: 'Sugar',
  panchadara: 'Sugar',
  bellam: 'Jaggery (Bellam)',
  uppu: 'Salt',
  nune: 'Oil',
  noone: 'Oil',
  neyyi: 'Ghee',
  paalu: 'Milk',
  perugu: 'Curd',
  majjiga: 'Buttermilk',
  guddu: 'Egg',
  gudlu: 'Eggs',
  ullipaya: 'Onion',
  ullipayalu: 'Onions (Ullipayalu)',
  bangaladumpa: 'Potato',
  vankaya: 'Brinjal',
  bendakaya: 'Okra (Bendakaya)',
  dondakaya: 'Ivy Gourd (Dondakaya)',
  nimmakaya: 'Lemon',
  aratipandu: 'Banana',
  kobbarikaya: 'Coconut',
  vellulli: 'Garlic',
  allam: 'Ginger',
  pasupu: 'Turmeric (Pasupu)',
  karam: 'Chilli Powder (Karam)',
  chinthapandu: 'Tamarind',
  chintapandu: 'Tamarind',
  jeelakarra: 'Cumin (Jeera)',
  aavalu: 'Mustard Seeds',
  menthulu: 'Fenugreek (Methi)',
  atukulu: 'Poha (Atukulu)',
  ravva: 'Rava / Sooji',
  sabbu: 'Soap',
  karpooram: 'Camphor',
  aggipette: 'Matchbox',
  kandi: 'Toor',
  pesara: 'Moong',
  minapa: 'Urad'
};

const WORD_TE_TO_EN = {
  'బియ్యం': 'Rice',
  'పప్పు': 'Dal',
  'చక్కెర': 'Sugar',
  'పంచదార': 'Sugar',
  'బెల్లం': 'Jaggery',
  'ఉప్పు': 'Salt',
  'నూనె': 'Oil',
  'ఆయిల్': 'Oil',
  'నెయ్యి': 'Ghee',
  'వెన్న': 'Butter',
  'పాలు': 'Milk',
  'పెరుగు': 'Curd',
  'మజ్జిగ': 'Buttermilk',
  'పనీర్': 'Paneer',
  'చీజ్': 'Cheese',
  'గుడ్డు': 'Egg',
  'గుడ్లు': 'Eggs',
  'ఉల్లిపాయ': 'Onion',
  'ఉల్లిపాయలు': 'Onions',
  'టమోటా': 'Tomato',
  'టమోటాలు': 'Tomatoes',
  'బంగాళాదుంప': 'Potato',
  'వంకాయ': 'Brinjal',
  'బెండకాయ': 'Okra',
  'దొండకాయ': 'Dondakaya',
  'క్యారెట్': 'Carrot',
  'క్యాబేజీ': 'Cabbage',
  'నిమ్మకాయ': 'Lemon',
  'అరటిపండు': 'Banana',
  'ఆపిల్': 'Apple',
  'మామిడి': 'Mango',
  'కొబ్బరికాయ': 'Coconut',
  'వెల్లుల్లి': 'Garlic',
  'అల్లం': 'Ginger',
  'మిర్చి': 'Chilli',
  'కారం': 'Chilli Powder',
  'పసుపు': 'Turmeric',
  'చింతపండు': 'Tamarind',
  'ధనియాలు': 'Coriander',
  'జీలకర్ర': 'Cumin',
  'ఆవాలు': 'Mustard Seeds',
  'మెంతులు': 'Fenugreek',
  'మిరియాలు': 'Pepper',
  'జీడిపప్పు': 'Cashew',
  'బాదం': 'Almonds',
  'పల్లీలు': 'Peanuts',
  'పిస్తా': 'Pista',
  'కిస్మిస్': 'Raisins',
  'ఖర్జూరం': 'Dates',
  'మైదా': 'Maida',
  'రవ్వ': 'Rava',
  'అటుకులు': 'Poha',
  'సేమియా': 'Semiya',
  'నూడిల్స్': 'Noodles',
  'అప్పడాలు': 'Papad',
  'పచ్చడి': 'Pickle',
  'తేనె': 'Honey',
  'బ్రెడ్': 'Bread',
  'బన్': 'Bun',
  'రస్క్': 'Rusk',
  'బిస్కెట్': 'Biscuit',
  'బిస్కెట్లు': 'Biscuits',
  'చాక్లెట్': 'Chocolate',
  'కేక్': 'Cake',
  'టీ': 'Tea',
  'కాఫీ': 'Coffee',
  'వాటర్': 'Water',
  'సోడా': 'Soda',
  'జ్యూస్': 'Juice',
  'సబ్బు': 'Soap',
  'షాంపూ': 'Shampoo',
  'టూత్‌పేస్ట్': 'Toothpaste',
  'టూత్‌బ్రష్': 'Toothbrush',
  'అగ్గిపెట్టె': 'Matchbox',
  'అగరబత్తి': 'Agarbatti',
  'కర్పూరం': 'Camphor',
  'చీపురు': 'Broom',
  'ప్యాకెట్': 'Packet',
  'ప్యాక్': 'Pack',
  'లూజ్': 'Loose',
  'పొడి': 'Powder',
  'మసాలా': 'Masala',
  'పిండి': 'Flour',
  'గోల్డ్': 'Gold',
  'గుడ్': 'Good',
  'డే': 'Day',
  'సంతూర్': 'Santoor',
  'లక్స్': 'Lux',
  'డెటాల్': 'Dettol',
  'రిన్': 'Rin',
  'విమ్': 'Vim',
  'సర్ఫ్': 'Surf',
  'కోల్‌గేట్': 'Colgate',
  'మ్యాగీ': 'Maggi',
  'అమూల్': 'Amul',
  'విజయ': 'Vijaya',
  'హెరిటేజ్': 'Heritage',
  'టాటా': 'Tata',
  'ఆశీర్వాద్': 'Aashirvaad',
  'ఫార్చూన్': 'Fortune',
  'హల్దీరామ్': 'Haldiram',
  'లేస్': 'Lays',
  'బ్రిటానియా': 'Britannia',
  'పార్లే': 'Parle',
  'ఓరియో': 'Oreo',
  'బూస్ట్': 'Boost',
  'హార్లిక్స్': 'Horlicks',
  'సోనా': 'Sona',
  'మసూరి': 'Masoori',
  'ఫ్రీడం': 'Freedom',
  'సన్‌ఫ్లవర్': 'Sunflower',
  'కిలో': 'kg',
  'గ్రాములు': 'g',
  'గ్రా': 'g',
  'లీటర్': 'L',
  'మి.లీ': 'ml'
};

export function hasTeluguScript(text) {
  return /[\u0C00-\u0C7F]/.test(String(text || ''));
}

// ---------- Phonetic English -> Telugu Transliteration ----------

const EN_CONSONANTS = [
  ['ksh', 'క్ష'],
  ['chh', 'ఛ'],
  ['ch', 'చ'],
  ['sh', 'ష'],
  ['th', 'త'],
  ['dh', 'ధ'],
  ['bh', 'భ'],
  ['ph', 'ఫ'],
  ['kh', 'ఖ'],
  ['gh', 'ఘ'],
  ['jh', 'ఝ'],
  ['ck', 'క్'],
  ['k', 'క'],
  ['q', 'క'],
  ['g', 'గ'],
  ['j', 'జ'],
  ['t', 'ట'],
  ['d', 'డ'],
  ['n', 'న'],
  ['p', 'ప'],
  ['f', 'ఫ'],
  ['b', 'బ'],
  ['m', 'మ'],
  ['y', 'య'],
  ['r', 'ర'],
  ['l', 'ల'],
  ['v', 'వ'],
  ['w', 'వ'],
  ['s', 'స'],
  ['h', 'హ'],
  ['z', 'జ']
];

const EN_VOWELS = [
  ['aa', { standalone: 'ఆ', matra: 'ా' }],
  ['ee', { standalone: 'ఈ', matra: 'ీ' }],
  ['ea', { standalone: 'ఈ', matra: 'ీ' }],
  ['oo', { standalone: 'ఊ', matra: 'ూ' }],
  ['ai', { standalone: 'ఐ', matra: 'ై' }],
  ['au', { standalone: 'ఔ', matra: 'ౌ' }],
  ['aw', { standalone: 'ఆ', matra: 'ా' }],
  ['ou', { standalone: 'ఔ', matra: 'ౌ' }],
  ['ow', { standalone: 'ఓ', matra: 'ో' }],
  ['ay', { standalone: 'ఏ', matra: 'ే' }],
  ['ey', { standalone: 'ఏ', matra: 'ే' }],
  ['oa', { standalone: 'ఓ', matra: 'ో' }],
  ['oi', { standalone: 'ఆయ్', matra: 'ాయ్' }],
  ['a', { standalone: 'అ', matra: '' }],
  ['e', { standalone: 'ఎ', matra: 'ె' }],
  ['i', { standalone: 'ఇ', matra: 'ి' }],
  ['o', { standalone: 'ఓ', matra: 'ో' }],
  ['u', { standalone: 'ఉ', matra: 'ు' }]
];

function matchTable(str, idx, table) {
  for (const [key, val] of table) {
    if (str.startsWith(key, idx)) {
      return [key, val];
    }
  }
  return null;
}

export function transliterateWordEnToTe(word) {
  const clean = String(word || '').trim();
  if (!clean) return '';
  if (/^\d+(?:\.\d+)?[a-zA-Z]*$/.test(clean)) return clean;

  const lower = clean.toLowerCase();
  if (WORD_EN_TO_TE[lower]) return WORD_EN_TO_TE[lower];

  let out = '';
  let i = 0;

  while (i < lower.length) {
    // Handle 'x'
    if (lower[i] === 'x') {
      out += 'క్స్';
      i += 1;
      continue;
    }

    // Handle 'c': soft before e/i/y, hard before others
    if (lower[i] === 'c' && !lower.startsWith('ch', i) && !lower.startsWith('ck', i)) {
      const nextCh = lower[i + 1] || '';
      const telC = 'eiy'.includes(nextCh) ? 'స' : 'క';
      const vMatch = matchTable(lower, i + 1, EN_VOWELS);
      if (vMatch) {
        out += telC + vMatch[1].matra;
        i += 1 + vMatch[0].length;
      } else {
        out += telC + '్';
        i += 1;
      }
      continue;
    }

    const cMatch = matchTable(lower, i, EN_CONSONANTS);
    if (cMatch) {
      const [cKey, cTel] = cMatch;
      // Skip duplicate double letters like 'tt', 'll', 'ss', 'pp' -> treat smoothly
      let nextIdx = i + cKey.length;
      if (cKey.length === 1 && lower[nextIdx] === cKey) {
        nextIdx += 1;
      }

      // Silent trailing 'e' on words like 'colgate', 'cake', 'spice'
      if (lower[nextIdx] === 'e' && nextIdx === lower.length - 1 && lower.length > 2) {
        out += cTel + '్';
        break;
      }

      const vMatch = matchTable(lower, nextIdx, EN_VOWELS);
      if (vMatch) {
        // Common loanword tweak: single 'a' followed by single C + trailing silent e -> 'ే'
        out += cTel + vMatch[1].matra;
        i = nextIdx + vMatch[0].length;
      } else if (nextIdx < lower.length && cKey === 'ck') {
        out += cTel;
        i = nextIdx;
      } else {
        out += cTel + '్';
        i = nextIdx;
      }
      continue;
    }

    const vMatch = matchTable(lower, i, EN_VOWELS);
    if (vMatch) {
      out += vMatch[1].standalone;
      i += vMatch[0].length;
      continue;
    }

    out += clean[i];
    i += 1;
  }

  return out;
}

// ---------- Phonetic Telugu Unicode -> English Transliteration ----------

const TE_CONSONANTS = {
  'క': 'k',
  'ఖ': 'kh',
  'గ': 'g',
  'ఘ': 'gh',
  'ఙ': 'ng',
  'చ': 'ch',
  'ఛ': 'chh',
  'జ': 'j',
  'ఝ': 'jh',
  'ఞ': 'ny',
  'ట': 't',
  'ఠ': 'th',
  'డ': 'd',
  'ఢ': 'dh',
  'ణ': 'n',
  'త': 't',
  'థ': 'th',
  'ద': 'd',
  'ధ': 'dh',
  'న': 'n',
  'ప': 'p',
  'ఫ': 'ph',
  'బ': 'b',
  'భ': 'bh',
  'మ': 'm',
  'య': 'y',
  'ర': 'r',
  'ఱ': 'r',
  'ల': 'l',
  'ళ': 'l',
  'వ': 'v',
  'శ': 'sh',
  'ష': 'sh',
  'స': 's',
  'హ': 'h'
};

const TE_VOWELS = {
  'అ': 'a',
  'ఆ': 'aa',
  'ఇ': 'i',
  'ఈ': 'ee',
  'ఉ': 'u',
  'ఊ': 'oo',
  'ఋ': 'ru',
  'ఎ': 'e',
  'ఏ': 'e',
  'ఐ': 'ai',
  'ఒ': 'o',
  'ఓ': 'o',
  'ఔ': 'au'
};

const TE_MATRAS = {
  'ా': 'a',
  'ి': 'i',
  'ీ': 'ee',
  'ు': 'u',
  'ూ': 'oo',
  'ృ': 'ru',
  'ె': 'e',
  'ే': 'e',
  'ై': 'ai',
  'ొ': 'o',
  'ో': 'o',
  'ౌ': 'au'
};

const TE_VIRAMA = '్';

function titleCaseWords(text) {
  const LOWER_UNITS = new Set(['kg', 'g', 'mg', 'ml', 'l', 'pcs', 'pkt', 'pack']);
  return text.replace(/\b([a-zA-Z])([a-zA-Z]*)/g, (full, first, rest) => {
    if (LOWER_UNITS.has(full.toLowerCase())) return full.toLowerCase();
    return first.toUpperCase() + rest.toLowerCase();
  });
}

export function transliterateWordTeToEn(word) {
  const clean = String(word || '').trim();
  if (!clean) return '';
  if (WORD_TE_TO_EN[clean]) return WORD_TE_TO_EN[clean];
  if (!hasTeluguScript(clean)) return clean;

  let out = '';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (TE_CONSONANTS[ch]) {
      const base = TE_CONSONANTS[ch];
      const next = clean[i + 1];
      if (next === TE_VIRAMA) {
        out += base;
        i += 1;
      } else if (TE_MATRAS[next] !== undefined) {
        out += base + TE_MATRAS[next];
        i += 1;
      } else {
        // Inherent 'a' except word-final? Keep 'a' unless final if smooth
        out += base + 'a';
      }
      continue;
    }
    if (TE_VOWELS[ch]) {
      out += TE_VOWELS[ch];
      continue;
    }
    if (ch === 'ం') {
      out += 'm';
      continue;
    }
    if (ch === 'ః') {
      out += 'h';
      continue;
    }
    if (ch === '\u200C' || ch === '\u200D') {
      continue;
    }
    out += ch;
  }

  return titleCaseWords(out);
}

export function translateEnglishToTelugu(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';
  if (hasTeluguScript(text)) return text;

  let remaining = text.toLowerCase();
  const replacements = [];

  for (const [phrase, tePhrase] of PHRASE_EN_TO_TE) {
    if (remaining.includes(phrase)) {
      const token = `__PHRASE_${replacements.length}__`;
      replacements.push([token, tePhrase]);
      remaining = remaining.replaceAll(phrase, token);
    }
  }

  const outTokens = remaining.split(/\s+/).map((tok) => {
    const phMatch = replacements.find(([t]) => tok.includes(t));
    if (phMatch) {
      return tok.replace(phMatch[0], phMatch[1]);
    }
    // Separate leading/trailing punctuation
    const m = tok.match(/^([^a-z0-9]*)([a-z0-9.\-]+)([^a-z0-9]*)$/i);
    if (!m) return tok;
    const [, lead, core, trail] = m;
    if (/^\d+(?:\.\d+)?(?:kg|g|mg|ml|l|pcs|pkt)?$/i.test(core)) {
      return `${lead}${core}${trail}`;
    }
    if (core.includes('-')) {
      return `${lead}${core.split('-').map(transliterateWordEnToTe).join('-')}${trail}`;
    }
    return `${lead}${transliterateWordEnToTe(core)}${trail}`;
  });

  return outTokens.join(' ').trim();
}

export function translateTeluguToEnglish(input) {
  const text = String(input || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';
  if (!hasTeluguScript(text)) return titleCaseWords(text);

  let remaining = text;
  const replacements = [];

  for (const [tePhrase, enPhrase] of PHRASE_TE_TO_EN) {
    if (remaining.includes(tePhrase)) {
      const token = `__TEPH_${replacements.length}__`;
      replacements.push([token, enPhrase]);
      remaining = remaining.replaceAll(tePhrase, token);
    }
  }

  const outTokens = remaining.split(/\s+/).map((tok) => {
    const phMatch = replacements.find(([t]) => tok.includes(t));
    if (phMatch) {
      return tok.replace(phMatch[0], phMatch[1]);
    }
    if (WORD_TE_TO_EN[tok]) return WORD_TE_TO_EN[tok];
    return transliterateWordTeToEn(tok);
  });

  return titleCaseWords(outTokens.join(' ').trim());
}

/**
 * Given either English/Romanized OR Telugu input once, returns BOTH `nameEn` and `nameTe`.
 */
export function resolveBilingualProductNames(rawInput) {
  const clean = String(rawInput || '').trim().replace(/\s+/g, ' ');
  if (!clean) {
    return { nameEn: '', nameTe: '', detectedLang: 'en' };
  }

  if (hasTeluguScript(clean)) {
    return {
      nameEn: translateTeluguToEnglish(clean),
      nameTe: clean,
      detectedLang: 'te'
    };
  }

  // Normalize English tokens (and map known Romanized Telugu like "biyyam" -> "Rice (Biyyam)")
  const tokens = clean.split(' ');
  let nameEn = clean;
  if (tokens.length === 1 && ROMANIZED_TE_TO_EN[tokens[0].toLowerCase()]) {
    nameEn = ROMANIZED_TE_TO_EN[tokens[0].toLowerCase()];
  } else {
    nameEn = titleCaseWords(clean);
  }

  return {
    nameEn,
    nameTe: translateEnglishToTelugu(clean),
    detectedLang: 'en'
  };
}
