// Renders content.json as an app: a home menu, one screen per content.md
// section (with a page per group on long screens), and rows that open on tap. Every node is built with createElement
// and textContent, never innerHTML (CLAUDE.md rule 5).

import {
  STATUS_LABELS,
  WASHROOM_TYPES,
  entryContexts,
  directLinkEntry,
  groupScreenId,
  branchChains,
  hasGroupPages,
  noteSaysStatus,
  isInfoCard,
  menuItems,
  normalize,
  parentScreen,
  parseRoute,
  previewTiles,
  routeFor,
  rowParts,
  searchText,
  sharedFacts,
  splitTags,
  statusOf,
} from './guide.js';
import { renderWashrooms3D } from './washrooms-3d.js';

const SEARCH_DELAY_MS = 150;
const COPY_MESSAGE_MS = 2500;

const app = document.getElementById('app');
const title = document.getElementById('screen-title');
const backButton = document.getElementById('back');
const splash = document.getElementById('splash');
const splashStart = document.getElementById('splash-start');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function initSplash() {
  if (!splash) return;
  const dismiss = (immediate = false) => {
    if (splash.hidden || splash.classList.contains('is-leaving')) return;
    if (immediate || reducedMotion.matches) {
      document.body.classList.remove('splash-active', 'splash-unveiling');
      splash.hidden = true;
      splash.classList.remove('is-leaving');
      return;
    }
    document.body.classList.add('splash-unveiling');
    // Force layout so the poised home cards transition cleanly into view.
    void splash.offsetWidth;
    requestAnimationFrame(() => {
      splash.classList.add('is-leaving');
      document.body.classList.remove('splash-active');
    });
    setTimeout(() => {
      splash.hidden = true;
      document.body.classList.remove('splash-unveiling');
    }, 940);
  };
  // Deep links (e.g. #/prayer-facilities) open straight to their screen.
  if (location.hash && location.hash !== '#' && location.hash !== '#/') {
    dismiss(true);
    return;
  }
  document.body.classList.add('splash-active');
  splashStart?.addEventListener('click', () => dismiss(false));
  window.addEventListener('hashchange', () => {
    if (location.hash && location.hash !== '#' && location.hash !== '#/') dismiss(true);
  });
}

initSplash();

const view = {
  maps: { places: {} }, // src/maps/previews.json: map previews by link
  meta: null,
  home: null,
  screens: new Map(), // screen id -> { title, parentTitle, node, rows: Map(entry id -> <details>) }
  contexts: [],
  current: { screen: undefined, entry: null },
  entryPushed: false, // true when opening a row added a history step
  fromParent: new Set(), // screens reached by tapping in from the screen Back leads to
  scroll: new Map(), // screen id (null for home) -> where it was scrolled when a child opened
  timer: 0,
};

start();

async function start() {
  let doc;
  // Map previews are a nicety: if they don't load, the map buttons still work.
  const maps = fetch('maps/previews.json', { cache: 'no-cache' })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  try {
    const response = await fetch('content.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`content.json returned HTTP ${response.status}`);
    doc = await response.json();
    view.maps = (await maps) ?? view.maps;
  } catch (error) {
    app.replaceChildren(h('p', { class: 'load-error' }, 'The guide could not be loaded. Check your connection and refresh the page.'));
    throw error;
  }

  view.meta = doc.meta;
  view.contexts = entryContexts(doc).map((context) => ({ ...context, text: searchText(context) }));

  const fragment = document.createDocumentFragment();
  fragment.append(renderHome(doc));
  for (const section of doc.sections) {
    if (section.published) fragment.append(...renderScreen(section));
  }
  app.replaceChildren(fragment);

  // A shadow under the bar once the screen scrolls, so it reads as fixed.
  const appbar = document.querySelector('.appbar');
  const onScroll = () => appbar.classList.toggle('appbar-raised', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  // Text reflows when the phone rotates or the text size changes, so the status column is re-measured.
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => alignStatuses(view.current.screen ? view.screens.get(view.current.screen).node : view.home.results));
  });

  history.scrollRestoration = 'manual';
  backButton.addEventListener('click', goBack);
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
}

// h('p', { class: 'x' }, 'text', childNode) — strings become text nodes, never markup.
function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null && value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) node.append(child);
  }
  return node;
}

// ——— Home: search and the menu ———

function renderHome(doc) {
  const input = h('input', {
    class: 'search-input',
    id: 'search',
    type: 'search',
    autocomplete: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    enterkeyhint: 'search',
    placeholder: 'Room, food, shop or area',
    'aria-describedby': 'result-count',
  });
  const clear = h('button', { class: 'clear-button', type: 'button', hidden: true }, 'Clear', h('span', { class: 'visually-hidden' }, ' search'));
  const submit = h('button', { class: 'search-submit', type: 'submit', 'aria-label': 'Search' }, searchSubmitIcon());
  const count = h('p', { class: 'result-count', id: 'result-count', 'aria-live': 'polite' });
  const form = h(
    'form',
    { class: 'search', role: 'search' },
    h('label', { class: 'search-label visually-hidden', for: 'search' }, 'Search the guide'),
    h(
      'div',
      { class: 'search-dock' },
      count,
      h('div', { class: 'search-pill' }, searchWandIcon(), input, clear, submit),
    ),
  );

  const menu = h('nav', { class: 'menu', 'aria-label': 'Guide sections' });
  for (const item of menuItems(doc)) {
    const card = menuCardStyle(item.title);
    menu.append(
      h(
        'a',
        { class: `menu-link menu-card-${card.variant}`, href: routeFor(item.id) },
        card.art
          ? h(
              'span',
              { class: 'menu-art-slot', 'aria-hidden': 'true' },
              h('img', { class: `menu-art ${card.artClass}`, src: card.art, alt: '', decoding: 'async' }),
            )
          : h('span', { class: 'menu-tile', 'aria-hidden': 'true' }, menuIcon(item.title)),
        h(
          'span',
          { class: 'menu-content' },
          h('span', { class: 'menu-title' }, item.title),
          h(
            'span',
            { class: 'menu-cta', 'aria-hidden': 'true' },
            h('span', { class: 'menu-cta-label' }, 'Explore'),
            h('span', { class: 'menu-cta-circle' }, exploreArrow()),
          ),
        ),
      ),
    );
  }

  const results = h('div', { class: 'results', hidden: true });
  const emptyTitle = h('p', { class: 'empty-title' });
  const reset = h('button', { class: 'button', type: 'button' }, 'Clear search');
  const empty = h('div', { class: 'empty-state', hidden: true }, emptyTitle, h('p', {}, 'Check the spelling or try a shorter word.'), reset);

  const node = h(
    'div',
    { class: 'view view-home', 'data-screen': 'home', hidden: true },
    menu,
    results,
    empty,
    form,
  );
  view.home = { node, input, clear, count, menu, results, empty, emptyTitle };

  input.addEventListener('input', () => {
    clear.hidden = input.value === '';
    clearTimeout(view.timer);
    view.timer = setTimeout(runSearch, SEARCH_DELAY_MS);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      clearSearch();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    clearTimeout(view.timer);
    runSearch();
    input.blur();
  });
  clear.addEventListener('click', clearSearch);
  reset.addEventListener('click', clearSearch);
  return node;
}

