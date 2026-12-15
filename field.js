'use strict';

// The reader and the taxonomy database share one language-aware shell.
window.FieldGuide = (() => {
  const icons = {
    shuffle: '<path d="M3 6h2c6 0 8 12 14 12h2m-4-4 4 4-4 4M3 18h2q2 0 4-3m6-7q2-2 4-2h2m-4-4 4 4-4 4"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    filters: '<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
    grid: '<g fill="currentColor" stroke="none"><rect x="2.5" y="2.5" width="8" height="8" rx="1.4"/><rect x="13.5" y="2.5" width="8" height="8" rx="1.4"/><rect x="2.5" y="13.5" width="8" height="8" rx="1.4"/><rect x="13.5" y="13.5" width="8" height="8" rx="1.4"/></g>',
    tree: '<rect x="3" y="3" width="6" height="5" rx="1"/><path d="M6 8v11h7M6 12h7"/><rect x="13" y="9.5" width="8" height="5" rx="1"/><rect x="13" y="17" width="8" height="5" rx="1"/>',
    prev: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    next: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
    open: '<path d="M5 19 19 5M6 5h13v13"/>',
    sort: '<path d="M4 5h10M4 10h7M4 15h4M17 6v14m-4-4 4 4 4-4"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
  };
  const icon = key => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>`;
  const menu = document.querySelector('.menu-toggle');
  const lab = document.querySelector('.lab-menu');
  const language = window.FieldLanguagePreference.current;
  const games = window.CatalogModel.activities(language);
  const labTitle = language === 'en' ? 'Flower Lab' : '花间实验室';
  lab.querySelector('summary span').textContent = labTitle;
  lab.querySelector('.lab-options').innerHTML = games.map(game => `
    <a class="lab-game nav-${game.key}" href="${game.href}" target="_blank" rel="noopener noreferrer">
      <span class="lab-thumb"></span>
      <span><strong>${game.title}</strong><small>${game.hint}</small></span>${icon('open')}
    </a>`).join('') + `<a class="lab-all" href="#lab">${language === 'en' ? 'All games' : '查看全部游戏'} ${icon('next')}</a>`;
  function labPhotos(plants) {
    for (const game of games) {
      const plant = plants.find(p => p.id === game.plantId);
      if (!plant?.cover) continue;
      const img = new Image();
      img.alt = '';
      img.loading = 'lazy';
      img.src = plant.cover;
      lab.querySelector('.nav-' + game.key + ' .lab-thumb').replaceChildren(img);
    }
  }
  function labPage(main, plants, en) {
    document.title = labTitle + ' · 一株植物的株';
    main.innerHTML = `<section class="lab-page">
      <p class="eyebrow">${en ? 'BOTANICAL GAMES' : 'FLOWER LAB'}</p>
      <h1>${labTitle}</h1>
      <div class="lab-grid">${games.map(game => {
        const plant = plants.find(p => p.id === game.plantId);
        return `<article>
          <a class="lab-play" href="${game.href}" target="_blank" rel="noopener noreferrer">
            ${plant?.cover ? `<div><img src="${esc(plant.cover)}" alt=""></div>` : ''}
            <h2>${game.title}</h2>
            <p>${game.intro}</p>
            <span>${en ? 'Play in Chinese' : '进入游戏'} ${icon('open')}</span>
          </a>
          ${plant ? `<a class="lab-record" href="${link(plant)}">${en ? 'Read the field notes' : '读'+esc(plant.name)+'的观察笔记'} ${icon('next')}</a>` : ''}
        </article>`;
      }).join('')}</div>
    </section>`;
  }
  function toggleMenu(open) {
    if (!open) lab.open = false;
    menu.setAttribute('aria-expanded', open);
    document.querySelector('.topbar').classList.toggle('open', open);
  }
  menu.onclick = event => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    toggleMenu(open);
    if (open && event.detail === 0) document.querySelector('#site-nav a').focus();
  };
  document.addEventListener('click', event => {
    if (lab.contains(event.target) && !event.target.closest('a')) return;
    if (!menu.contains(event.target)) toggleMenu(false);
  });
  document.addEventListener('focusin', event => {
    if (!lab.contains(event.target)) lab.open = false;
    if (!event.target.closest('.topbar')) toggleMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (lab.open) {
      lab.open = false;
      lab.querySelector('summary').focus();
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      toggleMenu(false);
      menu.focus();
    }
  });
  window.addEventListener('hashchange', () => toggleMenu(false));

  // Curated album photos, independent of the newest publication. An empty
  // or unavailable photo falls back to the archive's regular cover.
  const features = [
    ['20260626-01', 'observed-b47db4bdaa32.webp', 'Woodwardia prolifera', 'Fern'],
    ['nymphaea-field-notes', 'observed-2f8d3a3c5c55a978.webp', 'Nymphaea', 'Water lily'],
    ['xinhui-mandarin', 'observed-9d8d3a5b3db14a18.webp', "Citrus reticulata ‘Chachiensis’", 'Xinhui mandarin'],
    ['adiantum-flabellulatum', '', 'Adiantum flabellulatum', 'Maidenhair fern']
  ];
  let current = 0;
  function cover(main, plants, en) {
    const slides = features.flatMap(([id, file, latin, english]) => {
      const plant = plants.find(p => p.id === id);
      if (!plant) return [];
      const images = [...plant.chapters, ...plant.photos];
      const src = file && images.find(entry => entry.image?.endsWith('/' + file))?.image;
      return [{src:src || plant.cover, id, name:en ? english : plant.name, latin}];
    });
    const hero = main.querySelector('.field-cover');
    if (!slides.length) {
      hero.querySelector('.photo-controls').hidden = true;
      return;
    }
    const caption = hero.querySelector('.cover-credit');
    const photo = hero.querySelector('.feature-photo');
    function show(index) {
      current = (index + slides.length) % slides.length;
      const slide = slides[current];
      if (photo.hasAttribute('src') && photo.getAttribute('src') !== slide.src &&
          !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        photo.animate([{opacity:.45}, {opacity:1}], {duration:420, easing:'ease-out'});
      }
      photo.src = slide.src;
      photo.alt = slide.name;
      caption.href = link(slide);
      caption.title = slide.latin;
      caption.innerHTML = `<span>${esc(slide.name)}</span><i lang="la">${esc(slide.latin)}</i>${icon('open')}`;
      hero.dataset.plant = slide.id;
      hero.querySelectorAll('.slide-mark').forEach((b, i) => b.setAttribute('aria-pressed', i === current));
    }
    slides.forEach((slide, index) => {
      const button = document.createElement('button');
      button.className = 'slide-mark';
      button.setAttribute('aria-label', slide.name);
      button.onclick = () => show(index);
      hero.querySelector('.slide-marks').append(button);
    });
    hero.querySelector('.prev').onclick = () => show(current - 1);
    hero.querySelector('.next').onclick = () => show(current + 1);
    hero.querySelector('.photo-controls').onkeydown = event => {
      if (event.key === 'ArrowRight') show(current + 1);
      if (event.key === 'ArrowLeft') show(current - 1);
    };
    let touch;
    hero.addEventListener('touchstart', event => {
      touch = event.touches.length === 1 ? event.touches[0] : null;
    }, {passive:true});
    hero.addEventListener('touchend', event => {
      if (!touch) return;
      const dx = event.changedTouches[0].clientX - touch.clientX;
      const dy = event.changedTouches[0].clientY - touch.clientY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 2) show(current + (dx < 0 ? 1 : -1));
      touch = null;
    });
    show(current);
  }

  // Preserve the reader's choice when returning from an archive. A new visit
  // starts with the filter controls visible and never locks the document.
  let filtersOpen = true;
  let ranksOpen = false;
  function home(main, plants, state, en = false, translated = plants.length) {
    const t = (zh, english) => en ? english : zh;
    const ranks = [
      ['group', '类群', 'Group'], ['subclass', '亚纲', 'Subclass'], ['order', '目', 'Order'],
      ['family', '科', 'Family'], ['genus', '属', 'Genus']
    ];
    const kingdoms = Home.options(plants,'kingdom').sort((a,b) => Number(b.key==='Plantae') - Number(a.key==='Plantae'));
    const all = {key:'', name:'全部物种', latin:'All species', count:plants.length};
    const names = [t('图鉴','Cards'),t('分类树','Taxonomy tree')];
    const by = ['newest','name','taxonomy','count'];
    const sorts = t(['发布时间','物种名称','分类名称','收录数量'],['Publication date','Species name','Taxonomic name','Record count']);
    const checked = value => value ? 'checked' : '';
    const size = state.pageSize || state.size;
    main.innerHTML = `
      <section class="field-cover" aria-label="${t('植物摄影','Field photography')}">
        <img class="feature-photo" fetchpriority="high" alt="">
        <div class="cover-inner">
          <div class="cover-intro">
            <p class="cover-label">BOTANICAL FIELD NOTES</p>
            <h1>${t('从一株植物，<br>认识一片自然。','Discover nature, <br>one plant at a time.')}</h1>
            <button id="random-species" class="random-species" ${plants.length?'':'disabled'}>${icon('shuffle')}${t('随机认识一株','Meet a random species')}</button>
          </div>
          <div class="cover-bottom">
            <div class="slide-marks"></div>
            <div class="photo-controls">
              <a class="cover-credit" aria-live="polite"></a>
              <button class="prev" aria-label="${t('上一张封面','Previous cover')}">${icon('prev')}</button>
              <button class="next" aria-label="${t('下一张封面','Next cover')}">${icon('next')}</button>
            </div>
          </div>
        </div>
      </section>
      <div class="workspace home-workspace ${en?'en-home-workspace':''}">
        <section class="catalog ${en?'en-catalog':''}" aria-label="${t('物种图鉴','Species index')}">
          <div class="filter-column">
            <div class="filter-heading">
              <button id="filter-toggle" aria-controls="home-filters" aria-expanded="true">
                ${icon('filters')}<span>${t('筛选','Filters')}</span>${icon('down')}
              </button>
              <button id="reset" class="en-reset" aria-label="${t('重置筛选','Reset filters')}">${t('重置','Reset')}</button>
            </div>
            <aside class="home-sidebar" id="home-filters" aria-label="${t('筛选物种','Filter species')}">
              <div class="kingdoms">${[all,...kingdoms].map(k=>`<button class="category" data-kingdom="${esc(k.key)}">${esc(en?k.latin:k.name)} <span>${k.count}</span></button>`).join('')}</div>
              <div class="filter-line">
                <label><input type="checkbox" id="drawings" class="en-drawings" ${checked(state.drawings)}>${t('只看附手绘的档案','With sketches')}</label>
                ${en && translated < plants.length ? `<label><input type="checkbox" class="en-only" ${checked(state.translatedOnly)}> English field notes (${translated})</label>` : ''}
                <button id="rank-toggle" aria-controls="rank-options" aria-expanded="${ranksOpen}">${t('分类筛选','Taxonomy')}${icon('down')}</button>
              </div>
              <div id="rank-options">
                ${ranks.map(([key,cn,english])=>`<div class="rank-filter">
                  <label for="${key}-select">${t(cn,english)}${en?'':` <small>${english}</small>`}</label>
                  <button class="rank-find" aria-label="${t('查找'+cn,'Find '+english)}" aria-controls="${key}-search" aria-expanded="false">${icon('search')}</button>
                  <input type="search" hidden id="${key}-search" aria-label="${t('查找'+cn,'Find '+english)}" placeholder="${t('查找'+cn+'名称或学名','Find '+english.toLowerCase())}" autocomplete="off">
                  <select id="${key}-select" data-rank="${key}"></select>
                </div>`).join('')}
                <a class="full-taxonomy-link" href="#classification">${t('查看完整分类','Full taxonomy')} ${icon('open')}</a>
              </div>
            </aside>
          </div>
          <div class="toolbar">
            <div class="catalog-title"><h2 id="result-heading"></h2><span id="result-count" class="en-result-count" role="status"></span></div>
            <div class="catalog-controls">
              <form class="search" role="search">
                ${icon('search')}<label class="sr-only" for="search">${t('搜索物种名称、学名、科属或观察关键词','Search the species index')}</label>
                <input type="search" id="search" autocomplete="off" value="${esc(state.query)}" placeholder="${t('搜索植物、科属或关键词','Search names or field notes')}"><kbd>/</kbd>
              </form>
              <details class="sort-menu">
                <summary aria-label="${t('排序和排版','Sort and layout')}">${icon('sort')}<span></span>${icon('down')}</summary>
                <div class="sort-line">
                  <label>${t('排序方式','Sort by')}<select id="archive-sort">${by.map((key,i)=>`<option value="${key}">${sorts[i]}</option>`).join('')}</select></label>
                  <label>${t('顺序','Order')}<select id="sort-direction"><option value="desc">${t('降序','Descending')}</option><option value="asc">${t('升序','Ascending')}</option></select></label>
                  <label class="mobile-layout-control">${t('图鉴排版','Layout')}<select id="mobile-layout"><option value="double">${t('双列','Two columns')}</option><option value="large">${t('大图','Large cards')}</option></select></label>
                </div>
              </details>
              <div class="view-switch" role="group" aria-label="${t('浏览方式','Browse style')}">
                <button data-view="cards" title="${names[0]}" aria-label="${names[0]}">${icon('grid')}</button>
                <button data-view="tree" title="${names[1]}" aria-label="${names[1]}">${icon('tree')}</button>
              </div>
            </div>
          </div>
          <div class="catalog-list">
            <div id="active-filters" class="active-filters" aria-label="${t('当前筛选','Active filters')}"></div>
            <div id="tree-controls" hidden><button id="home-tree-expand" data-expand>${t('全部展开','Expand all')}</button><button id="home-tree-collapse" data-collapse>${t('全部收起','Collapse all')}</button></div>
            <div id="results" class="en-results"></div>
            <button id="load-more" aria-controls="results" hidden></button>
            <nav class="pagination" id="pagination" aria-label="${t('物种列表分页','Index pages')}">
              <label id="page-size-control">${t('每页','Per page')} <select id="page-size">${[10,20,50].map(n=>`<option value="${n}" ${size===n?'selected':''}>${n}</option>`).join('')}</select></label>
              <div id="pagination-buttons" class="pagination-buttons">
                <button data-step="-1">${t('上一页','Previous')}</button>
                <form class="page-jump"><input name="page" type="text" inputmode="numeric" enterkeyhint="go" autocomplete="off"><span class="page-count"></span><button>${t('跳转','Go')}</button></form>
                <span class="single-page" hidden>1 / 1</span>
                <button data-step="1">${t('下一页','Next')}</button>
              </div>
            </nav>
          </div>
        </section>
      </div>`;
    cover(main, plants, en);
    const catalog = main.querySelector('.catalog');
    const sidebar = main.querySelector('#home-filters');
    const trigger = main.querySelector('#filter-toggle');
    function showFilters(open) {
      filtersOpen = open;
      sidebar.hidden = !open;
      catalog.classList.toggle('filters-open', open);
      trigger.setAttribute('aria-expanded', open);
      trigger.title = open ? t('收起筛选','Hide filters') : t('展开筛选','Show filters');
    }
    showFilters(filtersOpen);
    trigger.onclick = () => {
      // Closing a sticky sidebar can change the column count. Keep the first
      // visible record in view even when several rows have already scrolled by.
      const anchor = catalog.getBoundingClientRect().top < -12 &&
        Array.from(catalog.querySelectorAll('.plant-card,.taxonomy-node>summary,.taxonomy-leaf'))
          .find(item => item.getBoundingClientRect().bottom > 80);
      const top = anchor && anchor.getBoundingClientRect().top;
      showFilters(!filtersOpen);
      if (anchor) window.scrollBy({top:anchor.getBoundingClientRect().top - top, behavior:'instant'});
    };
    const search = catalog.querySelector('#search');
    const prompt = search.placeholder;
    search.title = catalog.querySelector('label[for="search"]').textContent;
    new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      search.placeholder = width >= (en ? 190 : 155) ? prompt :
        width >= 115 ? t('搜索名称或科属','Search species') : t('搜索物种','Search');
    }).observe(search);
    const rankToggle = sidebar.querySelector('#rank-toggle');
    rankToggle.onclick = () => {
      ranksOpen = !ranksOpen;
      rankToggle.setAttribute('aria-expanded',ranksOpen);
    };
    for (const find of sidebar.querySelectorAll('.rank-find')) {
      const input = sidebar.querySelector('#' + find.getAttribute('aria-controls'));
      find.onclick = () => {
        input.hidden = !input.hidden;
        find.setAttribute('aria-expanded', !input.hidden);
        if (input.hidden) {
          input.value = '';
          input.dispatchEvent(new Event('input',{bubbles:true}));
        } else input.focus();
      };
      input.onkeydown = event => {
        if (event.key === 'Escape' && !input.value) { find.click(); find.focus(); }
        if (event.key === 'Enter') {
          event.preventDefault();
          const select = input.nextElementSibling;
          if (input.value.trim() && select.options.length === 2 && select.options[1].value) {
            select.selectedIndex = 1;
            select.dispatchEvent(new Event('change',{bubbles:true}));
          }
          select.focus();
        }
      };
    }
    // If the reader is several rows down, show the first new match after a filter change.
    const revealMatches = () => {
      if (catalog.getBoundingClientRect().top < -12) catalog.scrollIntoView({block:'start',behavior:'instant'});
    };
    catalog.addEventListener('click', e => { if (e.target.closest('.category,#reset')) revealMatches(); });
    sidebar.addEventListener('change', e => {
      if (e.target.matches('select[data-rank],input[type="checkbox"]')) revealMatches();
    });
    sidebar.addEventListener('input',e => {
      if (e.target.matches('.rank-filter input')) updateReset(catalog);
    });
    const menu = main.querySelector('.sort-menu');
    const sort = menu.querySelector('#archive-sort');
    const direction = menu.querySelector('#sort-direction');
    function sortName() {
      const descending = direction.value === 'desc';
      menu.querySelector('summary span').textContent = sort.value === 'newest'
        ? (descending ? t('最新发布','Newest') : t('最早发布','Oldest'))
        : sorts[by.indexOf(sort.value)] + (descending ? ' ↓' : ' ↑');
    }
    sort.value = state.sort;
    direction.value = state.sortDirection || state.direction;
    sortName();
    menu.addEventListener('change', sortName);
    menu.onkeydown = event => {
      if (event.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    };
    menu.onfocusout = event => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    };
  }

  function updateReset(root) {
    root.querySelector('#reset').disabled = !root.querySelector('#search').value &&
      !root.querySelector('#active-filters').children.length &&
      ![...root.querySelectorAll('.rank-filter input')].some(input=>input.value);
  }

  function updateFilters(main, state, en) {
    const t = (zh, english) => en ? english : zh;
    const filterList = main.querySelector('#active-filters');
    for (const [key, selector, title] of [
      ['drawings', '#drawings', t('附手绘', 'Sketches')],
      ['translatedOnly', '.en-only', 'English field notes']
    ]) {
      if (!state[key]) continue;
      const remove = document.createElement('button');
      remove.textContent = title + ' ×';
      remove.onclick = () => main.querySelector(selector).click();
      filterList.append(remove);
    }
    main.querySelector('#filter-toggle').classList.toggle('filtered', !!filterList.children.length);
    updateReset(main);
  }

  document.addEventListener('click', event => {
    const sort = document.querySelector('.sort-menu[open]');
    if (sort && !sort.contains(event.target)) sort.open = false;
  });
  return {home, updateFilters, icon, labPage, labPhotos};
})();
