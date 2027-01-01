(() => {
  const root = document.documentElement;

  /* The bar tightens once the top strip has scrolled away. */
  const onScroll = () => root.classList.toggle('is-stuck', window.scrollY > 38);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  function initHeader() {
    const header = document.querySelector('[data-header]');
    if (!header || header.dataset.ready) return;
    header.dataset.ready = 'true';
    const items = [...header.querySelectorAll('[data-nav-item]')].map((el) => ({
      el, button: el.querySelector('button'), panel: el.querySelector('.panel'), cats: [...el.querySelectorAll('[data-cat]')],
    }));
    let current = null;
    let timer;
    let pointer = 'mouse';

    /* A category in the first column shows its styles in the second. */
    const pick = (item, cat) => item.cats.forEach((c) => {
      const on = c === cat;
      c.setAttribute('aria-expanded', String(on));
      document.getElementById(c.getAttribute('aria-controls')).classList.toggle('is-on', on);
    });
    const set = (item, on) => {
      if (on && item.cats[0]) pick(item, item.cats[0]);
      item.button.setAttribute('aria-expanded', String(on));
      item.panel.classList.toggle('is-open', on);
      item.panel.inert = !on;
    };
    const open = (item) => {
      clearTimeout(timer);
      if (current === item) return;
      if (current) {
        /* Moving from one menu to the next swaps the content without closing. */
        header.classList.add('is-switching');
        set(current, false);
        set(item, true);
        void item.panel.offsetHeight;
        requestAnimationFrame(() => header.classList.remove('is-switching'));
      } else set(item, true);
      current = item;
    };
    const close = () => {
      clearTimeout(timer);
      if (current) set(current, false);
      current = null;
    };
    const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };

    items.forEach((item) => {
      item.el.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') later(() => open(item), current ? 110 : 70);
      });
      item.el.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') later(close, 180);
      });
      item.button.addEventListener('pointerdown', (e) => { pointer = e.pointerType; });
      item.button.addEventListener('click', (e) => {
        const byMouse = e.detail > 0 && pointer === 'mouse';
        if (current === item && !byMouse) close();
        else open(item);
      });
      item.el.addEventListener('focusout', (e) => {
        if (current === item && e.relatedTarget && !item.el.contains(e.relatedTarget)) close();
      });
    });

    /* Phone menu: drops down from the bar, full width. */
    const burger = header.querySelector('[data-burger]');
    const mobile = header.querySelector('[data-mobile]');
    const main = document.getElementById('main');
    /* Each category opens its own screen; back returns to the one before. */
    const screens = [...mobile.querySelectorAll('[data-screen]')];
    const path = [screens[0]];
    const openers = [];
    const draw = () => screens.forEach((s) => {
      const at = path.indexOf(s);
      s.classList.toggle('is-here', at === path.length - 1);
      s.classList.toggle('is-behind', at > -1 && at < path.length - 1);
      s.inert = at !== path.length - 1;
    });
    const forward = (button) => {
      const next = document.getElementById(button.dataset.openScreen);
      if (!next) return;
      const name = next.querySelector('[data-back-name]');
      const from = path[path.length - 1].querySelector('.menu__title');
      if (name && from) name.textContent = `${burger.dataset.backTo} ${from.textContent}`;
      next.scrollTop = 0;
      path.push(next);
      openers.push(button);
      draw();
      next.querySelector('[data-back]').focus({ preventScroll: true });
    };
    const back = () => {
      if (path.length < 2) return false;
      path.pop();
      draw();
      openers.pop().focus({ preventScroll: true });
      return true;
    };
    const setMobile = (on) => {
      if (on) {
        path.length = 1;
        openers.length = 0;
        screens[0].scrollTop = 0;
        draw();
        mobile.style.setProperty('--menu-h', `${innerHeight - header.getBoundingClientRect().bottom}px`);
      }
      mobile.classList.toggle('is-open', on);
      mobile.inert = !on;
      burger.setAttribute('aria-expanded', String(on));
      burger.setAttribute('aria-label', on ? burger.dataset.close : burger.dataset.open);
      root.style.overflow = on ? 'hidden' : '';
      if (main) main.inert = on;
    };
    burger.addEventListener('click', () => setMobile(burger.getAttribute('aria-expanded') !== 'true'));
    addEventListener('resize', () => {
      if (mobile.classList.contains('is-open')) mobile.style.setProperty('--menu-h', `${innerHeight - header.getBoundingClientRect().bottom}px`);
    });
    mobile.addEventListener('click', (e) => {
      const next = e.target.closest('[data-open-screen]');
      if (next) forward(next);
      else if (e.target.closest('[data-back]')) back();
      else if (e.target.closest('a')) setMobile(false);
    });
    header.querySelector('[data-search]').addEventListener('click', (e) => {
      if (matchMedia('(min-width: 990px)').matches) return;
      e.preventDefault();
      setMobile(true);
      mobile.querySelector('input[type=search]').focus();
    });
    matchMedia('(min-width: 990px)').addEventListener('change', (e) => { if (e.matches) setMobile(false); else close(); });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (current) {
        const { el, button } = current;
        const inside = el.contains(document.activeElement);
        close();
        if (inside) button.focus();
      } else if (burger.getAttribute('aria-expanded') === 'true') {
        if (!back()) {
          setMobile(false);
          burger.focus();
        }
      }
    });
    document.addEventListener('pointerdown', (e) => {
      if (current && !current.el.contains(e.target)) close();
    });

    /* Theme editor: selecting a menu item opens it. */
    document.addEventListener('shopify:block:select', (e) => {
      const item = items.find((i) => i.el === e.target);
      if (item) open(item);
    });
    document.addEventListener('shopify:block:deselect', close);

    header.addEventListener('pointerover', () => {
      header.querySelectorAll('.panel img').forEach((img) => { img.loading = 'eager'; });
    }, { once: true });
    items.filter((i) => i.cats.length).forEach((item) => {
      let wait;
      item.cats.forEach((cat) => {
        const list = document.getElementById(cat.getAttribute('aria-controls'));
        /* The short wait lets the pointer cross other names on its way to the second column. */
        cat.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(wait); wait = setTimeout(() => pick(item, cat), 130); } });
        cat.addEventListener('pointerleave', () => clearTimeout(wait));
        cat.addEventListener('focus', () => pick(item, cat));
        cat.addEventListener('click', (e) => { pick(item, cat); if (!e.detail) list.querySelector('a').focus(); });
        cat.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); pick(item, cat); list.querySelector('a').focus(); } });
        list.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); cat.focus(); } });
      });
    });
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* Product rows: arrows move the row along. */
  function initRows() {
    document.querySelectorAll('[data-row]').forEach((row) => {
      const track = row.querySelector('[data-track]');
      const arrows = row.querySelector('.arrows');
      if (row.dataset.ready || !arrows) return;
      row.dataset.ready = 'true';
      const [prev, next] = [row.querySelector('[data-prev]'), row.querySelector('[data-next]')];
      const move = (dir) => track.scrollBy({ left: dir * track.clientWidth * 0.7, behavior: still.matches ? 'auto' : 'smooth' });
      const update = () => {
        const max = track.scrollWidth - track.clientWidth;
        arrows.hidden = max < 8;
        prev.setAttribute('aria-disabled', String(track.scrollLeft < 8));
        next.setAttribute('aria-disabled', String(track.scrollLeft > max - 8));
      };
      prev.addEventListener('click', () => move(-1));
      next.addEventListener('click', () => move(1));
      track.addEventListener('scroll', update, { passive: true });
      new ResizeObserver(update).observe(track);
      update();
    });
  }

  /* Forms: a link such as ?piece=Ring fills in that answer. */
  function initForms() {
    const params = new URLSearchParams(location.search);
    document.querySelectorAll('.ask [data-key]').forEach((field) => {
      const value = field.dataset.key && params.get(field.dataset.key);
      if (!value) return;
      const same = (v) => v.toLowerCase() === value.toLowerCase();
      const select = field.querySelector('select');
      if (select) { const o = [...select.options].find((x) => same(x.value)); if (o) select.value = o.value; }
      const radio = [...field.querySelectorAll('input[type=radio]')].find((r) => same(r.value));
      if (radio) radio.checked = true;
    });
  }

  /* Content settles into place the first time it is seen. */
  function initReveal() {
    const all = [...document.querySelectorAll('[data-reveal]:not(.is-in)')];
    all.forEach((el) => { if (el.dataset.reveal === 'kids') [...el.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 7))); });
    if (still.matches || !('IntersectionObserver' in window) || (window.Shopify && Shopify.designMode)) {
      all.forEach((el) => el.classList.add('is-in'));
      return;
    }
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting && e.boundingClientRect.top > 0) return;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    }), { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
    all.forEach((el) => io.observe(el));
  }

  /* Newsletter offer: once per visitor, after some time and once half the page has been read. */
  function initOffer() {
    const offer = document.querySelector('[data-offer]');
    if (!offer || offer.dataset.ready) return;
    offer.dataset.ready = 'true';
    const KEY = 'div-offer-seen';
    const seen = () => { try { return localStorage.getItem(KEY); } catch { return '1'; } };
    const mark = () => { try { localStorage.setItem(KEY, '1'); } catch { /* storage is off */ } };
    let downOn = null;
    offer.addEventListener('pointerdown', (e) => { downOn = e.target; });
    offer.addEventListener('click', (e) => {
      if ((e.target === offer && downOn === offer) || e.target.closest('[data-offer-close]')) offer.close();
    });
    offer.addEventListener('close', mark);
    if (window.Shopify && Shopify.designMode) {
      document.addEventListener('shopify:section:select', (e) => { if (e.target.contains(offer)) offer.showModal(); });
      document.addEventListener('shopify:section:deselect', (e) => { if (e.target.contains(offer)) offer.close(); });
      return;
    }
    /* After signing up in the pop-up the page reloads: show the answer where it was asked for. */
    const SENT = 'div-offer-sent';
    const form = offer.querySelector('form');
    if (form) form.addEventListener('submit', () => { try { sessionStorage.setItem(SENT, '1'); } catch { /* storage is off */ } });
    let sent = false;
    try { sent = sessionStorage.getItem(SENT) === '1'; sessionStorage.removeItem(SENT); } catch { /* storage is off */ }
    const answered = sent && offer.querySelector('.signup__msg');
    if (answered) offer.showModal();
    if (document.querySelector('[data-signup-done]')) { mark(); return; }
    if (answered || seen()) return;
    let read = false;
    const look = () => { if (scrollY + innerHeight > root.scrollHeight * 0.55) { read = true; removeEventListener('scroll', look); } };
    addEventListener('scroll', look, { passive: true });
    const tryShow = () => {
      if (seen()) return;
      const typing = document.activeElement && document.activeElement.matches('input,textarea,select');
      const menuOpen = document.querySelector('.panel.is-open,.menu.is-open');
      if (typing || menuOpen || document.hidden || !read) { setTimeout(tryShow, 3000); return; }
      offer.showModal();
    };
    setTimeout(tryShow, Number(offer.dataset.delay || 15) * 1000);
  }

  /* Footer groups: always open on computers, folded on phones. */
  function initFoot() {
    const wide = matchMedia('(min-width: 990px)');
    const groups = [...document.querySelectorAll('[data-foot]')];
    const set = () => groups.forEach((g) => { g.open = wide.matches; g.firstElementChild.tabIndex = wide.matches ? -1 : 0; });
    groups.forEach((g) => g.firstElementChild.addEventListener('click', (e) => { if (wide.matches) e.preventDefault(); }));
    if (groups.length && !groups[0].dataset.ready) { groups[0].dataset.ready = 'true'; wide.addEventListener('change', set); }
    set();
  }

  /* Choosing a currency reloads the page with prices in it. */
  function initCurrency() {
    document.querySelectorAll('[data-currency]').forEach((s) => {
      s.onchange = () => s.form.submit();
      /* A visitor whose own currency is not offered is moved to the first one that is, once. */
      try {
        if (s.hasAttribute('data-switch') && !(window.Shopify && Shopify.designMode) && !sessionStorage.getItem('div-currency')) {
          sessionStorage.setItem('div-currency', '1');
          s.form.submit();
        }
      } catch { /* storage is off: the visitor can still choose */ }
    });
  }

  const init = () => { initHeader(); initRows(); initForms(); initReveal(); initOffer(); initFoot(); initCurrency(); };
  init();
  document.addEventListener('shopify:section:load', init);
})();