function runSearch() {
  const { input, count, menu, results, empty, emptyTitle } = view.home;
  const query = normalize(input.value);
  if (!query) {
    menu.hidden = false;
    results.hidden = true;
    results.replaceChildren();
    empty.hidden = true;
    count.textContent = '';
    return;
  }

  const groups = new Map();
  for (const context of view.contexts) {
    if (!context.text.includes(query)) continue;
    if (!groups.has(context.section)) groups.set(context.section, []);
    groups.get(context.section).push(context);
  }
  const total = [...groups.values()].reduce((n, list) => n + list.length, 0);

  results.replaceChildren(
    ...[...groups].map(([section, list]) =>
      h(
        'section',
        { class: 'group' },
        h('h2', { class: 'group-title' }, section.title),
        ...list.map(({ entry, subsection }) => renderEntry(entry, { context: subsection?.title })),
      ),
    ),
  );
  menu.hidden = true;
  results.hidden = total === 0;
  alignStatuses(results);
  empty.hidden = total > 0;
  count.textContent = total === 0 ? 'No results' : `${total} ${total === 1 ? 'result' : 'results'}`;
  emptyTitle.textContent = `Nothing matches “${input.value.trim()}”.`;
}

function clearSearch() {
  const { input, clear } = view.home;
  input.value = '';
  clear.hidden = true;
  clearTimeout(view.timer);
  runSearch();
  input.focus();
}

// ——— Screens ———

// A section's screen, plus one page per group where the section has group pages.
function renderScreen(section) {
  const node = h('div', { class: 'view', 'data-screen': section.id, hidden: true });
  const rows = new Map();
  const groupPages = hasGroupPages(section);
  const allSectionEntries = entriesIn(section.blocks, ...(groupPages ? [] : section.subsections.map((sub) => sub.blocks)));
  // With group pages, each page carries its own legend and this screen stays plain.
  const legend = renderLegend(allSectionEntries);
  if (legend) node.append(legend);
  if (allSectionEntries.some((e) => e.fields.some((f) => f.key === 'washrooms'))) {
    const explorer = renderWashrooms3D(allSectionEntries);
    if (explorer) {
      node.append(explorer);
      view.screens.set(section.id, { title: section.title, node, rows });
      return [node];
    }
  }
  if (section.blocks.length) node.append(renderGroup(section.id, section.blocks, null, rows));
  view.screens.set(section.id, { title: section.title, node, rows });

  if (!groupPages) {
    const prayerCards = /prayer|salah|jummah/i.test(section.title);
    for (const subsection of section.subsections) node.append(renderGroup(section.id, subsection.blocks, subsection, rows, { prayerCards }));
    return [node];
  }

  const pages = [];
  const carouselItems = [];
  const directLinks = [];
  for (const subsection of section.subsections) {
    const direct = directLinkEntry(subsection);
    if (direct) {
      directLinks.push(renderDirectLink(direct));
      continue;
    }
    const id = groupScreenId(section, subsection);
    const count = entriesIn(subsection.blocks).filter((e) => !isInfoCard(e)).length;
    carouselItems.push({ id, subsection, count });
    const page = h('div', { class: 'view', 'data-screen': id, hidden: true });
    const pageRows = new Map();
    const pageLegend = renderLegend(entriesIn(subsection.blocks));
    const isSupermarkets = /supermarket/i.test(subsection.title);
    const shopCards = /supermarket|grocer|kitchen|deliver/i.test(subsection.title);
    if (isSupermarkets) {
      page.append(renderSupermarketsView(id, subsection.blocks, pageLegend, pageRows));
    } else {
      if (pageLegend) page.append(pageLegend);
      page.append(renderGroup(id, subsection.blocks, null, pageRows, { foodCards: !shopCards, shopCards }));
    }
    view.screens.set(id, { title: subsection.title, parentTitle: section.title, node: page, rows: pageRows });
    pages.push(page);
  }
  node.append(renderGroupCarousel(section.title, carouselItems, directLinks));
  return [node, ...pages];
}

// Interactive soft-faded Hung Hom / PolyU map with floating brand-logo pins
// and a clean borderless store list underneath (replaces heavy stacked boxes).
const SUPERMARKET_MAP_BOUNDS = { north: 22.3100214, west: 114.1806722, south: 22.3002740, east: 114.1935253 };
// Gentle visual spread for the 4 closely-clustered Baker Street stores so pins never overlap.
const SUPERMARKET_PIN_OFFSETS = {
  'ds-groceries': { dx: -7, dy: -3 },
  'ka-hing-supermarket': { dx: 9, dy: -2 },
  wellcome: { dx: -9, dy: 5 },
  'parknshop-near-hung-hom-halls': { dx: 6, dy: 6 },
};

function projectSupermarketPin(lat, lng, id) {
  const b = SUPERMARKET_MAP_BOUNDS;
  const x = ((lng - b.west) / (b.east - b.west)) * 100;
  const rad = (deg) => (deg * Math.PI) / 180;
  const merc = (deg) => Math.log(Math.tan(Math.PI / 4 + rad(deg) / 2));
  const y = ((merc(b.north) - merc(lat)) / (merc(b.north) - merc(b.south))) * 100;
  const off = SUPERMARKET_PIN_OFFSETS[id] ?? { dx: 0, dy: 0 };
  return { x: Math.max(9, Math.min(91, x + off.dx)), y: Math.max(12, Math.min(86, y + off.dy)) };
}

function renderSupermarketsView(screenId, blocks, legend, rows) {
  const allEntries = entriesIn(blocks);
  const shared = sharedFacts(allEntries);
  const mapEntries = [];
  const infoBlocks = [];
  for (const b of blocks) {
    if (b.type === 'entry' && !isInfoCard(b)) mapEntries.push(b);
    else if (b.type === 'entry') infoBlocks.push(b);
  }

  const mapPins = new Map();
  const listRows = new Map();
  let activeId = null;

  function selectStore(id) {
    activeId = activeId === id ? null : id;
    for (const [key, pin] of mapPins) pin.classList.toggle('active', key === activeId);
    for (const [key, row] of listRows) row.classList.toggle('active', key === activeId);
  }

  // 1. Soft-faded pastel map hero with floating brand-logo pins
  const mapCanvas = h(
    'div',
    { class: 'shop-map-canvas' },
    h('img', { class: 'shop-map-img', src: 'maps/supermarkets-map.webp', alt: 'Map of supermarkets near PolyU and Hung Hom', decoding: 'async' }),
    h('div', { class: 'shop-map-fade', 'aria-hidden': 'true' }),
  );

  for (const entry of mapEntries) {
    const parts = rowParts(entry, shared);
    const place = parts.link ? view.maps.places?.[parts.link.href] : null;
    if (!place) continue;
    const pos = projectSupermarketPin(place.lat, place.lng, entry.id);
    const pinIcon = parts.logo
      ? renderLogo(parts.logo, 'shop-pin-logo')
      : h('span', { class: 'shop-pin-logo shop-pin-blank' }, menuIcon('shop'));
    const pinBtn = h(
      'button',
      {
        type: 'button',
        class: 'shop-map-pin',
        'aria-label': entry.name,
        title: entry.name,
        style: `left: ${pos.x.toFixed(1)}%; top: ${pos.y.toFixed(1)}%`,
      },
      h('span', { class: 'shop-pin-face' }, pinIcon),
    );
    pinBtn.addEventListener('click', () => {
      selectStore(entry.id);
      listRows.get(entry.id)?.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'nearest' });
    });
    mapPins.set(entry.id, pinBtn);
    mapCanvas.append(pinBtn);
  }

  mapCanvas.append(h('span', { class: 'shop-map-credit' }, 'Map © Esri, OpenStreetMap contributors'));

  // 2. Clean borderless store list directly under the map
  const listWrap = h('div', { class: 'shop-flat-list' });
  for (const entry of mapEntries) {
    const parts = rowParts(entry, shared);
    const branchMatch = entry.name.match(/^(.+?)\s*\(([^)]+)\)$/);
    const titleText = branchMatch ? branchMatch[1] : entry.name;
    const subText = branchMatch ? branchMatch[2] : parts.summary;
    const logoNode = parts.logo
      ? renderLogo(parts.logo, 'shop-logo')
      : h('span', { class: 'shop-logo shop-logo-blank' }, menuIcon('shop'));

    const item = h(
      'div',
      { class: 'shop-flat-item', id: `entry-${entry.id}`, 'data-entry-id': entry.id },
      h(
        'button',
        { type: 'button', class: 'shop-flat-select' },
        logoNode,
        h(
          'span',
          { class: 'shop-meta' },
          h('h3', { class: 'row-name' }, titleText, branchMatch ? h('span', { class: 'visually-hidden' }, ` (${branchMatch[2]})`) : null),
          subText ? h('span', { class: 'row-summary' }, subText) : null,
        ),
      ),
      parts.link ? renderLink(parts.link, { pill: true, lightPill: true, compact: true }) : null,
    );
    item.querySelector('.shop-flat-select').addEventListener('click', () => selectStore(entry.id));
    listRows.set(entry.id, item);
    listWrap.append(item);
  }

  const group = h('section', { class: 'group shop-map-screen' }, mapCanvas);
  if (shared.length) group.append(renderShared(shared));
  if (legend) group.append(legend);
  group.append(listWrap);
  for (const info of infoBlocks) group.append(renderInfoCard(info, `entry-${info.id}`, null));
  return group;
}

