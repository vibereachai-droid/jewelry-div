// Name, price and cart rules for the name pendant. Pure data and functions: no DOM.

export const MAX_LETTERS = 12;

export const OPTIONS = {
  fonts: ['classic', 'flowing', 'bold'],
  metals: ['yellow', 'white', 'rose'],
  shapes: ['Round', 'Radiant', 'Princess'],
  stones: ['Round', 'Radiant', 'Princess'],
  paves: ['none', 'light', 'full', 'outline'],
  chains: [16, 18, 20],
};

// shape: the accent diamond. stone: the diamonds along the letters. custom: single diamonds
// the customer changed, as {stoneId: cut}.
export const DEFAULTS = {
  name: 'Tina', font: 'classic', metal: 'yellow', diamonds: true, shape: 'Round',
  pave: 'light', stone: 'Round', custom: {}, chain: 18, view: 'studio', dark: false,
};

// Sample numbers, in whole dollars. An amount is a number, or {flat, perLetter}.
export const DEFAULT_RULES = {
  currency: 'CAD', // CAD or USD
  locale: 'en-CA',
  base: 690,
  perLetter: 45,
  metal: { yellow: 0, white: 60, rose: 0 },
  pave: { none: 0, light: { perLetter: 55 }, full: { perLetter: 95 }, outline: { perLetter: 120 } },
  fancyStone: 3, // each letter diamond that is not Round
  changedStone: 20, // each diamond the customer changed by hand
  stonesPerLetter: { light: 9, full: 32, outline: 50 }, // used until the 3D scene has counted them
  accent: { Round: 180, Radiant: 210, Princess: 210 },
  chain: { 16: 0, 18: 30, 20: 60 },
};

// Every visible word. {placeholders} are filled in by fill().
export const DEFAULT_LABELS = {
  heading: '',
  name: 'Name',
  nameHint: 'Up to {max} characters.',
  nameCount: '{n} of {max}',
  nameEmpty: 'Type a name to see it in gold.',
  nameUnsupported: 'Names can use letters, spaces, hyphens and apostrophes.',
  nameTooLong: 'Names can be up to {max} characters long.',
  nameMissing: 'This lettering does not include {chars}. Please try another lettering.',
  font: 'Lettering',
  fonts: { classic: 'Classic', flowing: 'Flowing', bold: 'Bold' },
  metal: 'Metal',
  metals: { yellow: 'Yellow gold', white: 'White gold', rose: 'Rose gold' },
  diamonds: 'Diamonds',
  withDiamonds: 'With diamonds',
  withoutDiamonds: 'Without diamonds',
  pave: 'Setting',
  paves: { none: 'Accent diamond only', light: 'Lower edge', full: 'Full pavé', outline: 'Letter outline' },
  stone: 'Letter diamonds',
  tapHint: 'Tap any diamond on the pendant to change its shape.',
  resetChanged: 'Reset changed diamonds ({n})',
  pickLetter: 'Diamond on {letter}: {shape}',
  pickAccent: 'Accent diamond: {shape}',
  pickReset: 'Reset',
  pickClose: 'Close',
  shape: 'Accent diamond',
  shapes: { Round: 'Round', Radiant: 'Radiant', Princess: 'Princess' },
  shapeHints: { Princess: 'square' }, // small word beside the name
  chain: 'Chain length',
  chainValue: '{n}"',
  view: 'View',
  views: { studio: 'Studio', model: 'On model' },
  background: 'Background',
  backgrounds: { light: 'Light', dark: 'Dark' },
  estimate: 'Estimated price',
  price: 'Price',
  lines: {
    base: 'Pendant and chain', letters: 'Letters ({n})', letter: 'Letter (1)',
    light: 'Lower edge diamonds', full: 'Full pavé diamonds', outline: 'Letter outline diamonds',
    fancy: '{shape} cut for the letters', changed: 'Changed diamonds ({n})',
    accent: '{shape} accent diamond', chain: '{n}" chain',
  },
  download: 'Download preview',
  downloading: 'Preparing your image',
  downloadFailed: 'The image could not be saved. Please try again.',
  fileName: '{name}-pendant',
  addToBag: 'Add to bag',
  adding: 'Adding to your bag',
  added: 'Added to your bag.',
  viewBag: 'View bag',
  addFailed: 'The pendant could not be added. Please try again.',
  unavailable: 'This combination is not available at the moment.',
  loading: 'Preparing your pendant',
  failed: 'The 3D preview cannot be shown on this device. You can still choose your name and options.',
  dragHint: 'Drag to turn',
  preview: 'Preview of the name {name} in {metal}',
  properties: {
    name: 'Name', font: 'Lettering', metal: 'Metal', diamonds: 'Diamonds',
    shape: 'Accent diamond', stone: 'Letter diamonds', changed: 'Changed diamonds', chain: 'Chain length',
  },
  propertyDiamonds: {
    none: 'With diamonds, accent diamond only',
    light: 'With diamonds, lower edge',
    full: 'With diamonds, full pavé',
    outline: 'With diamonds, letter outline',
  },
  changedAccent: 'Accent',
};

