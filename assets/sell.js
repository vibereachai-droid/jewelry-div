/* Sell your watch: two steps, several pieces, photographs. */
(() => {
  const DRAFT = 'div-quote-draft';
  const store = {
    get() { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } },
    set(v) { try { sessionStorage.setItem(DRAFT, JSON.stringify(v)); } catch { /* storage is off */ } },
    clear() { try { sessionStorage.removeItem(DRAFT); } catch { /* storage is off */ } },
  };

  function initQuote(root) {
    if (root.dataset.ready) return;
    root.dataset.ready = 'true';
    if (root.querySelector('[data-posted]')) { store.clear(); return; }
    const form = root.querySelector('form');
    const [one, two] = root.querySelectorAll('[data-step]');
    if (!form || !two) return;
    const $ = (s, el = root) => el.querySelector(s);
    const $$ = (s, el = root) => [...el.querySelectorAll(s)];
    const words = JSON.parse($('[data-words]').textContent);
    const list = $('[data-items]');
    const blank = $('[data-item]').cloneNode(true);
    const endpoint = root.dataset.endpoint;
    const params = new URLSearchParams(location.search);
    const service = ['Sell', 'Trade', 'Consign'].find((x) => x.toLowerCase() === (params.get('service') || '').toLowerCase());
    let uid = 1;
    let step = 1;
    form.noValidate = true;
    const say = (t) => { $('[data-live]').textContent = t; };
    const items = () => $$('[data-item]');
    const field = (name, el = root) => $(`[data-k="${name}"]`, el);
    const own = (name) => $(`[data-f="${name}"]`);

    /* ---- messages under a field ---- */
    const hint = (el, text) => {
      const box = el.closest('.qf,.qshot');
      const id = `${el.id}-err`;
      let p = document.getElementById(id);
      const refs = (el.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== id);
      if (text) {
        if (!p) { p = document.createElement('p'); p.id = id; p.className = 'qerr'; box.append(p); }
        p.textContent = text;
        refs.push(id);
        el.setAttribute('aria-invalid', 'true');
      } else {
        if (p) p.remove();
        el.removeAttribute('aria-invalid');
      }
      if (refs.length) el.setAttribute('aria-describedby', refs.join(' ')); else el.removeAttribute('aria-describedby');
    };
    const good = (el) => {
      const v = el.value.trim();
      if (el.required && !v) return false;
      if (el.type === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
      if (el.type === 'tel') return /^[\d\s()+.\-/x]+$/i.test(v) && v.replace(/\D/g, '').length >= 7;
      if (el.dataset.k === 'price') return !v || /^[^\d]{0,4}\d[\d\s.,']*$/.test(v);
      return true;
    };
    const check = (part) => {
      const wrong = $$('[data-err]', part).filter((el) => {
        const ok = el.closest('[hidden]:not([data-body])') ? true : good(el);
        hint(el, ok ? '' : el.dataset.err);
        return !ok;
      });
      if (wrong.length) wrong[0].focus();
      return !wrong.length;
    };
    form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') && e.target.dataset.err && good(e.target)) hint(e.target, ''); });
    form.addEventListener('focusout', (e) => { const el = e.target; if (el.dataset && el.dataset.err && el.value.trim() && !good(el)) hint(el, el.dataset.err); });

    /* ---- the two steps ---- */
    const show = (n, move) => {
      step = n;
      one.classList.toggle('is-now', n === 1);
      two.classList.toggle('is-now', n === 2);
      two.classList.toggle('is-later', n === 1);
      $('[data-body]', one).hidden = n !== 1;
      $('[data-body]', two).hidden = n !== 2;
      $('[data-edit]').hidden = n !== 2;
      const sum = $('[data-summary]');
      sum.hidden = n !== 2;
      sum.textContent = [`${own('first').value.trim()} ${own('last').value.trim()}`, own('email').value.trim(), own('phone').value.trim(), own('country').value].map((x) => x.replaceAll(' ', '\u00a0')).join('  ·  ');
      if (move) {
        const h = $('h2', n === 1 ? one : two);
        h.focus({ preventScroll: true });
        h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    };
    const next = () => { if (check(one)) show(2, true); };
    $('[data-next]').addEventListener('click', next);
    $('[data-edit]').addEventListener('click', () => show(1, true));
    one.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input:not([type=checkbox])')) { e.preventDefault(); next(); }
    });

    /* ---- one piece ---- */
    const brands = (item) => {
      const select = field('brand', item);
      const before = select.value;
      const pristine = field('brand', blank);
      const wanted = field('category', item).value === root.dataset.watches ? 'watch' : 'other';
      select.replaceChildren(...[pristine.options[0], ...$$(`[data-group="${wanted}"] option`, pristine), $('[data-another]', pristine)].map((o) => o.cloneNode(true)));
      select.value = before;
      if (select.selectedIndex < 0) select.selectedIndex = 0;
      other(item);
    };
    const isOther = (item) => { const o = field('brand', item).selectedOptions[0]; return Boolean(o && 'another' in o.dataset); };
    function other(item) {
      const on = isOther(item);
      $('[data-brand-other]', item).hidden = !on;
      field('brand_other', item).required = on;
      if (!on) hint(field('brand_other', item), '');
    }
    const count = () => {
      items().forEach((item, i) => {
        $('[data-item-title]', item).textContent = words.item.replace('[n]', i + 1);
        $('[data-remove-item]', item).hidden = items().length < 2;
      });
    };
    const setPhoto = (shot, file) => {
      const pic = $('[data-preview]', shot);
      const name = $('[data-filename]', shot);
      const tag = $('[data-tag]', shot);
      const pick = $('[data-pick]', shot);
      tag.dataset.example = tag.dataset.example || tag.textContent;
      pick.dataset.add = pick.dataset.add || pick.textContent;
      if (pic.src) URL.revokeObjectURL(pic.src);
      pic.removeAttribute('src');
      shot.photo = file || null;
      pic.hidden = true;
      name.hidden = !file;
      name.textContent = file ? file.name : '';
      if (file) {
        /* Some browsers cannot draw HEIC pictures: the file name stays in view instead. */
        pic.onload = () => { pic.hidden = false; name.hidden = true; };
        pic.alt = `${tag.dataset.mine}: ${shot.dataset.label}`;
        pic.src = URL.createObjectURL(file);
      }
      tag.textContent = file ? tag.dataset.mine : tag.dataset.example;
      pick.textContent = file ? pick.dataset.replace : pick.dataset.add;
      $('[data-unpick]', shot).hidden = !file;
    };
    const wire = (item) => {
      field('category', item).addEventListener('change', () => brands(item));
      field('brand', item).addEventListener('change', () => { other(item); if (isOther(item)) field('brand_other', item).focus(); });
      $('[data-remove-item]', item).addEventListener('click', () => {
        const at = items().indexOf(item);
        $$('[data-shot]', item).forEach((s) => setPhoto(s, null));
        item.remove();
        count();
        say(words.removed);
        $('[data-item-title]', items()[Math.max(0, at - 1)]).focus();
      });
      $$('[data-shot]', item).forEach((shot) => {
        const input = $('[data-photo]', shot);
        input.addEventListener('change', () => {
          const file = input.files[0];
          input.value = '';
          if (!file) return;
          const okType = /^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || (!file.type && /\.(heic|heif|jpe?g|png|webp)$/i.test(file.name));
          if (!okType) { hint(input, words.type); return; }
          if (file.size > Number(root.dataset.max) * 1048576) { hint(input, words.size); return; }
          hint(input, '');
          setPhoto(shot, file);
        });
        $('[data-unpick]', shot).addEventListener('click', () => { hint(input, ''); setPhoto(shot, null); input.focus(); });
      });
      brands(item);
    };
    const add = () => {
      uid += 1;
      const box = document.createElement('div');
      box.innerHTML = blank.outerHTML.replaceAll('-i1-', `-i${uid}-`);
      const item = box.firstElementChild;
      list.append(item);
      wire(item);
      count();
      return item;
    };
    $('[data-add-item]').addEventListener('click', () => {
      const h = $('[data-item-title]', add());
      say(words.added.replace('[n]', items().length));
      h.focus({ preventScroll: true });
      h.scrollIntoView({ block: 'center' });
    });

    /* ---- what is sent ---- */
    const read = (item) => {
      const o = {};
      $$('[data-k]', item).forEach((el) => { o[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
      if (!isOther(item)) o.brand_other = '';
      o.photos = $$('[data-shot]', item).filter((s) => s.photo).map((s) => ({ key: s.dataset.shot, label: s.dataset.label, file: s.photo }));
      return o;
    };
    const people = () => ({ first: own('first').value.trim(), last: own('last').value.trim(), email: own('email').value.trim(), phone: own('phone').value.trim(), country: own('country').value, news_email: Boolean(own('news_email')?.checked), news_sms: Boolean(own('news_sms')?.checked) });
    const brandOf = (o) => o.brand_other || o.brand;
    const line = (o) => [`${o.category}: ${brandOf(o)}`, o.model, o.reference && `ref. ${o.reference}`].filter(Boolean).join(', ');
    const letter = (who, all) => {
      const news = [who.news_email && 'email', who.news_sms && 'SMS'].filter(Boolean).join(' and ') || 'none';
      const out = [`Name: ${who.first} ${who.last}`, `Email: ${who.email}`, `Phone: ${who.phone}`, `Country: ${who.country}`, `Agreed to news by: ${news}`];
      if (service) out.push(`Would like to: ${service}`);
      all.forEach((o, i) => {
        const set = [o.box && 'box', o.papers && 'papers'].filter(Boolean).join(' and ') || 'not stated';
        const pics = o.photos.map((p) => p.label).join(', ');
        const photos = !pics ? 'none chosen' : endpoint ? `attached (${pics})` : `NOT attached. The client has these ready: ${pics}. Please ask for them in your reply.`;
        out.push('', `ITEM NO. ${i + 1}`, `Category: ${o.category}`, `Brand: ${brandOf(o)}`, `Model: ${o.model || 'not stated'}`, `Reference number: ${o.reference || 'not stated'}`, `Condition: ${o.condition || 'not stated'}`, `Original box and papers: ${set}`, `Asking price: ${o.price ? `${o.currency} ${o.price}` : 'not stated'}`, `Photographs: ${photos}`, `Comments: ${o.comments || 'none'}`);
      });
      return out.join('\n');
    };
    const parcel = (who, all, text) => {
      const data = new FormData();
      Object.entries({ form: $('[name="contact[Form]"]').value, name: `${who.first} ${who.last}`, email: who.email, phone: who.phone, country: who.country, news_by_email: who.news_email ? 'Yes' : 'No', news_by_sms: who.news_sms ? 'Yes' : 'No', message: text }).forEach(([k, v]) => data.append(k, v));
      all.forEach((o, i) => {
        data.append(`item_${i + 1}`, line(o));
        o.photos.forEach((p) => data.append(`item_${i + 1}_photo_${p.key}`, p.file, p.file.name));
      });
      return data;
    };
    const setHidden = (name, value) => {
      let el = $$('[data-made]').find((x) => x.name === name);
      if (!el) { el = document.createElement('input'); el.type = 'hidden'; el.name = name; el.dataset.made = ''; form.append(el); }
      el.value = value;
    };
    const button = $('[data-submit]');
    const label = button.textContent;
    const busy = (on) => { button.disabled = on; button.textContent = on ? button.dataset.busy : label; };

    form.addEventListener('submit', async (e) => {
      const halt = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (step === 1) { halt(); next(); return; }
      if (!$$('[data-err]', one).every(good)) { halt(); show(1, false); check(one); return; }
      if (!check(two)) { halt(); return; }
      const who = people();
      const all = items().map(read);
      const text = letter(who, all);
      if (endpoint) {
        halt();
        const wrong = $('[data-send-error]');
        wrong.hidden = true;
        busy(true);
        try {
          const res = await fetch(endpoint, { method: 'POST', body: parcel(who, all, text), headers: { Accept: 'application/json' } });
          if (!res.ok) throw new Error(res.status);
          store.clear();
          form.hidden = true;
          $('.quote__head').hidden = true;
          const done = $('[data-sent]');
          done.hidden = false;
          done.focus({ preventScroll: true });
          root.scrollIntoView({ block: 'start' });
        } catch {
          wrong.hidden = false;
          busy(false);
        }
        return;
      }
      /* Shopify's own form: one readable letter instead of dozens of loose answers. */
      store.set({ who, service, items: all.map(({ photos, ...o }) => o) });
      const full = $('[data-full-name]');
      full.disabled = false;
      full.value = `${who.first} ${who.last}`;
      $$('[data-k]').forEach((el) => { el.disabled = true; });
      all.forEach((o, i) => setHidden(`contact[Item ${i + 1}]`, line(o)));
      setHidden('contact[body]', text);
    });
    /* Coming back with the browser's Back button. */
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      $$('[data-k]').forEach((el) => { el.disabled = false; });
      $$('[data-made]').forEach((el) => el.remove());
      busy(false);
    });

    /* ---- start ---- */
    wire(items()[0]);
    const fill = (item, o) => {
      field('category', item).value = o.category;
      brands(item);
      Object.entries(o).forEach(([k, v]) => { const el = field(k, item); if (!el) return; if (el.type === 'checkbox') el.checked = v; else el.value = v; });
      other(item);
    };
    const saved = $('[data-failed]') && store.get();
    if (saved) {
      Object.entries(saved.who).forEach(([k, v]) => { const el = own(k); if (!el) return; if (el.type === 'checkbox') el.checked = v; else el.value = v; });
      saved.items.forEach((o, i) => fill(i ? add() : items()[0], o));
    } else {
      const pick = (name) => {
        const want = (params.get(name) || '').toLowerCase();
        const el = field(name, items()[0]);
        const o = want && [...el.options].find((x) => x.value.toLowerCase() === want);
        if (o) el.value = o.value;
      };
      pick('category');
      brands(items()[0]);
      pick('brand');
      other(items()[0]);
    }
    count();
    show(1, false);
  }

  const init = () => document.querySelectorAll('[data-quote]').forEach(initQuote);
  init();
  document.addEventListener('shopify:section:load', init);
})();
