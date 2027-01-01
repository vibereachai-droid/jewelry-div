/* Runs the parts a shop server would normally do: bag, search, currency and forms.
   Everything stays in the visitor's own browser. Nothing is sent anywhere. */
(() => {
  const S = window.SITE, BAG = 'div-bag', CUR = 'div-currency';
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off */ } };
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  let cur = get(CUR, 'CAD'); if (cur !== 'USD') cur = 'CAD';
  const show = (n) => `$${n.toLocaleString('en-CA')}`;
  const variant = (id) => { for (const p of S.products) { const v = p.variants.find((x) => String(x.id) === String(id)); if (v) return { p, v }; } return null; };
  const bag = () => get(BAG, []).filter((x) => variant(x.id));

  /* ---- prices: each piece has its own sample price in Canadian and in US dollars ---- */
  const swaps = cur === 'USD' ? S.products.map((p) => [show(p.cad), show(p.usd)]) : [];
  const price = (t) => { const hit = swaps.find(([a]) => t.trim() === a); return hit ? t.replace(hit[0], hit[1]) : t; };
  function prices(root) {
    if (!swaps.length) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode; if (n.data.includes('$')) n.data = price(n.data); }
    root.querySelectorAll('[data-now]').forEach((o) => { if (o.dataset.now) o.dataset.now = price(o.dataset.now); });
  }
  function currency() {
    document.querySelectorAll('[data-currency]').forEach((s) => {
      const pick = [...s.options].find((o) => o.textContent.trim().startsWith(cur));
      if (pick) s.value = pick.value;
      s.form.submit = () => { put(CUR, s.selectedOptions[0].textContent.trim().slice(0, 3)); location.reload(); };
    });
  }

  /* ---- bag ---- */
  function count() {
    const n = bag().reduce((a, x) => a + x.n, 0), link = document.querySelector('.bar__bag');
    if (!link) return;
    link.querySelector('.bar__count')?.remove();
    if (n) link.append(el('span', { className: 'bar__count', textContent: n, ariaHidden: 'true' }));
    link.setAttribute('aria-label', n ? `${S.words.bag}, ${n}` : S.words.bag);
  }
  function drawBag() {
    const box = document.querySelector('.page-cart main .wrap');
    if (!box) return;
    if (!box.emptyView) box.emptyView = [...box.childNodes].filter((n) => n.nodeName !== 'H1');
    const list = bag();
    [...box.childNodes].filter((n) => n.nodeName !== 'H1').forEach((n) => n.remove());
    if (!list.length) { box.append(...box.emptyView); return; }
    let total = 0;
    const set = (id, n) => { put(BAG, bag().map((x) => (x.id === id ? { ...x, n } : x)).filter((x) => x.n > 0)); count(); drawBag(); };
    const rows = list.map(({ id, n }) => {
      const { p, v } = variant(id), each = cur === 'USD' ? p.usd : p.cad; total += each * n;
      const qty = el('input', { type: 'number', min: 0, max: 99, value: n, ariaLabel: `${S.words.quantity}: ${p.title}` });
      qty.addEventListener('change', () => set(id, Math.min(99, Math.max(0, parseInt(qty.value, 10) || 0))));
      const off = el('button', { type: 'button', className: 'textlink', textContent: S.words.remove, ariaLabel: `${S.words.remove}: ${p.title}` });
      off.addEventListener('click', () => set(id, 0));
      return el('div', { className: 'line' }, el('div', {}, el('img', { src: p.image, alt: '', width: 200 })),
        el('div', {}, el('a', { href: `${p.url}?variant=${id}`, textContent: p.title }), ...(p.variants.length > 1 ? [el('br'), `${S.words.size} ${v.title}`] : [])),
        el('div', {}, qty, off, el('br'), show(each * n)));
    });
    box.append(...rows, el('div', { className: 'cart__end' },
      el('p', {}, el('strong', { textContent: `${S.words.subtotal} ${show(total)} ${cur}` }), el('br'), S.words.bagNote),
      el('a', { className: 'btn', href: 'checkout.html', textContent: S.words.checkout })));
  }

  /* ---- search: looks through every piece shown on the jewellery page ---- */
  async function search() {
    const form = document.querySelector('.page-search main form');
    if (!form) return;
    const q = (new URLSearchParams(location.search).get('q') || '').trim();
    form.querySelector('input').value = q;
    if (!q) return;
    const out = el('div', { className: 'grid' }), say = el('p'); say.setAttribute('role', 'status');
    form.after(say, el('br'), out);
    try {
      const page = new DOMParser().parseFromString(await (await fetch('jewellery.html')).text(), 'text/html');
      const plain = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/jewelry/g, 'jewellery');
      const words = plain(q).split(/\s+/).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
      const hits = [...page.querySelectorAll('[data-piece]')].filter((li) => { const t = plain([li.textContent, li.dataset.metal, li.dataset.type, li.dataset.cut, 'jewellery'].join(' ')); return words.every((w) => t.includes(w)); });
      out.append(...hits.map((li) => document.importNode(li.querySelector('.card'), true)));
      prices(out);
      say.textContent = `${hits.length} ${hits.length === 1 ? 'result' : 'results'} for “${q}”`;
    } catch { say.textContent = 'Search is not available right now.'; }
  }

  /* ---- forms ---- */
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (e.defaultPrevented || form.method !== 'post') return;
    e.preventDefault();
    const kind = form.querySelector('[name=form_type]')?.value;
    if (kind === 'product') {
      const id = String(new FormData(form).get('id')), list = bag(), old = list.find((x) => x.id === id);
      if (!variant(id)) return;
      const n = Math.max(1, parseInt(new FormData(form).get('quantity'), 10) || 1);
      if (old) old.n = Math.min(99, old.n + n); else list.push({ id, n });
      put(BAG, list); location.href = 'bag.html'; return;
    }
    const note = el('p', { className: kind === 'customer' ? 'signup__msg' : 'ask__note', tabIndex: -1 });
    note.setAttribute('role', 'status');
    note.append(`${S.words.notSent} `, el('a', { className: 'textlink', href: S.instagram, target: '_blank', rel: 'noopener', textContent: 'Instagram' }), '.');
    form.querySelectorAll('[data-static-note]').forEach((n) => n.remove());
    note.dataset.staticNote = '';
    form.append(note);
    form.querySelectorAll(':disabled').forEach((f) => { f.disabled = false; });
    note.focus({ preventScroll: true }); note.scrollIntoView({ block: 'nearest' });
  });

  /* A link to one size opens with that size chosen. */
  const asked = new URLSearchParams(location.search).get('variant'), sizes = document.querySelector('[data-variants]');
  if (asked && sizes && [...sizes.options].some((o) => o.value === asked)) sizes.value = asked;

  prices(document.body); currency(); count(); drawBag(); search();
  addEventListener('storage', (e) => { if (e.key === BAG) { count(); drawBag(); } });
})();
