(() => {
  /* Side panels */
  function initPanels() {
    document.querySelectorAll('[data-open]:not([data-ready])').forEach((link) => {
      const panel = document.getElementById(link.dataset.open);
      if (!panel || !panel.showModal) return;
      link.dataset.ready = 'true';
      link.setAttribute('role', 'button');
      link.setAttribute('aria-haspopup', 'dialog');
      const show = (e) => { e.preventDefault(); if (!panel.open) panel.showModal(); };
      link.addEventListener('click', show);
      link.addEventListener('keydown', (e) => { if (e.key === ' ') show(e); });
    });
    document.querySelectorAll('[data-side]:not([data-ready])').forEach((panel) => {
      panel.dataset.ready = 'true';
      let down = null;
      panel.addEventListener('pointerdown', (e) => { down = e.target; });
      panel.addEventListener('click', (e) => { if ((e.target === panel && down === panel) || e.target.closest('[data-side-close]')) panel.close(); });
    });
    document.querySelectorAll('[data-tabs]:not([data-ready])').forEach((bar) => {
      bar.dataset.ready = 'true';
      const tabs = [...bar.querySelectorAll('[role=tab]')];
      const pick = (tab) => tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
      tabs.forEach((t, i) => {
        t.addEventListener('click', () => pick(t));
        t.addEventListener('keydown', (e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = tabs[(i + step + tabs.length) % tabs.length];
          pick(next);
          next.focus();
        });
      });
    });
  }

  /* Gold is chosen by its color, never from a box: the select stays underneath and keeps working */
  const SHADES = [[/rose|pink|rosé/i, '#DBA48C'], [/white|blanc/i, '#DEDFE0'], [/platinum|platine|silver|argent/i, '#D3D5D7'], [/yellow|jaune|gold|or\b/i, '#D9B46A']];
  const shadeOf = (name) => (SHADES.find(([word]) => word.test(name)) || [])[1];
  /* A diamond shape is chosen by its picture */
  const GEMS = [[/^(round|rond|brillant)\b/i, 'round'], [/^ovale?\b/i, 'oval'], [/^(emerald|[ée]meraude)\b/i, 'emerald'], [/^(pear|poire)\b/i, 'pear'], [/^(cushion|coussin)\b/i, 'cushion'], [/^princess/i, 'princess'], [/^radiant\b/i, 'radiant'], [/^asscher\b/i, 'asscher'], [/^marquise\b/i, 'marquise'], [/^(heart|c(œ|oe)ur)\b/i, 'heart']];
  const gemOf = (name) => (GEMS.find(([word]) => word.test(name.trim().replace(/^taille\s+/i, ''))) || [])[1];
  function initShades() {
    document.querySelectorAll('[data-option]:not([data-shaded]),[data-single] [data-variants]:not([data-shaded])').forEach((pick) => {
      const row = pick.closest('.opt');
      const label = row && row.querySelector('label');
      const values = [...pick.options].filter((o) => o.value);
      if (!label || !values.length) return;
      const about = label.textContent.trim();
      const gems = /\b(shape|cut|forme|taille)\b/i.test(about) && values.every((o) => gemOf(o.textContent));
      if (!gems && !(/^(metal|métal|gold|or|colou?r|couleur)$/i.test(about) && values.every((o) => shadeOf(o.textContent)))) return;
      pick.dataset.shaded = 'true';
      const name = document.createElement('span');
      name.className = 'shades__name';
      const set = document.createElement('div');
      set.className = gems ? 'shades shades--gem' : 'shades';
      set.setAttribute('role', 'radiogroup');
      set.setAttribute('aria-label', label.textContent.trim());
      const title = (o) => o.textContent.split(',')[0].trim();
      const keys = values.map((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = gems ? 'shade shade--gem' : 'shade';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-label', o.textContent.trim());
        b.title = title(o);
        if (gems) { const gem = document.createElement('i'); gem.className = `gem gem--${gemOf(o.textContent)}`; gem.setAttribute('aria-hidden', 'true'); b.append(gem); } else b.style.setProperty('--shade', shadeOf(o.textContent));
        b.addEventListener('click', () => { pick.value = o.value; pick.dispatchEvent(new Event('change', { bubbles: true })); });
        set.append(b);
        return b;
      });
      const sync = () => {
        const at = values.findIndex((o) => o.value === pick.value);
        keys.forEach((b, i) => { b.setAttribute('aria-checked', String(i === at)); b.tabIndex = i === Math.max(at, 0) ? 0 : -1; });
        name.textContent = at < 0 ? '' : title(values[at]);
      };
      set.addEventListener('keydown', (e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const next = keys[(keys.indexOf(document.activeElement) + step + keys.length) % keys.length];
        next.click();
        next.focus();
      });
      pick.addEventListener('change', sync);
      label.parentElement.append(name);
      const box = pick.closest('.opt__pick');
      box.hidden = true;
      box.after(set);
      sync();
    });
  }

  /* Sizes and other options */
  function initOptions() {
    initShades();
    document.querySelectorAll('[data-piece-page]:not([data-ready])').forEach((page) => {
      const all = page.querySelector('[data-variants]');
      if (!all) return;
      page.dataset.ready = 'true';
      const box = page.querySelector('[data-options]');
      const buy = page.querySelector('[data-buy]');
      const now = page.querySelector('[data-now]');
      const was = page.querySelector('[data-was]');
      const ref = page.querySelector('[data-ref]');
      const picks = box ? [...box.querySelectorAll('[data-option]')] : [];
      const list = [...all.options].filter((o) => o.value);
      const show = (o, missing) => {
        const out = Boolean(o && o.hasAttribute('data-out'));
        buy.disabled = Boolean(missing) || out;
        buy.textContent = missing ? buy.dataset.none : out ? buy.dataset.out : buy.dataset.in;
        const u = new URL(location.href);
        if (o) {
          now.textContent = o.dataset.now;
          was.textContent = o.dataset.was;
          was.hidden = !o.dataset.was;
          ref.hidden = !o.dataset.sku;
          ref.querySelector('span').textContent = o.dataset.sku;
          if (o.dataset.media) {
            const img = page.querySelector('[data-pics] figure:first-child img');
            if (img && img.src !== new URL(o.dataset.media, location.href).href) { img.removeAttribute('srcset'); img.src = o.dataset.media; }
          }
          u.searchParams.set('variant', o.value);
        } else u.searchParams.delete('variant');
        history.replaceState({}, '', u);
      };
      if (picks.length) {
        box.hidden = false;
        page.querySelector('[data-single]').hidden = true;
        const fits = (o, skip) => picks.every((p, i) => i === skip || !p.value || o.dataset[`o${i + 1}`] === p.value);
        const mark = () => picks.forEach((p, i) => [...p.options].forEach((x) => {
          if (!x.value) return;
          x.dataset.label = x.dataset.label || x.textContent;
          const some = list.filter((o) => fits(o, i) && o.dataset[`o${i + 1}`] === x.value);
          x.textContent = x.dataset.label + (some.some((o) => !o.hasAttribute('data-out')) ? '' : `, ${buy.dataset.out.toLowerCase()}`);
        }));
        const change = () => {
          mark();
          const full = picks.every((p) => p.value);
          const hit = full && list.find((o) => fits(o));
          if (hit) all.value = hit.value;
          show(hit || null, full && !hit);
        };
        picks.forEach((p) => { if (!p.options[0].value) p.required = true; p.addEventListener('change', change); });
        mark();
        if (picks.every((p) => p.value)) change();
      } else {
        const change = () => show(all.value ? all.selectedOptions[0] : null);
        all.addEventListener('change', change);
        if (all.value) change();
      }
    });
  }

  /* Pieces that go with it: hand-picked ones first, then Shopify's own choice. */
  function initMatch() {
    document.querySelectorAll('[data-match][data-url]:not([data-ready])').forEach(async (box) => {
      box.dataset.ready = 'true';
      for (const intent of ['complementary', 'related']) {
        try {
          const res = await fetch(`${box.dataset.url}&intent=${intent}`);
          const next = res.ok && new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('[data-match][data-found]');
          if (next) { box.querySelector('.match__row').replaceWith(next.querySelector('.match__row')); box.hidden = false; return; }
        } catch { return; }
      }
    });
  }
  const init = () => { initPanels(); initOptions(); initMatch(); };
  init();
  document.addEventListener('shopify:section:load', init);
})();
