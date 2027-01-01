// <name-pendant>: the control panel of the name pendant designer.
// It owns the form, the price and the Shopify hand-over. The 3D scene (np-scene.js) owns the stage.
import {
  OPTIONS, DEFAULTS, DEFAULT_RULES, DEFAULT_LABELS, MAX_LETTERS,
  cleanName, tidyInput, fill, merge, price, formatPrice, safeCurrency,
  lineItemProperties, findVariant, changedStones, isAccent,
} from './np-rules.js';

const HERE = new URL('.', import.meta.url).href;
const SVG = 'http://www.w3.org/2000/svg';
let count = 0; // keeps radio group names apart when a page has two pendants

/* ---------- Small DOM helpers ---------- */

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'on') for (const [type, fn] of Object.entries(value)) el.addEventListener(type, fn);
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.filter(c => c != null));
  return el;
}

/* ---------- Diamond pictures, seen from above ---------- */

function cutIcon(cut) {
  return h('img', { class: 'np-cut', src: `${HERE}shape-${cut.toLowerCase()}.webp`, alt: '', width: 72, height: 72, decoding: 'async' });
}

/* ---------- Element ---------- */

export class NamePendant extends HTMLElement {
  static observedAttributes = ['view', 'theme', 'currency'];

  info = { letters: {} }; // what the scene told us: stone count, and the letter of each tapped diamond

