{
  // Адреса, куди надсилати заявки (CRM, Telegram-бот, пошта). Поки порожньо, форма працює в тестовому режимі.
  const FORM_ENDPOINT = '';
  const PER_PAGE = 10;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const plural = (n, one, few, many) => {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  const norm = (s) => s.toLocaleLowerCase('uk').replace(/[’'ʼ`]/g, '').trim();
  const spec = (n) => `${n} ${plural(n, 'спеціальність', 'спеціальності', 'спеціальностей')}`;

  const LEVELS = { bachelor: 'Бакалаврат', diploma: 'Дипломні програми' };
  const EXAMS = { exam: 'Зі вступним іспитом', open: 'Без вступного іспиту', unknown: 'Умови вступу' };

  // key: ключ у state; test: чи підходить пара «університет + спеціальність»
  const GROUPS = {
    city: { options: CITIES.map((c) => [c, c]), test: (p, v) => p.uni.city === v },
    lang: { options: [['de', 'Німецькою'], ['en', 'Англійською']], test: (p, v) => p.lang === v },
    exam: { options: [['exam', 'Зі вступним іспитом'], ['open', 'Без вступного іспиту']], test: (p, v) => p.exam === v },
  };
  const FILTERS = [
    { id: 'city', label: 'Місто', any: 'Усі міста', groups: ['city'] },
    { id: 'lang', label: 'Мова навчання', any: 'Будь-яка', groups: ['lang'] },
    { id: 'exam', label: 'Тип вступу', any: 'Будь-який', groups: ['exam'] },
  ];
  const SORTS = {
    az: ['За назвою А–Я', (a, b) => a.uni.name.localeCompare(b.uni.name, 'uk')],
    za: ['За назвою Я–А', (a, b) => b.uni.name.localeCompare(a.uni.name, 'uk')],
    many: ['Більше спеціальностей', (a, b) => b.items.length - a.items.length || a.uni.name.localeCompare(b.uni.name, 'uk')],
  };

  // Плаский список спеціальностей: фільтри перевіряють саме їх, а не університет загалом
  const PROGRAMS = UNIVERSITIES.flatMap((uni) =>
    Object.entries(uni.programs).flatMap(([level, sets]) =>
      Object.entries(sets).flatMap(([exam, list]) =>
        list.map((p) => ({ uni, level, exam, name: p.name || p, lang: p.lang || 'de' })))));

  const state = { level: 'bachelor', city: [], lang: [], exam: [], q: '', sort: 'az', page: 1 };
  let openPop = null;   // id відкритого списку
  let draft = {};       // вибір у списку до натискання «Застосувати»
  const openPanels = new Set();

  const uniMatchesQuery = (uni) => {
    const q = norm(state.q);
    return !q || [uni.name, uni.short || '', ...uni.aliases].some((n) => norm(n).includes(q));
  };
  const matches = (p, s, skip) =>
    p.level === s.level && uniMatchesQuery(p.uni) &&
    Object.keys(GROUPS).every((g) => g === skip || !s[g].length || s[g].some((v) => GROUPS[g].test(p, v)));
  const countFor = (group, value, s) =>
    new Set(PROGRAMS.filter((p) => matches(p, s, group) && GROUPS[group].test(p, value)).map((p) => p.uni)).size;
  const results = () => {
    const map = new Map();
    for (const p of PROGRAMS) if (matches(p, state)) map.set(p.uni, [...(map.get(p.uni) || []), p]);
    return [...map].map(([uni, items]) => ({ uni, items })).sort(SORTS[state.sort][1]);
  };
  const labelOf = (group, value) => GROUPS[group].options.find((o) => o[0] === value)[1];
  const activeCount = () => Object.keys(GROUPS).reduce((n, g) => n + state[g].length, 0) + (state.q.trim() ? 1 : 0);

  /* Панель фільтрів */
  $('filters').innerHTML =
    FILTERS.map((f) => `<div class="f" data-f="${f.id}"><span class="lbl" id="l-${f.id}">${f.label}</span>
      <button class="f-btn" id="b-${f.id}" type="button" aria-expanded="false" aria-haspopup="dialog" aria-labelledby="l-${f.id} v-${f.id}"><span id="v-${f.id}"></span><i class="chev"></i></button></div>`).join('') +
    `<div class="f"><label for="q">Пошук</label><div class="f-search"><svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg><input id="q" type="search" placeholder="Назва університету" autocomplete="off"></div></div>
    <div class="f" data-f="sort"><span class="lbl" id="l-sort">Сортування</span>
      <button class="f-btn" id="b-sort" type="button" aria-expanded="false" aria-haspopup="menu" aria-labelledby="l-sort v-sort"><span id="v-sort"></span><i class="chev"></i></button></div>`;

  const closePop = (focus) => {
    if (!openPop) return;
    const box = document.querySelector(`[data-f="${openPop}"]`);
    box.querySelector('.pop').remove();
    box.querySelector('.f-btn').setAttribute('aria-expanded', 'false');
    if (focus) box.querySelector('.f-btn').focus();
    openPop = null;
  };
  const fillPop = (pop, f) => {
    const s = { ...state, ...draft };
    pop.innerHTML = f.groups.map((g) => {
      const G = GROUPS[g];
      return G.options.map(([v, label]) => {
        const n = countFor(g, v, s), on = draft[g].includes(v), off = !n && !on;
        return `<label class="opt${off ? ' off' : ''}"><input type="checkbox" data-g="${g}" value="${v}"${on ? ' checked' : ''}${off ? ' disabled' : ''}>${label}<small>${n}</small></label>`;
      }).join('');
    }).join('') + '<div class="pop-act"><button class="apply" type="button">Застосувати</button><button class="link reset" type="button">Скинути</button></div>';
  };
  const showPop = (id) => {
    const box = document.querySelector(`[data-f="${id}"]`), pop = document.createElement('div');
    pop.className = 'pop';
    openPop = id;
    box.querySelector('.f-btn').setAttribute('aria-expanded', 'true');
    if (id === 'sort') {
      pop.setAttribute('role', 'menu');
      pop.innerHTML = Object.entries(SORTS).map(([k, [label]]) => `<button class="opt pick" type="button" role="menuitemradio" aria-checked="${k === state.sort}" data-sort="${k}">${label}</button>`).join('');
    } else {
      const f = FILTERS.find((x) => x.id === id);
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', f.label);
      draft = Object.fromEntries(f.groups.map((g) => [g, [...state[g]]]));
      fillPop(pop, f);
      pop.addEventListener('change', (e) => {
        const { g } = e.target.dataset, v = e.target.value;
        draft[g] = e.target.checked ? [...draft[g], v] : draft[g].filter((x) => x !== v);
        fillPop(pop, f);
        pop.querySelector(`[data-g="${g}"][value="${v}"]`).focus();
      });
    }
    box.append(pop);
  };

  $('filters').addEventListener('click', (e) => {
    const btn = e.target.closest('.f-btn');
    if (btn) {
      const id = btn.closest('.f').dataset.f, same = openPop === id;
      closePop();
      if (!same) showPop(id);
      return;
    }
    const sort = e.target.closest('[data-sort]');
    if (sort) { state.sort = sort.dataset.sort; closePop(true); update(); }
    if (e.target.closest('.apply')) { Object.assign(state, draft); closePop(true); update(); }
    if (e.target.closest('.reset')) { for (const g in draft) state[g] = []; closePop(true); update(); }
  });
  document.addEventListener('pointerdown', (e) => { if (openPop && !e.target.closest(`[data-f="${openPop}"]`)) closePop(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openPop) closePop(true);
    else if ($('nav').classList.contains('open')) { toggleNav(false); $('burger').focus(); }
  });
  $('q').addEventListener('input', (e) => { state.q = e.target.value; update(); });

  /* Рівень навчання */
  const setLevel = (level) => {
    state.level = level;
    // Мова і тип вступу залежать від рівня: прибираємо вибір, якого на новому рівні немає
    for (const g of ['lang', 'exam']) state[g] = state[g].filter((v) => PROGRAMS.some((p) => p.level === level && GROUPS[g].test(p, v)));
    openPanels.clear();
    closePop();
    update();
  };
  $('levels').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setLevel(b.dataset.level); });

  const clearAll = () => { Object.assign(state, { city: [], lang: [], exam: [], q: '' }); $('q').value = ''; update(); };
  $('clear').addEventListener('click', () => { clearAll(); $('b-city').focus(); });
  $('chips').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.g === 'q') { state.q = ''; $('q').value = ''; } else state[b.dataset.g] = state[b.dataset.g].filter((v) => v !== b.dataset.v);
    update();
  });

  /* Картки */
  // Мова всередині відкритого списку: спершу збігається з головним фільтром, далі її можна перемкнути окремо
  const panelLang = new Map();
  let lastLang = '';
  const panelHtml = ({ uni }) => {
    const base = PROGRAMS.filter((p) => p.uni === uni && p.level === state.level && (!state.exam.length || state.exam.some((v) => GROUPS.exam.test(p, v))));
    const count = (l) => base.filter((p) => !l || p.lang === l).length;
    let lang = panelLang.get(uni.id) ?? (state.lang.length === 1 ? state.lang[0] : '');
    if (!count(lang)) lang = '';
    const items = base.filter((p) => !lang || p.lang === lang);
    const sw = [['', 'Усі'], ['de', 'Німецькою'], ['en', 'Англійською']].map(([v, t]) => `<button type="button" data-plang="${v}" data-uni="${uni.id}" aria-pressed="${v === lang}"${count(v) ? '' : ' disabled'}>${t} <small>${count(v)}</small></button>`).join('');
    return `<div class="plang" role="group" aria-label="Мова навчання">${sw}</div>` + Object.keys(EXAMS).map((k) => {
      const list = items.filter((p) => p.exam === k);
      if (!list.length) return '';
      return `<div class="grp"><h3>${EXAMS[k]}<b>${k === 'unknown' ? 'Уточнимо на консультації' : spec(list.length)}</b></h3><ul>${list.map((p) => `<li>${esc(p.name)}</li>`).join('')}</ul></div>`;
    }).join('');
  };
  // На фото показуємо лише місто та ці рівні навчання
  const CARD_LEVELS = ['Бакалаврат', 'Магістратура'];
  const cardHtml = (r) => {
    const { uni, items } = r, open = openPanels.has(uni.id);
    const all = PROGRAMS.filter((p) => p.uni === uni && p.level === state.level).length;
    const label = items.length < all ? `${items.length} із ${all} ${all % 10 === 1 && all % 100 !== 11 ? 'спеціальності' : 'спеціальностей'}` : spec(all);
    return `<article class="uni" id="${uni.id}">
      <div class="photo"><img loading="lazy" src="${uni.photo}" alt="${esc(uni.name)}" style="object-position:${uni.photoPosition || '50% 50%'}">
        <div class="tags">${[uni.city, ...uni.levels.filter((l) => CARD_LEVELS.includes(l))].map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <div><h2>${esc(uni.name)}</h2>
          <dl class="facts"><div><dt>Тип</dt><dd>${uni.type}</dd></div><div><dt>Ціна</dt><dd>${uni.price}</dd></div><div><dt>Мова навчання</dt><dd>${uni.language}</dd></div></dl></div></div>
      <div class="body"><p>${esc(uni.description)}</p>
        <button class="acc" type="button" data-acc="${uni.id}" aria-expanded="${open}" aria-controls="p-${uni.id}"><span>Факультети та спеціальності</span><small>${label}</small><i class="chev"></i></button>
          <a class="btn" href="#consult" data-pick="${uni.id}">Консультація щодо вступу <i class="arrow"></i></a>
        <div class="panel" id="p-${uni.id}"${open ? '' : ' hidden'}><div>${panelHtml(r)}</div></div></div></article>`;
  };
  $('list').addEventListener('click', (e) => {
    const pl = e.target.closest('[data-plang]');
    if (pl) {
      const { uni: id, plang } = pl.dataset;
      panelLang.set(id, plang);
      $(`p-${id}`).firstElementChild.innerHTML = panelHtml({ uni: UNIVERSITIES.find((u) => u.id === id) });
      $(`p-${id}`).querySelector(`[data-plang="${plang}"]`).focus({ preventScroll: true });
    }
    const acc = e.target.closest('[data-acc]'), pick = e.target.closest('[data-pick]');
    if (acc) {
      const id = acc.dataset.acc, open = !openPanels.has(id);
      open ? openPanels.add(id) : openPanels.delete(id);
      acc.setAttribute('aria-expanded', open);
      $(`p-${id}`).hidden = !open;
    }
    if (pick) pickUni(UNIVERSITIES.find((u) => u.id === pick.dataset.pick));
    if (e.target.closest('[data-clear]')) clearAll();
  });
  $('pages').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    update(+b.dataset.p);
    $('catalog').scrollIntoView();
  });

  function update(page = 1) {
    if (lastLang !== state.lang.join()) { lastLang = state.lang.join(); panelLang.clear(); }
    const found = results(), n = found.length, total = Math.max(1, Math.ceil(n / PER_PAGE));
    state.page = Math.min(page, total);
    for (const b of $('levels').children) b.setAttribute('aria-pressed', b.dataset.level === state.level);
    for (const f of FILTERS) {
      const picked = f.groups.flatMap((g) => state[g].map((v) => labelOf(g, v)));
      $(`v-${f.id}`).textContent = picked.join(', ') || f.any;
      $(`b-${f.id}`).classList.toggle('on', picked.length > 0);
    }
    $('v-sort').textContent = SORTS[state.sort][0];
    $('found').textContent = `Знайдено ${n} ${plural(n, 'університет', 'університети', 'університетів')}`;
    $('chips').innerHTML = Object.keys(GROUPS).flatMap((g) => state[g].map((v) => `<button type="button" data-g="${g}" data-v="${v}" aria-label="Прибрати фільтр: ${labelOf(g, v)}">${labelOf(g, v)}</button>`)).join('') +
      (state.q.trim() ? `<button type="button" data-g="q" aria-label="Прибрати пошук">«${esc(state.q.trim())}»</button>` : '');
    const active = activeCount();
    $('clear').hidden = !active;
    $('filtersCount').hidden = !active;
    $('filtersCount').textContent = active;
    $('list').innerHTML = n
      ? found.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE).map(cardHtml).join('')
      : `<div class="empty"><img src="assets/img/sticker-star.png" alt=""><h2>Нічого не знайшли</h2><p>За цими умовами в розділі «${LEVELS[state.level]}» поки немає університетів. Змініть фільтри або залиште контакти, і ми підберемо програму разом.</p><div class="row"><button class="link" type="button" data-clear>Очистити фільтри</button><a class="btn" href="#consult">Отримати консультацію <i class="arrow"></i></a></div></div>`;
    $('pages').innerHTML = total < 2 ? '' :
      Array.from({ length: total }, (_, i) => `<button type="button" data-p="${i + 1}" aria-label="Сторінка ${i + 1}"${i + 1 === state.page ? ' aria-current="page"' : ''}>${i + 1}</button>`).join('') +
      `<button type="button" data-p="${state.page + 1}" aria-label="Наступна сторінка"${state.page === total ? ' disabled' : ''}>→</button>`;
  }

  /* Меню та фільтри на телефоні */
  // Меню на телефоні й планшеті займає весь екран: сторінка під ним не гортається і недоступна з клавіатури
  function toggleNav(open) {
    $('nav').classList.toggle('open', open);
    document.documentElement.classList.toggle('menu-open', open);
    $('burger').setAttribute('aria-expanded', open);
    $('burger').setAttribute('aria-label', open ? 'Закрити меню' : 'Відкрити меню');
    for (const el of document.querySelectorAll('main, .footer')) el.inert = open;
  }
  matchMedia('(min-width: 961px)').addEventListener('change', (e) => { if (e.matches) toggleNav(false); });
  $('burger').addEventListener('click', () => toggleNav(!$('nav').classList.contains('open')));
  $('nav').addEventListener('click', (e) => { if (e.target.closest('a')) toggleNav(false); });
  $('filtersToggle').addEventListener('click', () => $('filtersToggle').setAttribute('aria-expanded', $('filters').classList.toggle('open')));
  // Сторінок, на які ведуть ці посилання, ще немає
  document.addEventListener('click', (e) => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });

  /* Форма */
  let picked = null;
  function pickUni(uni) {
    picked = uni;
    $('picked').hidden = !uni;
    if (uni) $('picked').querySelector('b').textContent = uni.name;
  }
  $('picked').querySelector('button').addEventListener('click', () => { pickUni(null); $('fName').focus(); });
  const okContact = (v) => /^@[a-z]\w{3,31}$/i.test(v) || (/^[+\d\s()-]+$/.test(v) && v.replace(/\D/g, '').length >= 9);
  const check = (input, ok) => {
    const err = $(input.getAttribute('aria-describedby'));
    input.setAttribute('aria-invalid', !ok);
    err.hidden = ok;
    return ok;
  };
  for (const id of ['fName', 'fContact']) $(id).addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); $(e.target.getAttribute('aria-describedby')).hidden = true; });
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('fName').value.trim(), contact = $('fContact').value.trim();
    const okN = check($('fName'), name.length > 1), okC = check($('fContact'), okContact(contact));
    if (!okN || !okC) { $(okN ? 'fContact' : 'fName').focus(); return; }
    const btn = $('form').querySelector('.submit');
    btn.disabled = true;
    let html = `<h3>Дякуємо, ${esc(name)}!</h3><p>Зателефонуємо протягом дня${picked ? ` і розповімо про ${esc(picked.short || picked.name)}` : ''}.</p>`;
    if (FORM_ENDPOINT) {
      try {
        const res = await fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, contact, university: picked?.name || null }) });
        if (!res.ok) throw new Error(res.status);
      } catch {
        $('eContact').textContent = 'Не вдалося надіслати. Спробуйте ще раз або зателефонуйте: +43 678 790 7332';
        $('eContact').hidden = false;
        btn.disabled = false;
        return;
      }
    } else html += '<p class="test">Тестовий режим: форму ще не підключено, заявку нікуди не надіслано.</p>';
    $('done').innerHTML = html;
    $('form').hidden = true;
    $('done').hidden = false;
    $('done').focus();
  });

  $('credits').innerHTML = PHOTO_CREDITS.map((c) => `<a href="${c.page}">${esc(c.uni)}</a>: ${esc(c.author)}, ${esc(c.license)}`).join('; ') + '. Фото обрізано.';
  update();
}