// Replace {key} in a label.
export const fill = (text, values) =>
  String(text).replace(/\{(\w+)\}/g, (all, key) => (key in values ? values[key] : all));

// Deep merge of plain objects; arrays and values from b replace those in a.
export function merge(a, b) {
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const out = { ...a };
  for (const [key, value] of Object.entries(b || {})) {
    if (value === undefined) continue;
    out[key] = plain(value) && plain(a?.[key]) ? merge(a[key], value) : value;
  }
  return out;
}

/* ---------- Name ---------- */

const isLetter = c => /^[\p{Lu}\p{Ll}]$/u.test(c) && /^\p{Script=Latin}$/u.test(c);
const upper = c => { const u = c.toUpperCase(); return [...u].length === 1 ? u : c; }; // keeps ß
const lower = c => [...c.toLowerCase()][0];

export const countLetters = name => [...(name || '')].filter(isLetter).length;

// What the person typed, minus anything a pendant cannot show. Casing is left alone.
export function tidyInput(raw, max = MAX_LETTERS) {
  const text = String(raw ?? '').normalize('NFC')
    .replace(/[\u2018\u2019\u02BC\u2032\uFF07]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s/g, ' ');
  let kept = '', unsupported = false;
  for (const c of text) {
    if (isLetter(c) || c === '-' || c === "'") kept += c;
    else if (c === ' ') { if (kept && !kept.endsWith(' ')) kept += c; }
    else unsupported = true;
  }
  const chars = [...kept];
  return { text: chars.slice(0, max).join(''), unsupported, tooLong: kept.trimEnd().length > max };
}

// Capital first, also after a space, hyphen or apostrophe. Up to 3 typed capitals stay as initials.
export function formatName(text) {
  const name = text.trim(), letters = [...name].filter(isLetter);
  if (!letters.length) return '';
  if (letters.length <= 3 && letters.every(c => c !== c.toLowerCase())) return name;
  let start = true;
  return [...name].map(c => {
    if (!isLetter(c)) { start = true; return c; }
    const out = start ? upper(c) : lower(c);
    start = false;
    return out;
  }).join('');
}

export function cleanName(raw, max = MAX_LETTERS, labels = DEFAULT_LABELS) {
  const { text, unsupported, tooLong } = tidyInput(raw, max);
  const name = formatName(text), message = [];
  if (unsupported) message.push(labels.nameUnsupported);
  if (tooLong) message.push(fill(labels.nameTooLong, { max }));
  if (!name && !unsupported) message.push(labels.nameEmpty);
  return { name, message: message.join(' ') };
}

/* ---------- Price ---------- */

const amountOf = (value, letters) => (value && typeof value === 'object'
  ? (Number(value.flat) || 0) + (Number(value.perLetter) || 0) * letters
  : Number(value) || 0);

// Only CAD and USD are sold; anything else falls back to CAD.
export const safeCurrency = code => (String(code).toUpperCase() === 'USD' ? 'USD' : 'CAD');

// Diamonds that really differ from the cut chosen for their group: [[stoneId, cut]].
// Accent stones have ids starting with "a:".
export const isAccent = id => String(id).startsWith('a:');
export const changedStones = state => (!state.diamonds ? [] : Object.entries(state.custom || {})
  .filter(([id, cut]) => cut !== (isAccent(id) ? state.shape : state.stone)));