function entriesIn(...blockLists) {
  return blockLists.flat().filter((b) => b.type === 'entry');
}

function renderGroup(screenId, blocks, subsection, rows, { foodCards = false, prayerCards = false, shopCards = false } = {}) {
  const shared = sharedFacts(entriesIn(blocks));
  const group = h('section', { class: 'group' });
  if (subsection) {
    const id = `group-${subsection.id}`;
    group.setAttribute('aria-labelledby', id);
    group.append(h('h2', { class: 'group-title', id }, subsection.title));
  }

  // When some shops in a group have a logo, the others get a plain tile so names line up.
  const logoSlot = entriesIn(blocks).some((e) => !isInfoCard(e) && e.fields.some((f) => f.key === 'logo'));
  // Shown once above the rows; a status the group's note already states is left to the note.
  const sharedAbove = shared.filter((f) => !(f.key === 'status' && noteSaysStatus(blocks, f.value)));
  let sharedShown = false;
  for (const block of branchChains(blocks)) {
    if (block.type === 'prose') {
      group.append(renderProse(block));
      continue;
    }
    if ((block.type === 'chain' || !isInfoCard(block)) && sharedAbove.length && !sharedShown && !prayerCards) {
      group.append(renderShared(sharedAbove));
      sharedShown = true;
    }
    if (block.type === 'chain') {
      const row = renderChain(block, shared, { foodCard: foodCards, shopCard: shopCards });
      const ids = block.branches.map((b) => b.entry.id);
      for (const id of ids) rows.set(id, row);
      wireRow(row, screenId, ids);
      group.append(row);
      continue;
    }
    const node = renderEntry(block, { shared, routable: true, logoSlot, foodCard: foodCards, prayerCard: prayerCards, shopCard: shopCards });
    const row = node.matches('details') ? node : node.querySelector(':scope > details.row');
    if (row) {
      rows.set(block.id, row);
      wireRow(row, screenId, block.id);
    }
    group.append(node);
  }
  const credits = collectPhotoCredits(entriesIn(blocks));
  if (credits) group.append(h('p', { class: 'photo-credits' }, credits));
  return group;
}

const VENUE_PHOTO_CREDITS = {
  'halal-by-the-forest': 'PolyU Block Z by N509FZ (CC BY-SA 4.0, Wikimedia Commons)',
  'the-forest-va-student-canteen': 'PolyU Student Canteen by N509FZ (CC BY-SA 4.0, Wikimedia Commons)',
  'campus-vending-machine': 'Vending machine by MUSA',
  'pacific-coffee': 'Pacific Coffee by Peachyeung316 (CC BY-SA 4.0, Wikimedia Commons)',
  '7-eleven': 'PolyU 7-Eleven by N509FZ (CC BY-SA 4.0, Wikimedia Commons)',
};

function collectPhotoCredits(entries) {
  const used = entries.map((e) => VENUE_PHOTO_CREDITS[e.id]).filter(Boolean);
  return used.length ? `Photos: ${used.join(' · ')}` : null;
}

// One row for a shop's branches: its name, logo and status, then each branch and its map.
function renderChain(chain, shared, { foodCard = false, shopCard = false } = {}) {
  const first = rowParts(chain.branches[0].entry, shared);
  const name = h('h3', { class: 'row-name' }, chain.name);
  const head = h(
    'summary',
    { class: 'row-head' },
    foodCard ? renderFoodNotch() : null,
    shopCard
      ? h(
          'span',
          { class: 'shop-top' },
          first.logo ? renderLogo(first.logo, 'shop-logo') : h('span', { class: 'shop-logo shop-logo-blank' }, menuIcon('shop')),
          h('span', { class: 'shop-meta' }, name, h('span', { class: 'row-summary' }, `${chain.branches.length} branches`)),
        )
      : h('span', { class: 'row-title' }, first.logo ? h('span', { class: 'row-named' }, renderLogo(first.logo, 'row-logo'), name) : name, !foodCard && first.status ? renderStatus(first.status) : null),
    !shopCard ? h('span', { class: 'row-summary' }, `${chain.branches.length} branches`) : null,
    foodCard && first.status ? h('span', { class: 'row-status-line' }, renderStatus(first.status)) : null,
  );
  const body = h('div', { class: 'row-body' });
  for (const { entry, label } of chain.branches) {
    const parts = rowParts(entry, shared);
    body.append(
      h(
        'div',
        { class: 'branch', id: `entry-${entry.id}`, 'data-entry-id': entry.id },
        // Reads as the full name, "ParknShop (near campus)"; shows as "near campus".
        h('h4', { class: 'branch-name' }, h('span', { class: 'visually-hidden' }, `${chain.name} (`), h('span', { class: 'branch-label' }, label), h('span', { class: 'visually-hidden' }, ')')),
        renderLink(parts.link, { pill: shopCard, lightPill: shopCard, compact: shopCard }),
      ),
    );
  }
  const variant = shopCard ? ' row-shop' : foodCard ? ' row-food' : '';
  return h('details', { class: `row row-chain${variant}` }, head, body);
}

// The card that opens a group's page: just its name, so the screen reads at a glance.
// Every halal status and warning shows on the page itself, on the rows.
const GROUP_THEMES = [
  [/deliver/i, { accent: '#9333EA', auraA: 'rgb(147 51 234 / 0.34)', auraB: 'rgb(196 181 253 / 0.42)' }],
  [/campus|university/i, { accent: '#4F46E5', auraA: 'rgb(79 70 229 / 0.34)', auraB: 'rgb(56 189 248 / 0.38)' }],
  [/hall|residence|dorm/i, { accent: '#EA580C', auraA: 'rgb(251 146 60 / 0.38)', auraB: 'rgb(253 186 116 / 0.42)' }],
  [/kitchen|home|cook/i, { accent: '#059669', auraA: 'rgb(16 185 129 / 0.34)', auraB: 'rgb(110 231 183 / 0.42)' }],
  [/grocer|shop|market|store/i, { accent: '#E11D48', auraA: 'rgb(244 63 94 / 0.34)', auraB: 'rgb(253 164 175 / 0.42)' }],
];

function groupTheme(title) {
  const match = GROUP_THEMES.find(([pattern]) => pattern.test(title));
  return match ? match[1] : { accent: '#12695A', auraA: 'rgb(18 105 90 / 0.32)', auraB: 'rgb(110 231 183 / 0.36)' };
}