/* Cards: heart, next picture and Discover. Saved creations stay in this browser. */
(() => {
  const KEY = 'div-wishlist', W = JSON.parse(document.getElementById('wish-words')?.textContent || '{}');
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private browsing */ } count(); };
  const icon = (d) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">${d}</svg>`;
  const HEART = icon('<path d="M12 20S3.500 14.800 3.500 8.900A4.600 4.600 0 0 1 12 6.500a4.600 4.600 0 0 1 8.500 2.400C20.500 14.800 12 20 12 20z"/>');
  const NEXT = icon('<path d="M9 5l7 7-7 7"/>');
  const text = (card, part) => card.querySelector(`[class$="__${part}"]`)?.innerText.trim() || '';

  function count() {
    const n = read().length;
    document.querySelectorAll('[data-wish-count]').forEach((el) => { el.hidden = !n; el.textContent = n; });
  }

  function dress(card) {
    const name = card.querySelector('.card__name, .piece-link__name');
    if (!name || card.dataset.dressed) return;
    card.dataset.dressed = 'true';
    let box = card.parentElement;
    if (box.tagName !== 'LI') { box = document.createElement('div'); card.before(box); box.append(card); }
    box.classList.add('has-tools');
    const title = name.textContent.trim(), img = card.querySelector('img');
    const pics = (card.dataset.pics || '').split('|').filter(Boolean);
    const tools = document.createElement('div');
    tools.className = 'tools';
    tools.style.setProperty('--n', Math.max(pics.length, 1));
    tools.innerHTML = `<button class="tool tool--save" type="button">${HEART}</button>` + (pics.length > 1 ? `<button class="tool tool--next" type="button">${NEXT}</button><i class="tools__bar"></i>` : '');
    const go = document.createElement('a');
    go.className = 'btn card__go'; go.href = card.href; go.textContent = W.discover || 'Discover'; go.tabIndex = -1; go.setAttribute('aria-hidden', 'true');
    box.append(tools, go);
    const heart = tools.firstChild;
    const paint = () => {
      const on = read().some((x) => x.title === title);
      heart.setAttribute('aria-pressed', String(on));
      heart.setAttribute('aria-label', `${on ? W.remove : W.add}: ${title}`);
    };
    heart.addEventListener('click', () => {
      const list = read(), at = list.findIndex((x) => x.title === title);
      if (at > -1) list.splice(at, 1);
      else list.unshift({ title, metal: text(card, 'metal'), price: card.querySelector('[class$="__price"] > span:last-of-type')?.textContent.trim() || '', url: card.getAttribute('href'), img: pics[0] || img?.currentSrc || img?.src || '', pics: pics.join('|') });
      save(list); paint();
      if (box.closest('[data-wish-list]')) fill();
    });
    paint();
    const next = tools.querySelector('.tool--next');
    let at = 0;
    next?.setAttribute('aria-label', `${W.next}: ${title}`);
    next?.addEventListener('click', () => {
      at = (at + 1) % pics.length;
      img.removeAttribute('srcset'); img.src = pics[at];
      tools.style.setProperty('--at', at);
      card.classList.add('is-turned');
    });
  }

  function fill() {
    const list = document.querySelector('[data-wish-list]');
    if (!list) return;
    const all = read();
    list.replaceChildren(...all.map((x) => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.className = 'card'; a.href = x.url; a.dataset.pics = x.pics || '';
      a.innerHTML = '<span class="card__pic is-warm"><img alt=""></span><span class="card__name"></span>' + (x.metal ? '<span class="card__metal"></span>' : '') + (x.price ? '<span class="card__price"><span></span></span>' : '');
      a.querySelector('img').src = x.img; a.querySelector('.card__name').textContent = x.title;
      if (x.metal) a.querySelector('.card__metal').textContent = x.metal;
      if (x.price) a.querySelector('.card__price span').textContent = x.price;
      li.append(a); return li;
    }));
    document.querySelector('[data-wish-none]').hidden = all.length > 0;
  }

  const look = () => document.querySelectorAll('.card, .piece-link').forEach(dress);
  const start = () => { count(); fill(); look(); new MutationObserver(look).observe(document.querySelector('main') || document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  addEventListener('storage', (e) => { if (e.key === KEY) { count(); fill(); look(); } });
})();