// info.stones: letter diamonds counted by the 3D scene, when known.
export function price(state, rules = DEFAULT_RULES, labels = DEFAULT_LABELS, info = {}) {
  const n = countLetters(state.name), words = labels.lines, lines = [];
  const add = (label, value) => { const amount = amountOf(value, n); if (amount) lines.push({ label, amount }); };
  add(words.base, rules.base);
  add(fill(n === 1 ? words.letter : words.letters, { n }), { perLetter: rules.perLetter });
  add(labels.metals[state.metal], rules.metal?.[state.metal]);
  if (state.diamonds) {
    const changed = changedStones(state);
    if (state.pave !== 'none') {
      add(words[state.pave], rules.pave?.[state.pave]);
      if (state.stone !== 'Round') {
        const stones = info.stones ?? (rules.stonesPerLetter?.[state.pave] || 0) * n;
        const plain = Math.max(0, stones - changed.filter(([id]) => !isAccent(id)).length);
        add(fill(words.fancy, { shape: labels.shapes[state.stone] }), plain * (rules.fancyStone || 0));
      }
    }
    add(fill(words.accent, { shape: labels.shapes[state.shape] }), rules.accent?.[state.shape]);
    add(fill(words.changed, { n: changed.length }), changed.length * (rules.changedStone || 0));
  }
  add(fill(words.chain, { n: state.chain }), rules.chain?.[state.chain]);
  return { total: lines.reduce((sum, line) => sum + line.amount, 0), lines };
}

// No cents, unless a real store price has them.
export function formatPrice(amount, rules = DEFAULT_RULES) {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return new Intl.NumberFormat(rules.locale || 'en-CA', {
    style: 'currency', currency: safeCurrency(rules.currency),
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(amount);
}

/* ---------- Shopify ---------- */

// "T: 2 Radiant, N: 1 Princess". letters: {stoneId: letter}, remembered from the taps.
export function describeChanged(state, labels = DEFAULT_LABELS, letters = {}) {
  const groups = new Map();
  for (const [id, cut] of changedStones(state)) {
    const where = isAccent(id) || !letters[id] ? labels.changedAccent : upper(letters[id]);
    const cuts = groups.get(where) || groups.set(where, new Map()).get(where);
    cuts.set(cut, (cuts.get(cut) || 0) + 1);
  }
  return [...groups].map(([where, cuts]) =>
    `${where}: ${[...cuts].map(([cut, n]) => `${n} ${labels.shapes[cut]}`).join(' and ')}`).join(', ');
}

// Line item properties shown in the cart. The underscore key is hidden there and kept for the workshop.
export function lineItemProperties(state, rules = DEFAULT_RULES, labels = DEFAULT_LABELS, info = {}) {
  const key = labels.properties, { name, font, metal, diamonds, shape, pave, stone, chain } = state;
  const changed = changedStones(state), letters = diamonds && pave !== 'none';
  const out = {
    [key.name]: name,
    [key.font]: labels.fonts[font],
    [key.metal]: labels.metals[metal],
    [key.diamonds]: diamonds ? labels.propertyDiamonds[pave] : labels.withoutDiamonds,
  };
  if (letters) out[key.stone] = labels.shapes[stone];
  if (diamonds) out[key.shape] = labels.shapes[shape];
  if (changed.length) out[key.changed] = describeChanged(state, labels, info.letters);
  out[key.chain] = fill(labels.chainValue, { n: chain });
  out._np_config = JSON.stringify({
    v: 1, name, font, metal, diamonds, ...(diamonds && { shape, pave }), ...(letters && { stone }),
    ...(changed.length && { custom: Object.fromEntries(changed) }), chain,
  });
  return out;
}

const SETTINGS = { none: 'Accent diamond only', light: 'Light pavé', full: 'Full pavé', outline: 'Letter outline' };

export const variantTitleParts = (state, labels = DEFAULT_LABELS) => ({
  metal: labels.metals[state.metal],
  letters: countLetters(state.name),
  setting: state.diamonds ? SETTINGS[state.pave] : 'Without diamonds',
});

// Variant for this state, or null. A field left out of a variant matches anything.
// metal, setting: id or label. letters: 4, "4", "4 letters" or a range such as "3-5".
export function findVariant(state, variants = [], labels = DEFAULT_LABELS) {
  const want = variantTitleParts(state, labels);
  const same = (a, ...b) => b.some(x => String(a).trim().toLowerCase() === String(x).toLowerCase());
  const lettersFit = value => {
    const [from, to = from] = (String(value).match(/\d+/g) || []).map(Number);
    return want.letters >= from && want.letters <= to;
  };
  return (variants || []).find(v =>
    (v.metal == null || same(v.metal, state.metal, want.metal, DEFAULT_LABELS.metals[state.metal])) &&
    (v.letters == null || lettersFit(v.letters)) &&
    (v.setting == null || same(v.setting, want.setting, ...(state.diamonds ? [state.pave, labels.paves[state.pave]] : [labels.withoutDiamonds])))) || null;
}