  connectedCallback() {
    this.abort = new AbortController(); // removes page listeners and stops a late scene load
    this.uid = `np${++count}`;
    this.readConfig();
    this.build();
    document.addEventListener('submit', e => this.guardSubmit(e), { capture: true, signal: this.abort.signal });
    // The diamond popover closes on Escape or a tap elsewhere. Taps on the stage arrive as np:pick.
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.picked) this.closePick(); }, { signal: this.abort.signal });
    document.addEventListener('pointerdown', e => {
      if (this.picked && !this.ui.stage.contains(e.target)) this.closePick();
    }, { signal: this.abort.signal });
    this.update();
    this.loadScene(this.abort.signal);
  }

  disconnectedCallback() {
    this.abort?.abort();
    clearTimeout(this.sayTimer);
    this.picked = null;
    this.scene?.dispose();
    this.scene = null;
    this.clearInputs();
    this.root?.remove();
    this.root = null;
  }

  attributeChangedCallback(name, before, value) {
    if (!this.root || before === value) return;
    if (name === 'currency') this.rules.currency = safeCurrency(value);
    if (name === 'view') this.choose('view', value === 'model' ? 'model' : 'studio');
    if (name === 'theme') this.choose('dark', value === 'dark');
    this.update();
  }

  /* ----- Set-up ----- */

  // Attributes win over the JSON config, which wins over the defaults.
  readConfig() {
    let config = {};
    const script = this.querySelector('script[data-np-config]');
    try { if (script) config = JSON.parse(script.textContent) || {}; }
    catch (error) { console.error('name-pendant: the config is not valid JSON.', error); }

    this.labels = merge(DEFAULT_LABELS, config.labels);
    this.rules = merge(DEFAULT_RULES, config.rules);
    this.rules.currency = safeCurrency(this.getAttribute('currency') || this.rules.currency);
    this.variants = Array.isArray(config.variants) ? config.variants : [];

    const pick = (given, all) => {
      const list = Array.isArray(given) ? all.filter(x => given.map(String).includes(String(x))) : all;
      return list.length ? list : all;
    };
    this.options = {
      font: pick(config.fonts, OPTIONS.fonts), metal: pick(config.metals, OPTIONS.metals),
      shape: pick(config.shapes, OPTIONS.shapes), chain: pick(config.chains, OPTIONS.chains),
      stone: pick(config.stones, OPTIONS.stones), pave: OPTIONS.paves,
    };

    const first = this.state || { ...DEFAULTS, ...config.defaults }; // keep choices if the element is moved
    this.state = { ...first };
    for (const [key, list] of Object.entries(this.options)) {
      if (!list.includes(first[key])) this.state[key] = list.includes(DEFAULTS[key]) ? DEFAULTS[key] : list[0];
    }
    if (this.typed === undefined) {
      const given = this.getAttribute('default-name') ?? config.defaultName ?? DEFAULTS.name;
      const name = cleanName(given).name || DEFAULTS.name;
      this.state.name = this.typed = name;
      if (this.hasAttribute('view')) this.state.view = this.getAttribute('view') === 'model' ? 'model' : 'studio';
      if (this.hasAttribute('theme')) this.state.dark = this.getAttribute('theme') === 'dark';
    }
    this.empty = !cleanName(this.typed).name;
  }

  build() {
    const L = this.labels, s = this.state, id = this.uid, ui = this.ui = {};
    const words = (key, list) => list.map(value => ({ value, label: L[key][value] }));

    /* Stage */
    ui.canvas = h('div', { class: 'np-canvas', role: 'img' });
    ui.stage = h('div', { class: 'np-stage' },
      ui.canvas,
      h('p', { class: 'np-loading', role: 'status' }, L.loading),
      h('p', { class: 'np-drag', 'aria-hidden': 'true' }, L.dragHint),
      this.buildPick());
    ui.canvas.addEventListener('np:pick', e => this.onPick(e.detail));
    ui.canvas.addEventListener('np:built', e => this.onBuilt(e.detail));
    ui.canvas.addEventListener('pointerdown', () => ui.stage.classList.add('np-touched'), { once: true });

    /* Name. form="" keeps our controls out of any product form around the element. */
    ui.input = h('input', {
      class: 'np-input', id: `${id}-name`, type: 'text', form: '', value: this.typed,
      autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done',
      'aria-describedby': `${id}-hint ${id}-message`,
      on: {
        input: e => this.onName(e),
        compositionend: () => this.onName({}),
        keydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ui.input.blur(); } },
      },
    });
    const nameField = h('div', { class: 'np-field' },
      h('div', { class: 'np-legend' },
        h('label', { for: `${id}-name` }, L.name),
        ui.count = h('span', { class: 'np-value', 'aria-hidden': 'true' })),
      ui.input,
      h('div', { class: 'np-notes' },
        ui.hint = h('p', { class: 'np-hint', id: `${id}-hint` }, fill(L.nameHint, { max: MAX_LETTERS })),
        ui.message = h('p', { class: 'np-message', id: `${id}-message`, role: 'status' })));

    /* Choices */
    const font = this.group('font', L.font, words('fonts', this.options.font), {
      columns: 3,
      draw: o => h('span', { class: 'np-sample', 'data-font': o.value, 'aria-hidden': 'true' }),
    });
    const metal = this.group('metal', L.metal, words('metals', this.options.metal), {
      columns: 3,
      draw: o => h('span', { class: 'np-swatch', 'data-metal': o.value, 'aria-hidden': 'true' }),
    });
    const diamonds = this.group('diamonds', L.diamonds, [
      { value: true, label: L.withDiamonds }, { value: false, label: L.withoutDiamonds },
    ], { columns: 2 });
    const cuts = { columns: 3, draw: o => cutIcon(o.value), picture: true }; // the stone itself; its name stands beside the title
    const pave = this.group('pave', L.pave, words('paves', this.options.pave), { columns: 4 });
    ui.stone = this.group('stone', L.stone, words('shapes', this.options.stone), cuts);
    const single = h('div', { class: 'np-single' },
      h('p', { class: 'np-hint' }, L.tapHint),
      ui.resetChanged = h('button', { type: 'button', form: '', class: 'np-link', on: { click: () => this.resetCustom() } }));
    const shape = this.group('shape', L.shape, words('shapes', this.options.shape), cuts);
    ui.diamondOptions = h('div', { class: 'np-diamond-options' }, pave, ui.stone, single, shape);
    const chain = this.group('chain', L.chain,
      this.options.chain.map(value => ({ value, label: fill(L.chainValue, { n: value }) })), { columns: 3 });
    const view = this.group('view', L.view, words('views', ['studio', 'model']), { columns: 2 });
    const dark = this.group('dark', L.background, [
      { value: false, label: L.backgrounds.light }, { value: true, label: L.backgrounds.dark },
    ], { columns: 2 });

    /* Price and buttons */
    const button = (cls, label, fn) => h('button', { type: 'button', form: '', class: `np-button ${cls}`, on: { click: fn } }, label);
    ui.download = button('np-download', L.download, () => this.download());
    ui.download.disabled = true;
    ui.add = button('np-add', L.addToBag, () => this.addToCart());
    const summary = h('div', { class: 'np-summary' },
      h('div', { class: 'np-total' }, ui.priceLabel = h('span', null, L.estimate), ui.total = h('span', { class: 'np-amount' })),
      ui.lines = h('dl', { class: 'np-lines' }),
      ui.say = h('p', { class: 'np-hidden', 'aria-live': 'polite', 'aria-atomic': 'true' }),
      ui.stock = h('p', { class: 'np-message', role: 'status' }),
      h('div', { class: 'np-actions' }, ui.add, ui.download),
      ui.note = h('p', { class: 'np-message', role: 'status' }));

    this.root = h('div', { class: 'np-layout', 'data-state': 'loading' },
      ui.stage,
      h('div', { class: 'np-panel' }, h('div', { class: 'np-panel-inner' },
        L.heading ? h('h2', { class: 'np-heading' }, L.heading) : null,
        nameField, font, metal,
        h('div', { class: 'np-diamonds' }, diamonds, ui.diamondOptions),
        chain, h('div', { class: 'np-views' }, view, dark), summary)));

    // Keep the config for a later reconnect; replace any fallback content.
    this.replaceChildren(...this.querySelectorAll('script[data-np-config]'), this.root);
  }

  // One radio group. Real inputs lie over each cell, so touch, keyboard and screen readers just work.
  group(key, legend, options, { columns, draw, hint, picture }) {
    const named = v => options.find(o => String(o.value) === String(v))?.label ?? '';
    const chosen = picture && h('span', { class: 'np-value', 'aria-hidden': 'true' }, named(this.state[key]));
    if (picture) (this.named ??= {})[key] = v => { chosen.textContent = named(v); };
    const cells = options.map((option, i) => {
      const input = h('input', { type: 'radio', form: '', id: `${this.uid}-${key}-${i}`, name: `${this.uid}-${key}`, value: String(option.value) });
      input.checked = this.state[key] === option.value;
      input.addEventListener('change', () => { this.state[key] = option.value; this.named?.[key]?.(option.value); this.update(); });
      return h('div', { class: 'np-cell' }, input,
        h('label', { for: input.id }, draw?.(option), h('span', { class: picture ? 'np-hidden' : 'np-text' }, option.label,
          hint?.(option) ? h('small', null, ` ${hint(option)}`) : null)));
    });
    const field = h('fieldset', { class: `np-field np-group-${key}`, form: '' },
      h('legend', { class: 'np-legend' }, legend, chosen || null),
      h('div', { class: 'np-cells', 'data-columns': columns }, ...cells));
    field.hidden = options.length < 2; // nothing to choose
    return field;
  }

  // Set a radio group from code.
  choose(key, value) {
    this.state[key] = value;
    this.named?.[key]?.(value);
    this.root.querySelectorAll(`[name="${this.uid}-${key}"]`).forEach(r => { r.checked = r.value === String(value); });
  }

  /* ----- One diamond at a time ----- */

  buildPick() {
    const { labels: L, ui } = this;
    const small = (cls, label, fn) => h('button', { type: 'button', form: '', class: cls, on: { click: fn } }, label);
    ui.pick = h('div', { class: 'np-pick', role: 'dialog', 'aria-labelledby': `${this.uid}-pick`, hidden: true },
      h('div', { class: 'np-pick-head' },
        ui.pickTitle = h('p', { id: `${this.uid}-pick`, 'aria-live': 'polite' }),
        ui.pickReset = small('np-link', L.pickReset, () => this.setCut(null)),
        small('np-close', h('span', { class: 'np-hidden' }, L.pickClose), () => this.closePick())),
      h('div', { class: 'np-pick-cuts' }, ...this.options.stone.map(cut =>
        h('button', {
          type: 'button', form: '', class: 'np-pick-cut', 'data-cut': cut, title: L.shapes[cut], on: { click: () => this.setCut(cut) },
        }, cutIcon(cut), h('span', { class: 'np-hidden' }, L.shapes[cut])))));
    return ui.pick;
  }

  // The scene reports a tap: a diamond, or null for empty space.
  onPick(detail) {
    if (!detail || !this.state.diamonds) return this.closePick();
    const { ui } = this;
    if (!this.picked) this.focusBefore = document.activeElement;
    this.picked = detail;
    if (detail.letter) this.info.letters[detail.id] = detail.letter;
    ui.pick.hidden = false;
    this.drawPick();
    // Beside the diamond, inside the stage. On narrow layouts the CSS makes it a bottom strip instead.
    const { clientWidth: W, clientHeight: H } = ui.stage, { offsetWidth: w, offsetHeight: hh } = ui.pick;
    const inside = (value, max) => Math.max(12, Math.min(value, max - 12));
    const gap = 56, top = detail.y + gap + hh + 12 <= H ? detail.y + gap : detail.y - gap - hh; // clear of the stone
    ui.pick.style.setProperty('--np-x', `${inside(detail.x - w / 2, W - w)}px`);
    ui.pick.style.setProperty('--np-y', `${inside(top, H - hh)}px`);
    this.scene?.select?.(detail.id);
    ui.pick.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  drawPick() {
    const { ui, state: s, labels: L, picked } = this;
    if (!picked) return;
    const accent = picked.accent ?? isAccent(picked.id);
    const cut = s.custom[picked.id] || (accent ? s.shape : s.stone);
    this.setText(ui.pickTitle, fill(accent ? L.pickAccent : L.pickLetter, { letter: picked.letter || '', shape: L.shapes[cut] }));
    ui.pick.querySelectorAll('[data-cut]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cut === cut)));
    ui.pickReset.disabled = !(picked.id in s.custom);
  }

  // cut: a shape for the open diamond, or null to give it back the shape of its group.
  setCut(cut) {
    if (!this.picked) return;
    const { [this.picked.id]: _, ...rest } = this.state.custom;
    this.state.custom = cut ? { ...rest, [this.picked.id]: cut } : rest;
    this.update();
  }

  closePick() {
    if (!this.picked) return;
    const { ui, focusBefore } = this, inside = ui.pick.contains(document.activeElement);
    this.picked = null;
    ui.pick.hidden = true;
    this.scene?.select?.(null);
    if (inside && focusBefore?.isConnected) focusBefore.focus({ preventScroll: true });
  }

  resetCustom() {
    this.state.custom = {};
    this.root.querySelector(`[name="${this.uid}-pave"]:checked`)?.focus({ preventScroll: true }); // this button goes away
    this.update();
  }

  // The scene counted the letter diamonds: the price of a fancy cut depends on it.
  onBuilt(detail) {
    const stones = Number(detail?.stones);
    if (!Number.isFinite(stones) || stones === this.info.stones) return;
    this.info.stones = stones;
    if (this.state.diamonds && this.state.pave !== 'none' && this.state.stone !== 'Round') this.update({ sceneToo: false });
  }

  /* ----- 3D scene ----- */

  async loadScene(signal) {
    let scene;
    try {
      const { PendantScene, FONTS = [], METALS = [] } = await import('./np-scene.js');
      if (signal.aborted) return;
      scene = new PendantScene(this.ui.canvas, {
        assets: new URL(this.getAttribute('assets') || HERE, document.baseURI).href,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
      await scene.load();
      if (signal.aborted) return scene.dispose();
      for (const m of METALS) {
        const dot = this.root.querySelector(`[data-metal="${m.id}"]`);
        if (dot && m.swatch) dot.style.background = m.swatch;
      }
      for (const f of FONTS) {
        const sample = this.root.querySelector(`[data-font="${f.id}"]`);
        if (sample) sample.style.fontFamily = `"${f.family}", serif`;
      }
      scene.set({ ...this.state });
      this.scene = scene;
      this.ui.download.disabled = false;
      this.setStage('ready');
      this.update({ quiet: true }); // now the scene can tell which letters a font lacks
    } catch (error) {
      try { scene?.dispose(); } catch { /* it never started */ }
      if (signal.aborted) return;
      console.error('name-pendant: the 3D preview could not start.', error);
      this.scene = null;
      this.ui.canvas.replaceChildren();
      this.ui.stage.append(h('p', { class: 'np-failed', role: 'status' }, this.labels.failed));
      this.ui.download.hidden = true;
      this.setStage('failed');
    }
  }

  setStage(state) {
    this.root.dataset.state = state;
    if (state !== 'loading') this.root.querySelector('.np-loading')?.remove();
  }

  /* ----- Changes ----- */

  onName(event) {
    const input = this.ui.input, raw = input.value;
    let { name, message } = cleanName(raw, MAX_LETTERS, this.labels);
    if (event.isComposing) {
      // Phone keyboards and accent keys compose text: leave the field alone until they finish.
      if (/[\u00B4`^\u00A8~\u02DC]/.test(raw)) message = '';
    } else {
      const { text } = tidyInput(raw);
      if (text !== raw) {
        const caret = tidyInput(raw.slice(0, input.selectionStart ?? raw.length)).text.length;
        input.value = text;
        input.setSelectionRange(caret, caret);
      }
    }
    this.typed = tidyInput(raw).text;
    this.empty = !name;
    if (name) this.state.name = name; // when empty, the last pendant stays
    this.nameMessage = message;
    this.update();
  }

  // Why this pendant cannot be ordered yet, or ''.
  nameProblem() {
    if (this.empty) return this.labels.nameEmpty;
    const missing = this.scene?.missing?.(this.state.name, this.state.font) || [];
    return missing.length ? fill(this.labels.nameMissing, { chars: [...new Set(missing)].join(', ') }) : '';
  }

  // Bring everything in line with the state. quiet: nothing changed, so no event.
  update({ quiet, sceneToo = true } = {}) {
    const { ui, state: s, labels: L, rules } = this;
    // Single diamonds belong to one exact set of letters and setting.
    const set = [s.name, s.font, s.pave, s.diamonds].join('|');
    if (this.lastSet !== undefined && this.lastSet !== set) {
      s.custom = {};
      this.info = { letters: {} };
      this.closePick();
    }
    this.lastSet = set;
    if (sceneToo) try { this.scene?.set({ ...s }); } catch (error) { console.error('name-pendant:', error); }

    this.toggleAttribute('data-np-dark', s.dark);
    ui.canvas.setAttribute('aria-label', fill(L.preview, { name: s.name, metal: L.metals[s.metal] }));
    ui.stage.dataset.view = s.view;
    ui.diamondOptions.hidden = !s.diamonds;
    ui.stone.hidden = s.pave === 'none' || this.options.stone.length < 2;
    const changed = changedStones(s).length;
    ui.resetChanged.hidden = !changed;
    ui.resetChanged.textContent = fill(L.resetChanged, { n: changed });
    this.drawPick();
    ui.count.textContent = fill(L.nameCount, { n: [...this.typed].length, max: MAX_LETTERS });
    this.root.querySelectorAll('.np-sample').forEach(el => { el.textContent = s.name; });
    this.root.style.setProperty('--np-letters', Math.max(4, [...s.name].length));

    const problem = this.nameProblem(), message = this.nameMessage || problem;
    this.setText(ui.message, message);
    ui.hint.hidden = !!message;
    ui.input.setAttribute('aria-invalid', String(!!problem));

    /* Price */
    const estimate = price(s, rules, L, this.info);
    const variant = this.variant = this.empty ? null : findVariant(s, this.variants, L);
    const storePrice = variant?.price != null && Number.isFinite(Number(variant.price)) ? Number(variant.price) : null;
    const total = storePrice ?? estimate.total, shown = formatPrice(total, rules);
    ui.priceLabel.textContent = storePrice == null ? L.estimate : L.price;
    ui.total.textContent = shown;
    ui.lines.hidden = storePrice != null; // the breakdown explains the estimate only
    ui.lines.replaceChildren(...estimate.lines.map(line =>
      h('div', null, h('dt', null, line.label), h('dd', null, formatPrice(line.amount, rules)))));
    clearTimeout(this.sayTimer); // read the price out once typing pauses
    if (!quiet) this.sayTimer = setTimeout(() => { ui.say.textContent = `${ui.priceLabel.textContent}: ${shown}`; }, 700);

    /* Shopify */
    const soldOut = !!variant && variant.available === false;
    const form = this.productForm();
    this.canAdd = !problem && !!variant && !soldOut;
    this.setText(ui.stock, soldOut || (this.variants.length && !variant && !this.empty) ? L.unavailable : '');
    ui.add.hidden = !variant || soldOut || !!form; // a product form has its own button
    ui.add.disabled = !this.canAdd || !!this.adding;
    if (!quiet) this.setText(ui.note, '');

    const properties = problem ? null : lineItemProperties(s, rules, L, this.info);
    this.syncForm(form, properties, variant);
    if (!quiet) {
      this.dispatchEvent(new CustomEvent('pendant:change', {
        bubbles: true,
        detail: {
          state: { ...s }, name: this.empty ? '' : s.name,
          price: { total, currency: rules.currency, formatted: shown, estimate: storePrice == null, lines: storePrice == null ? estimate.lines : [] },
          properties, variantId: this.canAdd ? variant.id : null,
        },
      }));
    }
  }

  // Touch live regions only when the words change, so they are not read twice.
  setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  /* ----- Preview image ----- */

  async download() {
    const { ui, labels: L, scene } = this;
    if (!scene || this.saving) return;
    this.saving = true;
    ui.download.setAttribute('aria-disabled', 'true');
    this.setText(ui.note, L.downloading);
    try {
      const blob = await scene.snapshot({ width: 1600, height: 2000 });
      const name = this.state.name.replace(/'/g, '').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
      const url = URL.createObjectURL(blob);
      const link = h('a', { href: url, download: `${fill(L.fileName, { name })}.png` });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.setText(ui.note, '');
    } catch (error) {
      console.error('name-pendant:', error);
      this.setText(ui.note, L.downloadFailed);
    } finally {
      this.saving = false;
      ui.download.removeAttribute('aria-disabled');
    }
  }

  /* ----- Shopify hand-over ----- */

  // Looked up each time: themes redraw their product form.
  productForm() {
    const selector = this.getAttribute('product-form');
    if (!selector) return null;
    try {
      const found = document.querySelector(selector);
      return found?.matches('form') ? found : found?.querySelector('form') || null;
    } catch { return null; }
  }

  clearInputs() {
    this.formInputs?.forEach(input => input.remove());
    this.formInputs = [];
  }

  // Hidden properties[...] inputs, and the matching variant, in the theme's own product form.
  syncForm(form, properties, variant) {
    this.clearInputs();
    if (!form) return;
    for (const [key, value] of Object.entries(properties || {})) {
      const input = h('input', { type: 'hidden', name: `properties[${key}]`, value });
      form.append(input);
      this.formInputs.push(input);
    }
    const idField = form.querySelector('input[name="id"], select[name="id"]');
    if (idField && variant && idField.value !== String(variant.id)) {
      idField.value = String(variant.id);
      idField.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // Stop the product form while there is no name, or no pendant for sale in this combination.
  guardSubmit(event) {
    const form = this.productForm();
    if (!form || event.target !== form) return;
    const problem = this.nameProblem();
    if (!problem && (this.canAdd || !this.variants.length)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (problem) { this.nameMessage = ''; this.setText(this.ui.message, problem); this.ui.hint.hidden = true; this.ui.input.focus(); }
    else this.ui.stock.scrollIntoView({ block: 'center' });
  }

  // Adds the pendant to the Shopify cart. Resolves to Shopify's answer, or null if nothing was added.
  async addToCart() {
    const { ui, labels: L } = this;
    if (!this.root || !this.canAdd || this.adding) return null;
    const root = window.Shopify?.routes?.root || '/';
    const item = { id: this.variant.id, quantity: 1, properties: lineItemProperties(this.state, this.rules, L, this.info) };
    this.adding = true;
    ui.add.setAttribute('aria-disabled', 'true');
    this.setText(ui.note, L.adding);
    try {
      const response = await fetch(`${root}cart/add.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ items: [item] }),
      });
      if (!response.ok) throw new Error(`cart/add.js answered ${response.status}`);
      const cart = await response.json();
      ui.note.replaceChildren(`${L.added} `, h('a', { href: `${root}cart` }, L.viewBag));
      this.dispatchEvent(new CustomEvent('pendant:added', { bubbles: true, detail: { item, cart } }));
      return cart;
    } catch (error) {
      console.error('name-pendant:', error);
      this.setText(ui.note, L.addFailed);
      return null;
    } finally {
      this.adding = false;
      ui.add.removeAttribute('aria-disabled');
      ui.add.disabled = !this.canAdd;
    }
  }
}

if (!customElements.get('name-pendant')) customElements.define('name-pendant', NamePendant);