function renderGroupCarousel(sectionTitle, items, directLinks) {
  const root = h('div', { class: 'food-showcase' });
  if (!items.length) {
    if (directLinks.length) root.append(h('div', { class: 'food-direct-list' }, ...directLinks));
    return root;
  }

  const stage = h('section', { class: 'food-dial', 'aria-label': sectionTitle });

  // Ambient full-bleed color-fade auras behind the foreground icons (one per category, crossfaded live on scroll).
  const auraLayer = h('div', { class: 'food-dial-auras', 'aria-hidden': 'true' });
  const auraNodes = items.map((item, idx) => {
    const t = groupTheme(item.subsection.title);
    const aura = h('div', {
      class: 'food-dial-aura',
      style: `--aura-a: ${t.auraA}; --aura-b: ${t.auraB}; opacity: ${idx === 0 ? 1 : 0}`,
    });
    auraLayer.append(aura);
    return aura;
  });

  // Horizontal one-by-one snap track
  const track = h('div', { class: 'food-dial-track', tabindex: '0', role: 'region', 'aria-label': `${sectionTitle} carousel` });
  const slideNodes = items.map((item, idx) => {
    const t = groupTheme(item.subsection.title);
    const art = groupArt(item.subsection.title);
    if (art.tagName === 'IMG') {
      art.className = 'food-dial-icon';
      art.width = 160;
      art.height = 160;
    }
    const link = h(
      'a',
      {
        class: 'food-dial-hero-link',
        href: routeFor(item.id),
        'aria-label': item.subsection.title,
        style: `--dial-accent: ${t.accent}`,
      },
      h('span', { class: 'food-dial-icon-wrap' }, art),
    );
    const slide = h('div', { class: 'food-dial-slide', 'data-index': String(idx) }, link);
    track.append(slide);
    return { slide, wrap: link.firstChild, link };
  });

  // Subtle flanking arrows for one-tap stepping on mobile & desktop
  const prevBtn = h(
    'button',
    { type: 'button', class: 'food-dial-nav food-dial-prev', 'aria-label': 'Previous category' },
    svgIcon('food-dial-nav-icon', ['M15 6l-6 6 6 6']),
  );
  const nextBtn = h(
    'button',
    { type: 'button', class: 'food-dial-nav food-dial-next', 'aria-label': 'Next category' },
    svgIcon('food-dial-nav-icon', ['M9 6l6 6-6 6']),
  );

  // Caption + primary CTA directly beneath the hero stage
  const firstItem = items[0];
  const titleEl = h('h2', { class: 'food-dial-title' }, firstItem.subsection.title);
  const ctaEl = h(
    'a',
    { class: 'food-dial-cta', href: routeFor(firstItem.id) },
    h('span', {}, 'Explore'),
    exploreArrow(),
  );
  const caption = h('div', { class: 'food-dial-caption' }, titleEl, ctaEl);

  // Pagination dots
  const dotsWrap = h('div', { class: 'food-dial-dots', role: 'tablist', 'aria-label': 'Categories' });
  const dotNodes = items.map((item, idx) => {
    const t = groupTheme(item.subsection.title);
    const dot = h('button', {
      type: 'button',
      class: `food-dial-dot${idx === 0 ? ' active' : ''}`,
      role: 'tab',
      'aria-selected': String(idx === 0),
      'aria-label': item.subsection.title,
      style: `--dot-accent: ${t.accent}`,
    });
    dot.addEventListener('click', () => scrollToIndex(idx));
    dotsWrap.append(dot);
    return dot;
  });

  let currentIdx = 0;
  let rafId = 0;

  function scrollToIndex(idx) {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    const w = track.clientWidth || 1;
    track.scrollTo({ left: clamped * w, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }

  function updateVisuals() {
    rafId = 0;
    const w = track.clientWidth || 1;
    const pos = Math.max(0, Math.min(items.length - 1, track.scrollLeft / w));
    const nearest = Math.round(pos);
    const frac = Math.abs(pos - nearest);

    for (let i = 0; i < items.length; i += 1) {
      const d = i - pos; // 0 = centered, -1 = left, +1 = right
      const absD = Math.abs(d);
      const scale = Math.max(0.58, 1 - absD * 0.34);
      const shiftX = -d * 26;
      const shiftY = absD * 18;
      const rot = d * -11;
      const alpha = Math.max(0.14, 1 - absD * 0.68);
      slideNodes[i].wrap.style.transform = `translate3d(${shiftX.toFixed(1)}%, ${shiftY.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
      slideNodes[i].wrap.style.opacity = alpha.toFixed(3);

      const auraAlpha = Math.max(0, 1 - absD);
      auraNodes[i].style.opacity = auraAlpha.toFixed(3);
      auraNodes[i].style.transform = `translate3d(${(-d * 18).toFixed(1)}%, 0, 0) scale(${(0.92 + auraAlpha * 0.1).toFixed(3)})`;
    }

    // Smoothly fade & glide title during mid-swipe transitions
    const textFade = Math.max(0.18, 1 - frac * 1.85);
    const textShift = frac * 8;
    titleEl.style.opacity = textFade.toFixed(3);
    titleEl.style.transform = `translateY(${textShift.toFixed(1)}px)`;

    if (nearest !== currentIdx) {
      currentIdx = nearest;
      const active = items[currentIdx];
      titleEl.textContent = active.subsection.title;
      ctaEl.href = routeFor(active.id);
      dotNodes.forEach((dot, i) => {
        const isActive = i === currentIdx;
        dot.classList.toggle('active', isActive);
        dot.setAttribute('aria-selected', String(isActive));
      });
    }

    prevBtn.disabled = nearest === 0;
    nextBtn.disabled = nearest === items.length - 1;
  }

  track.addEventListener('scroll', () => {
    if (!rafId) rafId = requestAnimationFrame(updateVisuals);
  }, { passive: true });

  prevBtn.addEventListener('click', () => scrollToIndex(currentIdx - 1));
  nextBtn.addEventListener('click', () => scrollToIndex(currentIdx + 1));

  // Mouse click-and-drag support on desktop without swallowing clean link clicks
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startScroll = 0;
  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startScroll = track.scrollLeft;
    track.classList.add('is-dragging');
  });
  track.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) {
      moved = true;
      track.setPointerCapture?.(e.pointerId);
    }
    if (moved) track.scrollLeft = startScroll - dx;
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    if (moved) scrollToIndex(Math.round(track.scrollLeft / (track.clientWidth || 1)));
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('click', (e) => {
    if (moved) {
      e.preventDefault();
      moved = false;
    }
  }, true);

  // Keyboard arrow stepping when track is focused
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); scrollToIndex(currentIdx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); scrollToIndex(currentIdx - 1); }
  });

  // Initial layout pass once attached
  requestAnimationFrame(updateVisuals);

  const stageViewport = h('div', { class: 'food-dial-stage' }, auraLayer, track, prevBtn, nextBtn);
  stage.append(stageViewport, caption, dotsWrap);
  root.append(stage);

  // Direct external links (e.g. Hong Kong Halal Food List / IUHK) live cleanly OUTSIDE the dial below.
  if (directLinks.length) {
    root.append(h('div', { class: 'food-direct-list' }, ...directLinks));
  }
  return root;
}

function renderGroupLink(screenId, subsection) {
  return h('a', { class: 'group-link', href: routeFor(screenId) }, groupArt(subsection.title), h('h2', { class: 'group-title' }, subsection.title));
}

// A group that is only a link opens it straight from its card.
function renderDirectLink(entry) {
  const { link, logo } = rowParts(entry);
  const title = h('h3', { class: 'group-title' }, entry.name);
  return h(
    'a',
    { class: 'group-link group-link-out', href: link.href, rel: 'noopener', target: '_blank', 'data-entry-id': entry.id },
    logo ? h('span', { class: 'info-head' }, renderLogo(logo, 'info-logo'), title) : title,
    h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
  );
}

function renderProse(block) {
  if (block.kind === 'paragraph') return h('p', { class: 'intro' }, ...renderRuns(block.runs));
  if (block.kind === 'blockquote') return h('p', { class: 'alert' }, ...renderRuns(block.runs));
  throw new Error(`Cannot render a "${block.kind}" block (content.md line ${block.line})`);
}

function renderRuns(runs) {
  return runs.map((run) => {
    if (run.strong) return h('strong', {}, run.text);
    if (run.code) return h('code', {}, run.text);
    return run.text;
  });
}

// A row in a screen (routable, with shared facts hidden) or in search results
// (self-contained, labelled with its heading).
function renderEntry(entry, { shared = [], routable = false, context = null, logoSlot = false, foodCard = false, prayerCard = false, shopCard = false } = {}) {
  const id = routable ? `entry-${entry.id}` : null;
  if (isInfoCard(entry)) return renderInfoCard(entry, id, context, { prayerCard });

  const parts = rowParts(entry, shared);

  // Option 2 Crisp White Card for Supermarkets, Home Kitchens & Grocery Delivery:
  // single horizontal row — [ Logo ] [ Name / Subtitle ] ... [ Compact Brand Pill ↗ ]
  if (shopCard) {
    const logoNode = parts.logo
      ? renderLogo(parts.logo, 'shop-logo')
      : h('span', { class: 'shop-logo shop-logo-blank' }, parts.link?.whatsapp ? groupIcon('kitchen') : menuIcon('shop'));
    const top = h(
      'div',
      { class: 'shop-top' },
      logoNode,
      h(
        'div',
        { class: 'shop-meta' },
        h('h3', { class: 'row-name' }, entry.name),
        parts.summary ? h('span', { class: 'row-summary' }, parts.summary) : null,
      ),
      parts.link ? renderLink(parts.link, { pill: true, lightPill: true, compact: true }) : null,
    );
    const chips = parts.chips.length ? h('span', { class: 'row-chips' }, ...parts.chips.map(renderChip)) : null;
    const statusLine = parts.status ? h('span', { class: 'row-status-line' }, renderStatus(parts.status)) : null;
    const warnings = parts.warnings.map((text) => h('span', { class: 'row-warning' }, text));
    return h(
      'div',
      { class: 'row row-flat row-shop', id, 'data-entry-id': entry.id },
      h('div', { class: 'row-head' }, top, statusLine, chips, ...warnings),
    );
  }

  const jummahOnTitle = prayerCard && parts.prayers && parts.prayers.jummah !== null;
  const prayerPillLink = prayerCard && parts.link && (parts.link.onRow || parts.link.map) ? parts.link : null;
  const hasExtraBody = Boolean(parts.warnings.length || parts.photo || parts.facts.length || parts.copyAddress);
  const inlinePrayerMap = Boolean(prayerPillLink && prayerPillLink.map && !hasExtraBody && parts.prayers);
  const head = [
    foodCard && parts.expandable ? renderFoodNotch() : null,
    prayerCard ? renderMihrabArch() : null,
    context ? h('span', { class: 'row-context' }, context) : null,
    h(
      'span',
      { class: 'row-title' },
      // The logo sits beside the name it belongs to, so it needs no alt text of its own.
      parts.logo || logoSlot
        ? h('span', { class: 'row-named' }, parts.logo ? renderLogo(parts.logo, 'row-logo') : h('span', { class: 'row-logo row-logo-blank' }, menuIcon('shop')), h('h3', { class: 'row-name' }, entry.name))
        : h('h3', { class: 'row-name' }, entry.name),
      !foodCard && parts.status ? renderStatus(parts.status) : null,
      jummahOnTitle ? renderJummahBadge(parts.prayers.jummah) : null,
    ),
    inlinePrayerMap
      ? h('div', { class: 'prayer-bottom-row' }, parts.summary ? h('span', { class: 'row-summary' }, parts.summary) : null, renderLink(prayerPillLink, { pill: true }))
      : parts.summary
        ? h('span', { class: 'row-summary' }, parts.summary)
        : null,
    foodCard && parts.status ? h('span', { class: 'row-status-line' }, renderStatus(parts.status)) : null,
    parts.chips.length ? h('span', { class: 'row-chips' }, ...parts.chips.map(renderChip)) : null,
    !inlinePrayerMap && parts.prayers ? renderPrayers(parts.prayers, { omitJummah: jummahOnTitle }) : null,
    parts.washrooms ? renderWashrooms(parts.washrooms) : null,
    // A row that opens keeps its warning in the drop-down; a row that doesn't shows it here.
    ...(parts.expandable ? [] : parts.warnings.map((text) => h('span', { class: 'row-warning' }, text))),
  ];

  const row = renderRow(entry, id, parts, head, { foodCard, prayerCard, hideBodyLink: Boolean(prayerPillLink) });
  if (inlinePrayerMap || (!prayerPillLink && !parts.link?.onRow)) return row;
  if (prayerPillLink) {
    return h(
      'div',
      { class: 'row-card row-card-prayer' },
      h('div', { class: 'prayer-card-surface' }, prayerCard ? renderMihrabArch() : null, row, h('div', { class: 'row-link' }, renderLink(prayerPillLink, { pill: true }))),
    );
  }
  // A labelled link stays on the card, below the part that opens.
  return h('div', { class: 'row-card' }, row, h('div', { class: 'row-link' }, renderLink(parts.link)));
}

function renderMihrabArch() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'prayer-arch');
  svg.setAttribute('viewBox', '0 0 100 120');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '3.5');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, opacity] of [
    ['M12 118V54C12 30 34 14 50 6C66 14 88 30 88 54V118', '1'],
    ['M26 118V60C26 42 40 30 50 24C60 30 74 42 74 60V118', '0.55'],
  ]) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('opacity', opacity);
    svg.append(p);
  }
  return svg;
}

function renderFoodNotch() {
  const chevron = svgIcon('notch-chevron', ['M6 9l6 6 6-6']);
  chevron.setAttribute('stroke-width', '2.4');
  return h('span', { class: 'row-notch', 'aria-hidden': 'true' }, h('span', { class: 'notch-dot' }), 'Details', chevron);
}

function renderRow(entry, id, parts, head, { foodCard = false, prayerCard = false, hideBodyLink = false } = {}) {
  const variant = foodCard ? ' row-food' : prayerCard ? ' row-prayer' : '';
  const hasBody = parts.warnings.length || parts.photo || parts.facts.length || (parts.link && !parts.link.onRow && !hideBodyLink) || parts.copyAddress;
  if (!parts.expandable || !hasBody) {
    return h('div', { class: `row row-flat${variant}`, id, 'data-entry-id': entry.id }, h('div', { class: 'row-head' }, ...head));
  }

  const body = h('div', { class: 'row-body' }, ...parts.warnings.map((text) => h('p', { class: 'row-warning' }, text)));
  // Photos live in the drop-down, full width: a menu board can't be read as a thumbnail.
  if (parts.photo) body.append(h('img', { class: 'row-photo-large', src: parts.photo.src, alt: parts.photo.alt, loading: 'lazy', decoding: 'async' }));
  if (parts.facts.length) {
    body.append(h('dl', { class: 'facts' }, ...parts.facts.map((f) => h('div', { class: 'fact' }, h('dt', {}, f.label), h('dd', {}, f.value)))));
  }
  if (parts.link && !parts.link.onRow && !hideBodyLink) body.append(renderLink(parts.link, { pill: foodCard || prayerCard, lightPill: true }));
  if (parts.copyAddress) body.append(renderCopyButton(parts.copyAddress));
  return h('details', { class: `row${variant}`, id, 'data-entry-id': entry.id }, h('summary', { class: 'row-head' }, ...head), body);
}

function renderInfoCard(entry, id, context, { prayerCard = false } = {}) {
  const { link, logo, photo } = rowParts(entry);
  const note = entry.fields.find((f) => f.key === 'note')?.value;
  const title = h('h3', { class: 'info-title' }, entry.name);
  if (prayerCard && link) {
    return h(
      'div',
      { class: 'info-card info-card-prayer', id, 'data-entry-id': entry.id },
      h(
        'div',
        { class: 'info-prayer-surface' },
        renderMihrabArch(),
        h(
          'div',
          { class: 'info-prayer-row' },
          h('span', { class: 'info-head' }, logo ? renderLogo(logo, 'info-logo') : null, title),
          renderLink(link, { pill: true }),
        ),
        note ? h('p', { class: 'info-note' }, note) : null,
      ),
    );
  }
  return h(
    'div',
    { class: 'info-card', id, 'data-entry-id': entry.id },
    context ? h('span', { class: 'row-context' }, context) : null,
    logo ? h('span', { class: 'info-head' }, renderLogo(logo, 'info-logo'), title) : title,
    note ? h('p', { class: 'info-note' }, note) : null,
    photo ? h('img', { class: 'info-photo', src: photo.src, alt: photo.alt, loading: 'lazy', decoding: 'async' }) : null,
    link ? renderLink(link, { pill: true, lightPill: true }) : null,
  );
}

// Facts every row in this group shares, shown once above them as chips. A status
// they all share keeps its badge, so the halal word is still on screen.
function renderShared(shared) {
  const node = h('p', { class: 'shared' }, h('span', { class: 'visually-hidden' }, 'All of these: '));
  for (const { key, value } of shared) {
    if (key === 'status') node.append(renderStatus({ key: value, ...STATUS_LABELS[value] }));
    else for (const text of splitTags(value)) node.append(renderChip({ text }));
  }
  return node;
}

// Every status in a group takes the width of the group's longest label, so the dots and
// words start in one column down the list. Measured per group, so one long label in
// another group doesn't squeeze these names. Only a visible screen can be measured.
function alignStatuses(root) {
  if (!root || root.hidden) return;
  for (const group of root.querySelectorAll('.group')) {
    const labels = [...group.querySelectorAll('.row-title > .status')];
    group.style.removeProperty('--status-width');
    const widest = Math.max(0, ...labels.map((label) => Math.ceil(label.getBoundingClientRect().width)));
    if (widest) group.style.setProperty('--status-width', `${widest}px`);
  }
}

function renderLogo({ src }, className) {
  return h('img', { class: className, src, alt: '', width: '44', height: '44', decoding: 'async' });
}

// A distinct icon and word inside a pill badge: the word carries the meaning,
// so colour is never alone.
function renderStatus(status) {
  return h('span', { class: `status status-${status.key}` }, statusIcon(status.key), h('span', { class: 'visually-hidden' }, 'Halal status: '), status.label);
}

function statusIcon(key) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'status-icon');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  if (key === 'certified') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '9');
    circle.setAttribute('fill', '#FFFFFF');
    const check = document.createElementNS(SVG_NS, 'path');
    check.setAttribute('d', 'M6.2 10.3l2.5 2.5 5.2-5.4');
    check.setAttribute('fill', 'none');
    check.setAttribute('stroke', '#147D4B');
    check.setAttribute('stroke-width', '2.3');
    check.setAttribute('stroke-linecap', 'round');
    check.setAttribute('stroke-linejoin', 'round');
    svg.append(circle, check);
    return svg;
  }
  if (key === 'certified-section') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '8.25');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-width', '2');
    const half = document.createElementNS(SVG_NS, 'path');
    half.setAttribute('d', 'M10 1.75a8.25 8.25 0 0 1 0 16.5Z');
    half.setAttribute('fill', 'currentColor');
    svg.append(circle, half);
    return svg;
  }
  if (key === 'check-packaging') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '9');
    circle.setAttribute('fill', '#FFFFFF');
    const mark = document.createElementNS(SVG_NS, 'path');
    mark.setAttribute('d', 'M10 5.75v5.25M10 14.25h.01');
    mark.setAttribute('fill', 'none');
    mark.setAttribute('stroke', '#C6362E');
    mark.setAttribute('stroke-width', '2.4');
    mark.setAttribute('stroke-linecap', 'round');
    svg.append(circle, mark);
    return svg;
  }
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '10');
  circle.setAttribute('cy', '10');
  circle.setAttribute('r', '7.25');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', 'currentColor');
  circle.setAttribute('stroke-width', '2.2');
  if (key === 'none') circle.setAttribute('stroke-dasharray', '3 2.5');
  svg.append(circle);
  return svg;
}

function renderChip(chip) {
  return h('span', { class: 'chip' }, chip.text);
}

// Each floor with a symbol and a word for every washroom on it: the word carries the
// meaning, the symbol makes the list quick to scan.
function renderWashrooms(floors) {
  return h(
    'span',
    { class: 'washrooms', role: 'list', 'aria-label': 'Washrooms by floor' },
    ...floors.map(({ floor, types }) =>
      h(
        'span',
        { class: 'washroom-floor', role: 'listitem' },
        h('span', { class: 'floor-label' }, h('span', { class: 'visually-hidden' }, 'Floor '), floor),
        h('span', { class: 'washroom-types' }, ...types.map((type) => h('span', { class: `washroom washroom-${type}` }, washroomIcon(type), h('span', { class: 'washroom-word' }, WASHROOM_TYPES[type])))),
      ),
    ),
  );
}

function renderJummahBadge(jummah) {
  if (jummah === true) return h('span', { class: 'jummah jummah-yes' }, 'Jummah held here');
  if (jummah === false) return h('span', { class: 'jummah jummah-no' }, 'No Jummah');
  return null;
}

// The prayers held, as plain names with a dot, and Jummah on its own highlighted line.
function renderPrayers({ held, jummah }, { omitJummah = false } = {}) {
  return h(
    'span',
    { class: 'prayers' },
    held.length ? h('span', { class: 'prayer-list', role: 'list', 'aria-label': 'Prayers held' }, ...held.map((name) => h('span', { class: 'prayer', role: 'listitem' }, name))) : null,
    omitJummah ? null : renderJummahBadge(jummah),
  );
}

function renderLink({ href, text, host, map, whatsapp }, { pill = false, lightPill = false, compact = false } = {}) {
  const place = map ? view.maps.places?.[href] : null;
  if (pill) {
    const isPlay = /^play\.google\.com$/i.test(host);
    const label = map
      ? compact ? 'Maps' : 'Open Google Maps'
      : whatsapp
        ? compact ? 'WhatsApp' : 'Join WhatsApp'
        : isPlay
          ? 'Open Google Play'
          : text;
    const icon = map
      ? googleMapsIcon()
      : whatsapp
        ? h('img', { class: 'pill-brand-icon', src: 'icons/whatsapp.svg', alt: '', width: '16', height: '16' })
        : isPlay
          ? googlePlayIcon()
          : h('span', { class: 'live-dot', 'aria-hidden': 'true' });
    return h(
      'a',
      { class: lightPill ? 'entry-link entry-link-pill entry-link-pill-light' : 'entry-link entry-link-pill', href, rel: 'noopener', target: '_blank' },
      icon,
      h('span', { class: 'link-text' }, label),
      h('span', { class: 'visually-hidden' }, ` (${host}, opens in a new tab)`),
    );
  }
  return h(
    'a',
    { class: place ? 'entry-link has-preview' : 'entry-link', href, rel: 'noopener', target: '_blank' },
    place ? renderMapPreview(place, view.maps.credit) : null,
    map ? mapPin() : null,
    // The WhatsApp glyph, unmodified and served from this site (src/icons/whatsapp.svg).
    whatsapp ? h('img', { class: 'link-icon', src: 'icons/whatsapp.svg', alt: '', width: '24', height: '24' }) : null,
    h('span', { class: 'link-lines' }, h('span', { class: 'link-text' }, text), h('span', { class: 'link-host' }, host)),
    h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
  );
}

function googleMapsIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pill-brand-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = [
    ['M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z', '#EA4335'],
    ['M12 2a7 7 0 0 1 7 7c0 1.9-.9 4.2-2.2 6.4L12 9V2z', '#4285F4'],
    ['M5 9a7 7 0 0 0 2.2 6.4L12 9H5z', '#FBBC04'],
    ['M7.2 15.4C9 18.4 12 22 12 22s3-3.6 4.8-6.6L12 9l-4.8 6.4z', '#34A853'],
  ];
  for (const [d, fill] of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    svg.append(p);
  }
  const hole = document.createElementNS(SVG_NS, 'circle');
  hole.setAttribute('cx', '12');
  hole.setAttribute('cy', '9');
  hole.setAttribute('r', '2.7');
  hole.setAttribute('fill', '#FFFFFF');
  svg.append(hole);
  return svg;
}

function googlePlayIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pill-brand-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const parts = [
    ['M4.5 2.7c-.3.3-.5.8-.5 1.4v15.8c0 .6.2 1.1.5 1.4l.1.1 8.8-8.8v-.2L4.6 2.6l-.1.1z', '#4285F4'],
    ['M16.3 15.4l-2.9-2.9v-.2l2.9-2.9.1.1 3.5 2c1 .6 1 1.5 0 2.1l-3.5 2-.1-.2z', '#FBBC04'],
    ['M16.4 15.3L13.4 12.3 4.5 21.2c.3.4.9.4 1.6 0l10.3-5.9z', '#EA4335'],
    ['M16.4 8.7L6.1 2.8c-.7-.4-1.3-.4-1.6 0l8.9 8.9 3-3z', '#34A853'],
  ];
  for (const [d, fill] of parts) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    svg.append(p);
  }
  return svg;
}

// A small map around the place, from tiles this site serves itself, with a pin on the spot.
function renderMapPreview(place, credit) {
  const tiles = h('span', { class: 'map-tiles' });
  for (const t of previewTiles(place.lat, place.lng)) {
    tiles.append(h('img', { class: 'map-tile', src: `maps/tiles/${t.z}-${t.x}-${t.y}.png`, alt: '', width: '256', height: '256', loading: 'lazy', decoding: 'async', style: `left: ${t.left}px; top: ${t.top}px` }));
  }
  const pin = mapPin();
  pin.setAttribute('class', 'map-pin');
  return h('span', { class: 'map-preview', 'aria-hidden': 'true' }, tiles, pin, credit ? h('span', { class: 'map-credit' }, credit) : null);
}

// Icons are drawn here rather than loaded from an icon service: no third-party
// requests, and no URL that isn't in content.md (CLAUDE.md rules 1 and 4).
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(className, paths) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// Washroom symbols in the style of public signage, drawn here: no icon service.
const WASHROOM_ICONS = {
  male: { fill: ['M12 1.75a2.25 2.25 0 1 1 0 4.5a2.25 2.25 0 1 1 0-4.5Z', 'M9.75 7.5h4.5A1.75 1.75 0 0 1 16 9.25V15h-1.75v7h-1.5v-6h-1.5v6h-1.5v-7H8V9.25A1.75 1.75 0 0 1 9.75 7.5Z'] },
  female: { fill: ['M12 1.75a2.25 2.25 0 1 1 0 4.5a2.25 2.25 0 1 1 0-4.5Z', 'M10.1 7.5h3.8l3.35 9h-2.5V22h-1.5v-5.5h-2.5V22h-1.5v-5.5h-2.5Z'] },
  accessible: { fill: ['M10.5 1.5a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z'], stroke: ['M10.5 7.5v6h5l2.75 5.5 2-1', 'M10.5 10.5h4.5', 'M7.25 11.25a5.25 5.25 0 1 0 7.9 5.6'] },
};

function washroomIcon(type) {
  const svg = svgIcon('washroom-icon', WASHROOM_ICONS[type].stroke ?? []);
  svg.setAttribute('stroke-width', '2');
  for (const d of WASHROOM_ICONS[type].fill) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('stroke', 'none');
    svg.append(path);
  }
  return svg;
}

function mapPin() {
  const svg = svgIcon('link-icon', ['M12 2.75a6.75 6.75 0 0 0-6.75 6.75c0 4.75 6.75 11.75 6.75 11.75s6.75-7 6.75-11.75A6.75 6.75 0 0 0 12 2.75Z']);
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '12');
  dot.setAttribute('cy', '9.5');
  dot.setAttribute('r', '2.25');
  dot.setAttribute('fill', 'currentColor');
  dot.setAttribute('stroke', 'none');
  svg.append(dot);
  return svg;
}

// Matched on the heading's own words, so renaming a section keeps its icon. Each
// follows the pictogram people already read on signs: a prayer mat with its arch, a
// toilet with a water drop, a domed mosque, a plate with fork and knife, a
// shopping basket.
const MENU_ICONS = [
  [/prayer|salah|jummah/i, ['M7 3.5h10a1 1 0 0 1 1 1V19H6V4.5a1 1 0 0 1 1-1Z', 'M9.25 16.5V11c0-1.8 1.2-3 2.75-4c1.55 1 2.75 2.2 2.75 4v5.5', 'M7.5 19v2', 'M10.5 19v2', 'M13.5 19v2', 'M16.5 19v2']],
  [/washroom|wudu|toilet|bidet/i, ['M4.5 4h4.5v7.5H4.5Z', 'M3.5 11.5h13.5', 'M4.5 11.5c0 3.1 2 5.1 5 5.6L9 20.5h6l-.6-3.6c2.2-.9 3.6-2.8 3.6-5.4', 'M17 3s2.25 2.45 2.25 4a2.25 2.25 0 0 1-4.5 0C14.75 5.45 17 3 17 3Z']],
  [/mosque|masjid|musolla/i, ['M5.5 20v-5.5a6.5 6.5 0 0 1 13 0V20', 'M3 20h18', 'M12 8V4', 'M10 20v-3a2 2 0 0 1 4 0v3']],
  [/food|eat|canteen|restaurant|meal/i, ['M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10Z', 'M3 3.5v4a1.5 1.5 0 0 0 3 0v-4', 'M4.5 3.5v17', 'M20.5 20.5v-17c-1.6.9-2.5 3.2-2.5 6.5h2.5']],
  [/grocer|shop|market|store/i, ['M3 9.5h18l-2 10.5H5Z', 'M7.5 9.5 11 3.5', 'M16.5 9.5 13 3.5', 'M9.5 13v3.5', 'M14.5 13v3.5']],
];
const FALLBACK_ICON = ['M5 6.5h14', 'M5 12h14', 'M5 17.5h9'];

// Icons for the group cards on the Halal Food screen, matched on the group's words.
const GROUP_ICONS = [
  [/deliver/i, ['M2.5 6.5h11v10h-11Z', 'M13.5 9.5h4l3 3.5v3.5h-7', 'M5.25 18a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0-3.5 0', 'M15 18a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0-3.5 0']],
  [/campus|university/i, ['M3 9 12 4l9 5Z', 'M6 11.5v6', 'M10 11.5v6', 'M14 11.5v6', 'M18 11.5v6', 'M4.5 17.5h15', 'M3 20.5h18']],
  [/hall|residence|dorm/i, ['M3 5.5v14', 'M21 12.5v7', 'M3 12.5h18', 'M3 16h18', 'M5.75 12.5V10.5a1.25 1.25 0 0 1 1.25-1.25h3.5a1.25 1.25 0 0 1 1.25 1.25v2']],
  [/kitchen|home|cook/i, ['M4.5 10.5h15', 'M6 10.5v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7', 'M3 12.5h3', 'M18 12.5h3', 'M10.75 10.5V8.75h2.5v1.75', 'M9 6.5c0-1 1-1.25 1-2.25', 'M14 6.5c0-1 1-1.25 1-2.25']],
];

const GROUP_ART = [
  [/deliver/i, 'icons/group-delivery.webp'],
  [/campus|university/i, 'icons/group-campus.webp'],
  [/hall|residence|dorm/i, 'icons/group-halls.webp'],
  [/kitchen|home|cook/i, 'icons/group-kitchens.webp'],
  [/grocer|shop|market|store/i, 'icons/group-supermarkets.webp'],
];

function groupArt(title) {
  const match = GROUP_ART.find(([pattern]) => pattern.test(title));
  if (match) return h('img', { class: 'group-art', src: match[1], alt: '', width: '56', height: '56', decoding: 'async' });
  return h('span', { class: 'menu-tile' }, groupIcon(title));
}

function groupIcon(title) {
  const match = GROUP_ICONS.find(([pattern]) => pattern.test(title)) ?? MENU_ICONS.find(([pattern]) => pattern.test(title));
  return svgIcon('menu-icon', match ? match[1] : FALLBACK_ICON);
}

const MENU_CARDS = [
  [/prayer|salah|jummah/i, { art: 'menu-art/prayer.webp', variant: 'light', artClass: 'menu-art-prayer' }],
  [/washroom|wudu|toilet|bidet/i, { art: 'menu-art/washrooms.webp', variant: 'blue', artClass: 'menu-art-washrooms' }],
  [/food|eat|grocer|canteen|restaurant|meal/i, { art: 'menu-art/food.webp', variant: 'light', artClass: 'menu-art-food' }],
];

function menuCardStyle(title) {
  const match = MENU_CARDS.find(([pattern]) => pattern.test(title));
  return match ? match[1] : { art: null, variant: 'light', artClass: '' };
}

function exploreArrow() {
  const svg = svgIcon('menu-cta-arrow', ['M7 17L17 7', 'M9 7h8v8']);
  svg.setAttribute('stroke-width', '2.25');
  return svg;
}

function searchWandIcon() {
  const svg = svgIcon('search-wand-icon', [
    'M4 20L15.5 8.5a1.8 1.8 0 0 1 2.55 2.55L6.55 22.55a1.8 1.8 0 0 1-2.55-2.55Z',
    'M13.5 10.5l2.5 2.5',
    'M7 4v3M5.5 5.5h3',
    'M19 14v3M17.5 15.5h3',
  ]);
  svg.setAttribute('stroke-width', '1.75');
  return svg;
}

function searchSubmitIcon() {
  const svg = svgIcon('search-submit-icon', ['M12 19V5', 'M6 11l6-6 6 6']);
  svg.setAttribute('stroke-width', '2.25');
  return svg;
}

function menuIcon(title) {
  const match = MENU_ICONS.find(([pattern]) => pattern.test(title));
  return svgIcon('menu-icon', match ? match[1] : FALLBACK_ICON);
}

function renderCopyButton(address) {
  const button = h('button', { class: 'copy-button', type: 'button' }, 'Copy address');
  let timer = 0;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      button.textContent = 'Address copied';
    } catch {
      button.textContent = 'Copy failed. Press and hold the address to copy it.';
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      button.textContent = 'Copy address';
    }, COPY_MESSAGE_MS);
  });
  return button;
}

function renderLegend(entries) {
  const used = new Map();
  for (const entry of entries) {
    const status = statusOf(entry);
    if (status) used.set(status.key, status);
  }
  if (!used.size) return null;

  const list = h('dl', { class: 'legend-list' });
  for (const key of [...Object.keys(STATUS_LABELS), 'none']) {
    const status = used.get(key);
    if (status) list.append(h('div', { class: 'legend-item' }, h('dt', {}, renderStatus(status)), h('dd', {}, status.meaning)));
  }
  return h(
    'details',
    { class: 'legend' },
    h('summary', {}, h('span', { class: 'legend-badge', 'aria-hidden': 'true' }, 'i'), 'What the halal labels mean'),
    list,
  );
}

// ——— Routing: screens, opened rows and the Back button ———

// Opening a row gives it its own address, so the phone's Back button closes it.
// A row of branches answers to every branch's address, and opens under the first.
function wireRow(row, screenId, entryIds) {
  const ids = [entryIds].flat();
  const entryId = ids[0];
  row.addEventListener('toggle', () => {
    const inAddress = view.current.screen === screenId && ids.includes(view.current.entry);
    if (row.open && !inAddress) {
      const address = routeFor(screenId, entryId);
      if (view.current.entry) {
        history.replaceState(null, '', address);
      } else {
        history.pushState(null, '', address);
        view.entryPushed = true;
      }
      view.current.entry = entryId;
    } else if (!row.open && inAddress) {
      view.current.entry = null;
      if (view.entryPushed) {
        view.entryPushed = false;
        history.back();
      } else {
        history.replaceState(null, '', routeFor(screenId));
      }
    }
  });
}

function route() {
  const parsed = parseRoute(location.hash, (id) => view.screens.has(id));
  if (!parsed) return;
  let { screen, entry } = parsed;
  if (screen && !view.screens.has(screen)) {
    history.replaceState(null, '', routeFor(null));
    screen = null;
    entry = null;
  }
  // A row that now lives on one of this screen's group pages: go to that page.
  if (entry && !view.screens.get(screen).rows.has(entry)) {
    const owner = [...view.screens].find(([id, other]) => parentScreen(id) === screen && other.rows.has(entry));
    if (owner) {
      screen = owner[0];
      history.replaceState(null, '', routeFor(screen, entry));
    }
  }

  const first = view.current.screen === undefined;
  const changedScreen = first || screen !== view.current.screen;
  if (changedScreen) showScreen(screen, first);

  const target = screen ? view.screens.get(screen) : null;
  if (entry && !target?.rows.has(entry)) {
    history.replaceState(null, '', routeFor(screen));
    entry = null;
  }

  const previous = changedScreen ? null : view.current.entry;
  view.current = { screen, entry };
  if (previous && previous !== entry) target.rows.get(previous).open = false;
  if (!entry) view.entryPushed = false;
  if (entry) {
    const row = target.rows.get(entry);
    if (!row.open) {
      row.open = true;
      row.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    }
  }
}

function showScreen(screenId, first) {
  const leaving = view.current.screen;
  let scroll = 0;
  if (!first) {
    const old = leaving ? view.screens.get(leaving) : null;
    if (screenId && parentScreen(screenId) === leaving) {
      // Tapped in: remember where the screen behind was scrolled.
      view.scroll.set(leaving, window.scrollY);
      view.fromParent.add(screenId);
    } else if (leaving && parentScreen(leaving) === screenId) {
      scroll = view.scroll.get(screenId) ?? 0;
    } else if (screenId) {
      view.fromParent.delete(screenId);
    }
    view.current = { screen: screenId, entry: null };
    if (old) for (const row of old.rows.values()) row.open = false;
    (old?.node ?? view.home.node).hidden = true;
  }

  const next = screenId ? view.screens.get(screenId) : null;
  (next?.node ?? view.home.node).hidden = false;
  alignStatuses(next?.node);
  backButton.hidden = !next;
  title.textContent = next ? next.title : view.meta.title;
  document.title = next ? [next.title, next.parentTitle, view.meta.title].filter(Boolean).join(' · ') : view.meta.title;
  window.scrollTo(0, scroll);
  if (!first) title.focus({ preventScroll: true });
}

// Back leads one level up: a group page to its section, a section to home.
function goBack() {
  const { screen } = view.current;
  if (view.fromParent.has(screen)) {
    history.go(view.entryPushed ? -2 : -1);
  } else {
    history.replaceState(null, '', routeFor(parentScreen(screen)));
    route();
  }
}
