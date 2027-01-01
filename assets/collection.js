(() => {
  const small = matchMedia('(max-width: 989px)');

  function init() {
    document.querySelectorAll('[data-collection]').forEach((root) => {
      if (root.dataset.ready) return;
      root.dataset.ready = 'true';
      const sample = root.hasAttribute('data-sample');
      const $ = (q) => root.querySelector(q);
      const $$ = (q) => [...root.querySelectorAll(q)];
      let timer;

      /* Phone drawer */
      const isOpen = () => Boolean($('.filters.is-open'));
      const drawer = (on) => {
        const box = $('[data-drawer]');
        if (!box) return;
        box.classList.toggle('is-open', on);
        if (on) { box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); } else { box.removeAttribute('role'); box.removeAttribute('aria-modal'); }
        $('[data-drawer-open]').setAttribute('aria-expanded', String(on));
        (on ? $('[data-drawer-close]') : $('[data-drawer-open]')).focus();
      };

      /* Set the worn pictures among the pieces, and let the last one close the row. */
      const asked = sample && new URLSearchParams(location.search).get('for');
      const place = () => {
        const list = $('.col__grid');
        if (!list) return;
        const shown = [...list.children].filter((li) => !li.hidden && !li.matches('.col__look'));
        const looks = [...list.querySelectorAll('[data-look]')];
        const end = list.querySelector('[data-end]');
        looks.forEach((l) => { l.hidden = true; l.classList.remove('col__look--right', 'col__look--left'); });
        const of = (key) => looks.filter((l) => l.dataset.look.split(',').includes(key));
        let mine = of(asked || list.dataset.key);
        if (!mine.length) mine = of('all');
        const n = shown.length;
        const spots = n < 4 ? [] : n < 8 ? [[2, 'right']] : [[4, 'right'], [8, 'left']];
        spots.forEach(([at, side], i) => {
          if (!mine[i] || n < at + (at === 2 ? 2 : 4)) return;
          mine[i].classList.add(`col__look--${side}`);
          mine[i].hidden = false;
          shown[at - 1].after(mine[i]);
        });
        if (!end) return;
        const left = (4 - (n % 4)) % 4;
        end.hidden = !n || !left || !list.hasAttribute('data-last');
        end.style.setProperty('--end', left || 1);
        end.style.setProperty('--end-small', n % 2 ? 1 : 2);
        end.classList.toggle('is-wide', n % 2 === 0);
        list.append(end);
      };

      /* Real collections: fetch the new result and put it in place. */
      const load = async (url, push = true) => {
        const open = $$('.fil[open]').map((d) => d.dataset.fil);
        const wasOpen = isOpen();
        const focus = document.activeElement && document.activeElement.id;
        root.classList.add('is-busy');
        try {
          const u = new URL(url, location.href);
          const ask = new URL(u);
          ask.searchParams.set('section_id', root.dataset.section);
          const res = await fetch(ask);
          if (!res.ok) throw new Error(res.status);
          const next = new DOMParser().parseFromString(await res.text(), 'text/html').querySelector('[data-collection]');
          if (!next) throw new Error('no section');
          ['.col__bar', '[data-active]', '[data-results]'].forEach((q) => { const a = $(q); const b = next.querySelector(q); if (a && b) a.replaceWith(b); });
          $$('.fil').forEach((d) => { d.open = open.includes(d.dataset.fil); });
          if (wasOpen && $('[data-drawer]')) { const f = $('[data-drawer]'); f.style.transition = 'none'; drawer(true); requestAnimationFrame(() => { f.style.transition = ''; }); }
          place();
          const back = focus && document.getElementById(focus);
          if (back) back.focus({ preventScroll: true });
          if (push) history.pushState({}, '', u);
        } catch { location.href = url; } finally { root.classList.remove('is-busy'); }
      };
      const query = () => {
        const p = new URLSearchParams();
        new FormData($('[data-form]')).forEach((v, k) => { if (v !== '') p.append(k, v); });
        return `${$('[data-form]').getAttribute('action')}?${p}`;
      };

      /* With placeholder pieces on the page: sort and filter what is there. */
      const apply = () => {
        const form = $('[data-form]');
        const data = new FormData(form);
        const list = $('.col__grid');
        const pieces = $$('[data-piece]');
        pieces.forEach((p, i) => { p.dataset.at = p.dataset.at || i; });
        let n = 0;
        pieces.forEach((p) => {
          const ok = ['metal', 'type', 'cut'].every((k) => { const want = data.getAll(k); return !want.length || p.dataset[k].split(',').some((v) => want.includes(v)); });
          p.hidden = !ok;
          if (!p.hidden) n += 1;
        });
        const by = data.get('sort_by');
        const name = (p) => p.querySelector('.card__name').textContent;
        const order = { 'title-ascending': (a, b) => name(a).localeCompare(name(b)) };
        pieces.sort(order[by] || ((a, b) => a.dataset.at - b.dataset.at)).forEach((p) => list.append(p));
        place();
        const count = $('[data-count]');
        count.textContent = `${n} ${n === 1 ? count.dataset.one : count.dataset.other}`;
        $('[data-none]').hidden = n > 0;
        const cut = data.getAll('cut').length > 0;
        $('[data-none-any]').hidden = cut;
        $('[data-none-cut]').hidden = !cut;
        const active = $('[data-active]');
        active.replaceChildren();
        const chip = (text, undo) => {
          const li = $('[data-chip]').content.cloneNode(true);
          li.querySelector('span').textContent = text;
          li.querySelector('button').addEventListener('click', () => { undo(); apply(); });
          active.append(li);
        };
        form.querySelectorAll('.tick input:checked').forEach((i) => chip(i.value, () => { i.checked = false; }));
        form.querySelectorAll('.fil__price input').forEach((i) => { if (i.value !== '') chip(`${i.closest('label').textContent.trim()} ${Number(i.value).toLocaleString('en')}`, () => { i.value = ''; }); });
        if (active.children.length) active.append($('[data-chip-clear]').content.cloneNode(true));
        $$('.fil').forEach((d) => {
          const on = d.querySelectorAll('input:checked').length;
          const s = d.querySelector('summary span');
          s.dataset.label = s.dataset.label || s.textContent;
          s.textContent = s.dataset.label + (on ? ` (${on})` : '');
        });
      };
      /* Arrived from a menu link to a collection that is not in the store yet. */
      const want = asked;
      if (want && /^[a-z0-9-]+$/.test(want)) {
        const names = { her: 'Jewellery for Her', him: 'Jewellery for Him', 'jewelry-for-her': 'Jewellery for Her', 'jewelry-for-him': 'Jewellery for Him' };
        const title = names[want] || want.split('-').map((w) => w[0] ? w[0].toUpperCase() + w.slice(1) : '').join(' ').trim().replace('Jewelry', 'Jewellery');
        const watches = ['timepieces', 'cartier', 'tudor', 'rolex', 'omega', 'audemars-piguet', 'patek-philippe'];
        const picture = $(`template[data-for="${want}"]`);
        /* Which pieces belong under a name such as tennis bracelets or signet rings. */
        const kinds = [[/earring|stud|hoop|huggie/, 'Earrings'], [/bracelet|bangle|cuff/, 'Bracelets'], [/necklace|lariat/, 'Pendants+Chains'], [/pendant|initial|symbol|religious/, 'Pendants'], [/chain|cuban|rope|mooncut/, 'Chains'], [/ring|band|bridal/, 'Rings']];
        const kind = (kinds.find(([test]) => test.test(want)) || [0, ''])[1];
        const h1 = $('.col__head h1');
        document.title = `${title} | DIV Jewellery`;
        h1.textContent = title;
        if (picture && !$('.col__pic')) {
          $('.col__head').prepend(picture.content.cloneNode(true));
          $('.col__head').classList.add('col__head--photo');
        }
        if (kind || watches.includes(want) || /^jewelry-for-/.test(want)) {
          /* No sample timepieces: say so, instead of showing jewellery under a watch. */
          if (watches.includes(want)) {
            $('.col__bar').hidden = true;
            $('[data-results]').replaceChildren($('[data-soon]').content.cloneNode(true));
            return;
          }
          const him = /him$/.test(want);
          if (him || /her$/.test(want)) {
            $$('[data-piece]').forEach((p) => { if ((p.dataset.where || '').split(',').includes('him') !== him) p.remove(); });
          }
          /* Pieces that name this collection: show those alone. Otherwise fall back to the kind of jewellery. */
          const key = want === 'bridal-jewelry' ? 'engagement-rings' : want;
          const belongs = (p) => (p.dataset.where || '').split(',').includes(key);
          const named = !him && !/her$/.test(want) && $$('[data-piece]').some(belongs);
          if (named) $$('[data-piece]').forEach((p) => { if (!belongs(p)) p.remove(); });
          if (named || him || /her$/.test(want)) $$('.tick input').forEach((i) => { if (i.name !== 'cut' && !$$('[data-piece]').some((p) => p.dataset[i.name].split(',').includes(i.value))) i.closest('li').remove(); });
          if (!$$('[data-piece]').some((p) => p.dataset.cut)) $$('.fil[data-fil=cut]').forEach((d) => d.remove());
          const types = named ? [] : kind.split('+');
          $$('.tick input[name=type]').forEach((i) => { i.checked = types.includes(i.value); });
          apply();
        }
      }
      place();
      const change = () => { if (sample) apply(); else load(query()); };

      root.addEventListener('change', (e) => { if (e.target.closest('[data-form]')) { clearTimeout(timer); timer = setTimeout(change, 80); } });
      root.addEventListener('submit', (e) => {
        e.preventDefault();
        clearTimeout(timer);
        if (isOpen()) drawer(false); else $$('.fil[open]').forEach((d) => { d.open = false; });
        change();
      });
      root.addEventListener('click', (e) => {
        if (e.target.closest('[data-drawer-open]')) drawer(true);
        else if (e.target.closest('[data-drawer-close]')) drawer(false);
        else if (e.target.closest('[data-clear]')) {
          $$('.tick input').forEach((i) => { i.checked = false; });
          $$('.fil__price input').forEach((i) => { i.value = ''; });
          apply();
        } else {
          const a = !sample && e.target.closest('[data-active] a,.col__none a');
          if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); load(a.href); }
        }
      });
      root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (isOpen()) { drawer(false); return; }
          const d = $('.fil[open]');
          if (d) { d.open = false; d.querySelector('summary').focus(); }
        }
        if (e.key === 'Tab' && isOpen()) {
          const all = [...$('[data-drawer]').querySelectorAll('button,summary,input')].filter((x) => x.checkVisibility() && !x.disabled);
          const [first, last] = [all[0], all[all.length - 1]];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
      /* On desktop a drop-down closes when you click elsewhere. */
      document.addEventListener('pointerdown', (e) => { if (!small.matches && !e.target.closest('.fil')) $$('.fil[open]').forEach((d) => { d.open = false; }); });
      small.addEventListener('change', () => { if (isOpen()) drawer(false); });
      /* The browser may restore ticked boxes when you come back to the page. */
      if (sample) addEventListener('pageshow', () => { if ($('.tick input:checked') || ($('#sort') && $('#sort').selectedIndex > 0)) apply(); });
      else addEventListener('popstate', () => load(location.href, false));
    });
  }
  init();
  document.addEventListener('shopify:section:load', init);
})();
