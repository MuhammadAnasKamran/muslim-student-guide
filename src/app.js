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

const PHOTO_DIMENSIONS = {
  'photos/photo-campus-vending-machine.jpg': [783, 783],
  'photos/photo-curry-menu.jpg': [1000, 573],
  'photos/photo-garden-sandwich-bread.jpg': [900, 601],
  'photos/photo-pq502a.jpg': [515, 388],
  'photos/photo-z302a.jpg': [515, 388],
};

const PHOTO_ALT = {
  'photos/photo-curry-menu.jpg':
    'Curry Choices (Halal Ingredients): R1 Halal Curry with chicken thigh and rice ($45), R2 Halal Curry with beef brisket and rice ($45), R3 Halal Curry with fish cutlet and rice ($45). Normal drink +$5, iced or canned drink +$8, takeaway +$1.',
  'photos/photo-garden-sandwich-bread.jpg':
    'Six halal-certified Garden sandwich breads: Sandwich Bread (8 slices), Wheat Sandwich Bread (8 slices), Thick Toast Sandwich Bread (6 slices), Thick Wheat Sandwich Bread (6 slices), Thin Sliced Sandwich Bread (10 slices), and Extra Thick Sandwich Bread (4 slices).',
};

function photoDims(src) {
  const dims = PHOTO_DIMENSIONS[src];
  return dims ? { width: String(dims[0]), height: String(dims[1]) } : {};
}

function photoAlt(photo) {
  return PHOTO_ALT[photo.src] ?? photo.alt;
}

const SEARCH_DELAY_MS = 150;
const COPY_MESSAGE_MS = 2500;

const app = document.getElementById('app');
const title = document.getElementById('screen-title');
const backButton = document.getElementById('back');
const splash = document.getElementById('splash');
const splashStart = document.getElementById('splash-start');
const siteFooter = document.getElementById('site-footer');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function initSplashParticles() {
  if (!splash || reducedMotion.matches) return () => {};
  const canvas = document.createElement('canvas');
  canvas.className = 'splash-particle-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  splash.prepend(canvas);
  splash.classList.add('has-particle-canvas');

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    splash.classList.remove('has-particle-canvas');
    return () => {};
  }

  let width = 0;
  let height = 0;
  let dpr = 1;

  // Emerald-to-sage palette matching the original splash-arc artwork
  const PALETTE = [
    [11, 93, 68],    // deep emerald core
    [16, 134, 96],   // rich jade
    [22, 163, 114],  // vibrant emerald
    [52, 189, 138],  // bright mint
    [110, 206, 164], // soft sage-mint
    [152, 196, 162], // warm sage mist
  ];

  // Spine chain for true snake-like following (never clumps into a ball)
  const SPINE_LEN = 58;
  const spine = [];
  const restSpine = [];

  function computeRestArc() {
    restSpine.length = 0;
    const arcW = Math.min(width * 1.08, 560);
    const cx = width * 0.5;
    const baseY = Math.min(height * 0.44, 340);
    const archH = Math.min(arcW * 0.34, 155);
    for (let i = 0; i < SPINE_LEN; i++) {
      const u = i / (SPINE_LEN - 1); // 0 = left, 1 = right
      const angle = Math.PI * (1.06 - u * 1.12);
      const x = cx + Math.cos(angle) * (arcW * 0.5);
      const y = baseY - Math.sin(angle) * archH;
      restSpine.push({ x, y });
    }
    if (!spine.length) {
      for (let i = 0; i < SPINE_LEN; i++) {
        spine.push({ x: restSpine[i].x, y: restSpine[i].y });
      }
    }
  }

  function resize() {
    const rect = splash.getBoundingClientRect();
    width = Math.max(1, rect.width || window.innerWidth);
    height = Math.max(1, rect.height || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    computeRestArc();
  }
  resize();

  // Deterministic pseudo-random helper for organic stippled particle cloud along the ribbon
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const gauss = () => (rand() + rand() + rand() - 1.5) * 0.85;

  const COUNT = 1120;
  const particles = [];
  for (let i = 0; i < COUNT; i++) {
    const t = rand(); // normalized position along the snake spine [0..1]
    const band = gauss(); // perpendicular spread (-1.3..1.3)
    const distFromCore = Math.abs(band);
    // Darker emerald near the lower/inner core, lighter misty sage on the outer edge
    const colorIdx = Math.min(
      PALETTE.length - 1,
      Math.max(0, Math.floor((t * 0.45 + distFromCore * 0.55) * PALETTE.length)),
    );
    const [r, g, b] = PALETTE[colorIdx];
    const size = 0.9 + rand() * 1.65;
    const baseAlpha = Math.max(0.16, Math.min(0.88, 0.86 - distFromCore * 0.52 + (rand() - 0.5) * 0.16));
    const idx = Math.min(SPINE_LEN - 1, Math.floor(t * (SPINE_LEN - 1)));
    particles.push({
      t,
      band,
      spread: 26 + rand() * 22,
      phase: rand() * Math.PI * 2,
      speed: 0.8 + rand() * 1.4,
      size,
      r,
      g,
      b,
      baseAlpha,
      x: spine[idx].x,
      y: spine[idx].y,
      vx: 0,
      vy: 0,
    });
  }

  let pointerActive = false;
  let pointerX = width * 0.5;
  let pointerY = height * 0.3;
  let activePointerId = null;

  function onPointerDown(e) {
    if (splash.hidden || splash.classList.contains('is-leaving')) return;
    if (e.target.closest('#splash-start')) return;
    pointerActive = true;
    activePointerId = e.pointerId;
    pointerX = e.clientX;
    pointerY = e.clientY;
  }

  function onPointerMove(e) {
    if (splash.hidden || splash.classList.contains('is-leaving')) return;
    if (e.pointerType === 'mouse' && !pointerActive) {
      // Gentle hover follow on desktop as well if desired only while dragging, keep consistent with touch drag
      return;
    }
    if (!pointerActive || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    pointerX = e.clientX;
    pointerY = e.clientY;
  }

  function onPointerUp(e) {
    if (!pointerActive || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    pointerActive = false;
    activePointerId = null;
    // If finger dragged onto the Get Started button and lifted there, open the guide!
    if (splashStart) {
      const r = splashStart.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        splashStart.click();
      }
    }
  }

  splash.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });
  window.addEventListener('resize', resize);

  let rafId = 0;
  let stopped = false;

  function frame(now) {
    if (stopped) return;
    const time = now * 0.001;

    // 1. Update snake spine:
    //    - Active touch: head follows finger, each subsequent joint follows the one ahead at fixed spacing
    //    - Idle: smoothly relaxes back into the graceful resting arch
    const segLen = Math.max(4.5, Math.min(7.2, Math.min(width, height) * 0.014));
    if (pointerActive) {
      spine[0].x += (pointerX - spine[0].x) * 0.32;
      spine[0].y += (pointerY - spine[0].y) * 0.32;
      for (let i = 1; i < SPINE_LEN; i++) {
        const prev = spine[i - 1];
        const cur = spine[i];
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        if (dist > segLen) {
          const pull = (dist - segLen) / dist;
          cur.x -= dx * pull * 0.72;
          cur.y -= dy * pull * 0.72;
        }
      }
    } else {
      for (let i = 0; i < SPINE_LEN; i++) {
        const rest = restSpine[i];
        const breathY = Math.sin(time * 1.15 + i * 0.14) * 3.5;
        spine[i].x += (rest.x - spine[i].x) * 0.055;
        spine[i].y += (rest.y + breathY - spine[i].y) * 0.055;
      }
    }

    // 2. Render particles along the ribbon normal at each particle's spine index
    ctx.clearRect(0, 0, width, height);
    const ribbonScale = pointerActive ? 0.56 : 1.0;

    for (let i = 0; i < COUNT; i++) {
      const p = particles[i];
      const fIdx = p.t * (SPINE_LEN - 1);
      const i0 = Math.floor(fIdx);
      const i1 = Math.min(SPINE_LEN - 1, i0 + 1);
      const frac = fIdx - i0;
      const sx = spine[i0].x + (spine[i1].x - spine[i0].x) * frac;
      const sy = spine[i0].y + (spine[i1].y - spine[i0].y) * frac;

      // Tangent & perpendicular normal so the particle cloud stays a ribbon around the snake curve
      const prev = spine[Math.max(0, i0 - 1)];
      const next = spine[Math.min(SPINE_LEN - 1, i0 + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const tLen = Math.hypot(tx, ty) || 1;
      tx /= tLen;
      ty /= tLen;
      const nx = -ty;
      const ny = tx;

      // Taper gently at the very tips of the arc / snake
      const taper = pointerActive
        ? Math.sin(Math.pow(p.t, 0.7) * Math.PI) * 0.85 + 0.22
        : Math.sin(p.t * Math.PI) * 0.78 + 0.32;
      const flutter = Math.sin(time * p.speed + p.phase) * 2.8;
      const off = p.band * p.spread * ribbonScale * taper + flutter;
      const targetX = sx + nx * off;
      const targetY = sy + ny * off;

      // Smooth organic particle follow
      const ease = pointerActive ? 0.24 : 0.12;
      p.x += (targetX - p.x) * ease;
      p.y += (targetY - p.y) * ease;

      const alpha = p.baseAlpha * (0.85 + 0.15 * Math.sin(time * p.speed + p.phase));
      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    rafId = requestAnimationFrame(frame);
  }
  rafId = requestAnimationFrame(frame);

  return () => {
    stopped = true;
    cancelAnimationFrame(rafId);
    splash.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('resize', resize);
  };
}

function initSplash() {
  if (!splash) return;
  let stopParticles = () => {};
  const onSplashKeydown = (e) => {
    if (splash.hidden || splash.classList.contains('is-leaving')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      dismiss(false);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      splashStart?.focus();
    }
  };
  const finishHide = (moveFocus) => {
    stopParticles();
    document.removeEventListener('keydown', onSplashKeydown);
    splash.hidden = true;
    splash.classList.remove('is-leaving');
    document.body.classList.remove('splash-active', 'splash-unveiling');
    if (moveFocus) title?.focus({ preventScroll: true });
  };
  const dismiss = (immediate = false, moveFocus = true) => {
    if (splash.hidden || splash.classList.contains('is-leaving')) return;
    if (immediate || reducedMotion.matches) {
      finishHide(moveFocus);
      return;
    }
    document.body.classList.add('splash-unveiling');
    // Force layout so the poised home cards transition cleanly into view.
    void splash.offsetWidth;
    requestAnimationFrame(() => {
      splash.classList.add('is-leaving');
      document.body.classList.remove('splash-active');
    });
    setTimeout(() => finishHide(moveFocus), 940);
  };
  // Deep links (e.g. #/prayer-facilities) open straight to their screen.
  if (location.hash && location.hash !== '#' && location.hash !== '#/') {
    dismiss(true, false);
    return;
  }
  document.body.classList.add('splash-active');
  stopParticles = initSplashParticles();
  document.addEventListener('keydown', onSplashKeydown);
  splash.focus({ preventScroll: true });
  splashStart?.addEventListener('click', () => dismiss(false, true));
  window.addEventListener('hashchange', () => {
    if (location.hash && location.hash !== '#' && location.hash !== '#/') dismiss(true, false);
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
  const buildDateEl = document.getElementById('build-date');
  if (buildDateEl && buildDateEl.textContent.includes('{{BUILD_DATE}}') && doc.meta.updated) {
    buildDateEl.textContent = doc.meta.updated;
  }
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
    resizeFrame = requestAnimationFrame(() => {
      if (view.current.screen) alignStatuses(view.screens.get(view.current.screen).node);
    });
  });

  history.scrollRestoration = 'manual';
  backButton.addEventListener('click', goBack);
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
}

// h('p', { class: 'x' }, 'text', childNode) — strings become text nodes, never markup.
const ARABIC_RUN = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+(?:[\s\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF])?)/g;

function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null && value !== false) node.setAttribute(name, value === true ? '' : value);
  }
  const isArabicHost = attributes.lang === 'ar';
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (!isArabicHost && typeof child === 'string' && ARABIC_RUN.test(child)) {
      ARABIC_RUN.lastIndex = 0;
      for (const part of child.split(ARABIC_RUN)) {
        if (!part) continue;
        if (ARABIC_RUN.test(part)) {
          ARABIC_RUN.lastIndex = 0;
          const span = document.createElement('span');
          span.setAttribute('lang', 'ar');
          span.setAttribute('dir', 'rtl');
          span.textContent = part;
          node.append(span);
        } else {
          node.append(part);
        }
      }
    } else {
      node.append(child);
    }
  }
  return node;
}

// ——— Home: search and the menu ———

function renderHome(doc) {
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
              h('img', { class: `menu-art ${card.artClass}`, src: card.art, alt: '', width: String(card.width), height: String(card.height), loading: 'lazy', decoding: 'async' }),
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

  const node = h(
    'div',
    { class: 'view view-home', 'data-screen': 'home', hidden: true },
    menu,
  );
  view.home = { node, menu };
  return node;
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
    let loaded = null;
    const load = () => {
      if (!loaded) {
        loaded = import('./washrooms-3d.js').then(({ renderWashrooms3D }) => {
          const explorer = renderWashrooms3D(allSectionEntries);
          if (explorer) {
            node.append(explorer);
            if (!reducedMotion.matches) {
              explorer.classList.add('w3d-entering');
              requestAnimationFrame(() => requestAnimationFrame(() => {
                explorer.classList.remove('w3d-entering');
                explorer.classList.add('w3d-entered');
              }));
            }
          }
        });
      }
      return loaded;
    };
    view.screens.set(section.id, { title: section.title, node, rows, load });
    return [node];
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
    const isDelivery = /deliver/i.test(subsection.title);
    const isCampusFood = /^(campus|halls)$/i.test(subsection.title) || isDelivery;
    const shopCards = /supermarket|grocer|kitchen/i.test(subsection.title) && !isDelivery;
    if (isSupermarkets) {
      page.append(renderSupermarketsView(id, subsection.blocks, pageLegend, pageRows));
    } else {
      if (isCampusFood && !isDelivery) {
        const inlineLegend = renderInlineLegend(entriesIn(subsection.blocks));
        if (inlineLegend) page.append(inlineLegend);
      } else if (!isDelivery && pageLegend) {
        page.append(pageLegend);
      }
      page.append(renderGroup(id, subsection.blocks, null, pageRows, { foodCards: !shopCards && !isCampusFood, campusFoodCards: isCampusFood, shopCards }));
    }
    view.screens.set(id, { title: subsection.title, parentTitle: section.title, node: page, rows: pageRows });
    pages.push(page);
  }
  node.append(renderGroupCarousel(section.title, carouselItems, directLinks));
  return [node, ...pages];
}

// Gentle visual spread for closely-clustered Baker Street supermarkets on the PolyU landmark map.
const SUPERMARKET_PIN_OFFSETS = {
  'ds-groceries': { dx: -5.5, dy: -4.5 },
  wellcome: { dx: 6.5, dy: -1.5 },
  'parknshop-near-hung-hom-halls': { dx: 1.5, dy: 5.5 },
};

function projectSupermarketPin(lat, lng, id) {
  const base = projectMasjidPoint(lat, lng);
  const off = SUPERMARKET_PIN_OFFSETS[id] ?? { dx: 0, dy: 0 };
  return { x: Math.max(9, Math.min(91, base.x + off.dx)), y: Math.max(12, Math.min(90, base.y + off.dy)) };
}

function supermarketPinNode(entry, logo) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'shop-teardrop-svg');
  svg.setAttribute('viewBox', '0 0 48 60');
  svg.setAttribute('aria-hidden', 'true');

  const shell = document.createElementNS(SVG_NS, 'path');
  shell.setAttribute('class', 'shop-teardrop-shell');
  shell.setAttribute('fill', '#FFFFFF');
  shell.setAttribute(
    'd',
    'M24 2C12.4 2 3 11.4 3 23c0 9.8 6.7 18 15.8 20.3 2.4.6 4 2.5 5.2 5.5 1.2-3 2.8-4.9 5.2-5.5C38.3 41 45 32.8 45 23 45 11.4 35.6 2 24 2Z',
  );
  svg.append(shell);

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '24');
  ring.setAttribute('cy', '53.5');
  ring.setAttribute('r', '4.2');
  ring.setAttribute('fill', '#FFFFFF');
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '24');
  dot.setAttribute('cy', '53.5');
  dot.setAttribute('r', '2.4');
  dot.setAttribute('fill', '#0F172A');
  svg.append(ring, dot);

  const face = logo
    ? h('img', { class: 'shop-teardrop-logo', src: logo.src, alt: '', width: '32', height: '32', loading: 'lazy', decoding: 'async' })
    : h('span', { class: 'shop-teardrop-logo shop-teardrop-blank' }, menuIcon('shop'));

  return h('span', { class: 'shop-teardrop-wrap' }, svg, face);
}

// Real Hong Kong district/area labels for each supermarket popup.
const SUPERMARKET_AREAS = {
  'parknshop-near-campus': 'Hung Hom',
  'parknshop-near-homantin-halls': 'Ho Man Tin',
  'parknshop-near-hung-hom-halls': 'Hung Hom',
  taste: 'Whampoa',
  wellcome: 'Hung Hom',
  'ds-groceries': 'Hung Hom',
};

function twinSparkleIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'tips-toggle-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const small = document.createElementNS(SVG_NS, 'path');
  small.setAttribute('d', 'M7.5 3.2c.3 2.5 1.3 3.5 3.8 3.8-2.5.3-3.5 1.3-3.8 3.8-.3-2.5-1.3-3.5-3.8-3.8 2.5-.3 3.5-1.3 3.8-3.8Z');
  const big = document.createElementNS(SVG_NS, 'path');
  big.setAttribute('d', 'M14.8 8.2c.45 3.6 1.85 5 5.45 5.45-3.6.45-5 1.85-5.45 5.45-.45-3.6-1.85-5-5.45-5.45 3.6-.45 5-1.85 5.45-5.45Z');
  svg.append(small, big);
  return svg;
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

  // Sample 1: Split top row (Check packaging left, Halal food tips right) + caption below
  const sharedStatus = shared.find((f) => f.key === 'status')?.value;
  const statusObj = sharedStatus ? { key: sharedStatus, ...STATUS_LABELS[sharedStatus] } : null;
  const tipsBtn = infoBlocks.length
    ? h(
        'button',
        { type: 'button', class: 'tips-toggle-btn', 'aria-expanded': 'false' },
        twinSparkleIcon(),
        h('span', {}, 'Halal food tips'),
      )
    : null;

  const header = h(
    'div',
    { class: 'shop-map-header' },
    h(
      'div',
      { class: 'shop-map-header-row' },
      statusObj ? renderStatus(statusObj, { soft: true }) : null,
      tipsBtn,
    ),
    h('p', { class: 'shop-map-caption' }, 'You can find certified halal food from these markets.'),
  );

  // Pop-up stacked Halal food tips overlay controlled by the top-right button
  let tipsOverlay = null;
  if (infoBlocks.length && tipsBtn) {
    const stack = h('div', { class: 'tips-stack', role: 'list', 'aria-label': 'Halal food tips' });
    let topIndex = 0;

    const cards = infoBlocks.map((info) => {
      const { link, logo, photo } = rowParts(info);
      const note = info.fields.find((f) => f.key === 'note')?.value;
      let linkWrap = null;
      if (link) {
        const globe = svgIcon('tips-link-globe', [
          'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
          'M3.6 9h16.8',
          'M3.6 15h16.8',
          'M12 3a14 14 0 0 1 0 18',
          'M12 3a14 14 0 0 0 0 18',
        ]);
        globe.setAttribute('stroke-width', '1.9');
        const linkEl = h(
          'a',
          { class: 'tips-card-link', href: link.href, target: '_blank', rel: 'noopener' },
          globe,
          `${link.text} ↗`,
          h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
        );
        linkEl.addEventListener('click', (e) => e.stopPropagation());
        linkWrap = h('div', { class: 'tips-card-link-wrap' }, linkEl);
      }
      const card = h(
        'article',
        { class: 'tips-stack-card', id: `entry-${info.id}`, 'data-entry-id': info.id, role: 'listitem' },
        h(
          'div',
          { class: 'tips-card-head' },
          logo ? renderLogo(logo, 'info-logo') : null,
          h('h3', { class: 'tips-card-title' }, info.name),
        ),
        note ? h('p', { class: 'tips-card-note' }, note) : null,
        photo ? h('img', { class: 'tips-card-photo', src: photo.src, alt: photoAlt(photo), ...photoDims(photo.src), loading: 'lazy', decoding: 'async' }) : null,
        linkWrap,
      );
      stack.append(card);
      return card;
    });

    function layoutStack() {
      const total = cards.length;
      cards.forEach((card, i) => {
        const offset = (i - topIndex + total) % total;
        card.style.setProperty('--stack-offset', String(offset));
        card.style.zIndex = String(total - offset);
        card.classList.toggle('is-front', offset === 0);
      });
    }
    layoutStack();

    // Horizontal swipe support when multiple tip cards are present
    let touchStartX = null;
    stack.addEventListener(
      'touchstart',
      (e) => {
        if (cards.length > 1 && e.touches.length === 1) touchStartX = e.touches[0].clientX;
      },
      { passive: true },
    );
    stack.addEventListener(
      'touchend',
      (e) => {
        if (touchStartX === null || cards.length <= 1) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = null;
        if (Math.abs(dx) > 48) {
          topIndex = (topIndex + (dx < 0 ? 1 : cards.length - 1)) % cards.length;
          layoutStack();
        }
      },
      { passive: true },
    );

    const dialog = h('div', { class: 'tips-modal-stage', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Halal food tips' }, stack);
    tipsOverlay = h('div', { class: 'tips-modal-backdrop', hidden: true }, dialog);

    let animBackdrop = null;
    let animStage = null;
    let isOpen = false;

    function openTips() {
      if (isOpen) return;
      isOpen = true;
      if (animBackdrop) animBackdrop.cancel();
      if (animStage) animStage.cancel();
      tipsOverlay.hidden = false;
      tipsBtn.setAttribute('aria-expanded', 'true');
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      animBackdrop = tipsOverlay.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 240,
        easing: 'ease-out',
      });
      animStage = dialog.animate(
        [
          { opacity: 0, transform: 'translateY(28px) scale(0.88)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' },
        ],
        { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }

    function closeTips() {
      if (!isOpen) return;
      isOpen = false;
      tipsBtn.setAttribute('aria-expanded', 'false');
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        tipsOverlay.hidden = true;
        return;
      }
      if (animBackdrop) animBackdrop.cancel();
      if (animStage) animStage.cancel();
      const backdropAnim = tipsOverlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 240,
        easing: 'ease-in',
        fill: 'forwards',
      });
      const stageAnim = dialog.animate(
        [
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          { opacity: 0, transform: 'translateY(24px) scale(0.88)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
      );
      animBackdrop = backdropAnim;
      animStage = stageAnim;
      stageAnim.onfinish = () => {
        if (!isOpen) tipsOverlay.hidden = true;
        backdropAnim.cancel();
        stageAnim.cancel();
      };
    }

    tipsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen) closeTips();
      else openTips();
    });

    // Tapping the card itself OR anywhere outside on the backdrop reverses the animation and closes
    tipsOverlay.addEventListener('click', () => closeTips());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) closeTips();
    });
  }

  // Cream edge-faded map with 3D isometric PolyU landmarks (same map as Nearest Masjid)
  const mapCanvas = h(
    'div',
    { class: 'masjid-map-canvas shop-masjid-map' },
    h('img', {
      class: 'shop-map-img',
      src: 'maps/masjid-map.webp',
      alt: 'Map of PolyU Campus, Halls, and nearby supermarkets',
      width: '1200',
      height: '984',
      loading: 'lazy',
      decoding: 'async',
    }),
  );

  for (const lm of MASJID_LANDMARKS) {
    const pos = projectMasjidPoint(lm.lat, lm.lng);
    mapCanvas.append(
      h(
        'div',
        {
          class: `masjid-landmark ${lm.cls}`,
          style: `left: ${pos.x.toFixed(1)}%; top: ${pos.y.toFixed(1)}%`,
          'aria-hidden': 'true',
        },
        h('img', { class: 'masjid-landmark-img', src: lm.src, alt: '', width: String(lm.w), height: String(lm.h), loading: 'lazy', decoding: 'async' }),
        h('span', { class: 'masjid-landmark-label' }, lm.label),
      ),
    );
  }

  const mapPins = new Map();
  const popups = new Map();
  let activeId = null;

  function selectStore(id) {
    activeId = activeId === id ? null : id;
    for (const [key, pin] of mapPins) {
      const isActive = key === activeId;
      pin.classList.toggle('active', isActive);
      pin.setAttribute('aria-expanded', String(isActive));
    }
    for (const [key, popup] of popups) {
      popup.hidden = key !== activeId;
    }
  }

  for (const entry of mapEntries) {
    const parts = rowParts(entry, shared);
    const place = parts.link ? view.maps.places?.[parts.link.href] : null;
    if (!place) continue;
    const pos = projectSupermarketPin(place.lat, place.lng, entry.id);

    const pinBtn = h(
      'button',
      {
        type: 'button',
        class: 'masjid-map-pin shop-teardrop-pin',
        'aria-label': entry.name,
        'aria-expanded': 'false',
        title: entry.name,
        style: `left: ${pos.x.toFixed(1)}%; top: ${pos.y.toFixed(1)}%`,
      },
      supermarketPinNode(entry, parts.logo),
    );
    pinBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectStore(entry.id);
    });
    mapPins.set(entry.id, pinBtn);
    mapCanvas.append(pinBtn);

    const branchMatch = entry.name.match(/^(.+?)\s*\(([^)]+)\)$/);
    const titleText = branchMatch ? branchMatch[1] : entry.name;
    const subText = SUPERMARKET_AREAS[entry.id] ?? (branchMatch ? branchMatch[2] : parts.summary);

    const closeBtn = h(
      'button',
      { type: 'button', class: 'masjid-popup-close', 'aria-label': `Close ${entry.name}` },
      '×',
    );
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectStore(null);
    });

    const popup = h(
      'div',
      {
        class: 'masjid-map-popup shop-map-popup',
        id: `entry-${entry.id}`,
        'data-entry-id': entry.id,
        role: 'dialog',
        'aria-label': entry.name,
        hidden: true,
      },
      h(
        'div',
        { class: 'masjid-popup-head' },
        h(
          'div',
          { class: 'shop-popup-title-row' },
          parts.logo ? renderLogo(parts.logo, 'shop-popup-logo') : null,
          h(
            'div',
            { class: 'masjid-popup-titles' },
            h('h3', { class: 'masjid-popup-name' }, titleText, branchMatch ? h('span', { class: 'visually-hidden' }, ` (${branchMatch[2]})`) : null),
            subText ? h('p', { class: 'masjid-popup-sub' }, subText) : null,
          ),
        ),
        closeBtn,
      ),
      parts.link
        ? h(
            'a',
            { class: 'masjid-popup-cta', href: parts.link.href, rel: 'noopener', target: '_blank' },
            googleMapsLogo(),
            'Open Google Maps',
            h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
          )
        : null,
    );
    popup.addEventListener('click', (event) => event.stopPropagation());
    popups.set(entry.id, popup);
    mapCanvas.append(popup);
  }

  mapCanvas.addEventListener('click', () => {
    if (activeId) selectStore(null);
  });
  document.addEventListener('click', (event) => {
    if (!activeId) return;
    const activePopup = popups.get(activeId);
    const activePin = mapPins.get(activeId);
    if (activePopup?.contains(event.target) || activePin?.contains(event.target)) return;
    selectStore(null);
  });
  mapCanvas.append(h('span', { class: 'shop-map-credit' }, 'Map © Esri, OpenStreetMap contributors'));

  const group = h('section', { class: 'group shop-map-screen' }, header, mapCanvas, tipsOverlay);
  return group;
}

function entriesIn(...blockLists) {
  return blockLists.flat().filter((b) => b.type === 'entry');
}

function renderGroup(screenId, blocks, subsection, rows, { foodCards = false, campusFoodCards = false, prayerCards = false, shopCards = false } = {}) {
  const shared = sharedFacts(entriesIn(blocks));
  const group = h('section', { class: campusFoodCards ? 'group group-campus-food' : 'group' });

  // Unified emerald-header ticket cards for Campus Prayer Rooms and Hall Prayer Rooms.
  const entries = entriesIn(blocks);
  const isCampusTicket = prayerCards && subsection && entries.length > 0 && entries.every((e) => e.id === 'z302a' || e.id === 'pq502a');
  const isHallTicket = prayerCards && subsection && entries.length > 0 && entries.every((e) => e.id === 'hung-hom-halls' || e.id === 'homantin-halls');
  if (isCampusTicket || isHallTicket) {
    const id = `group-${subsection.id}`;
    group.setAttribute('aria-labelledby', id);
    const titleText = isCampusTicket ? 'Campus Prayer Rooms' : subsection.title;
    group.append(renderPrayerTicketCard(titleText, id, entries));
    return group;
  }

  // Interactive off-white/cream map with clickable masjid pins for Nearest Masjid.
  const isMasjidMap = prayerCards && subsection && /\bmasjid\b/i.test(subsection.title) && entries.some((e) => rowParts(e).link?.map);
  if (isMasjidMap && entries.length > 0) {
    const id = `group-${subsection.id}`;
    group.setAttribute('aria-labelledby', id);
    group.append(h('h2', { class: 'group-title', id }, subsection.title));
    group.append(renderMasjidMap(entries));
    return group;
  }

  // Athan Plus app sits directly below the Nearest Masjid map with no separate heading.
  const isMosqueApp = prayerCards && subsection && entries.length === 1 && entries[0].id === 'athan-plus';
  if (isMosqueApp) {
    group.classList.add('group-masjid-app');
    group.append(renderMasjidAppCard(entries[0]));
    return group;
  }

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
    const node = renderEntry(block, { shared, routable: true, logoSlot, foodCard: foodCards, campusFoodCard: campusFoodCards, prayerCard: prayerCards, shopCard: shopCards });
    const row = node.matches('details') ? node : node.querySelector(':scope > details.row');
    if (row) {
      rows.set(block.id, row);
      wireRow(row, screenId, block.id);
    }
    group.append(node);
  }
  const credits = campusFoodCards ? null : collectPhotoCredits(entriesIn(blocks));
  if (credits) group.append(h('p', { class: 'photo-credits' }, credits));
  return group;
}

const MASJID_MAP_BOUNDS = { north: 22.3130, south: 22.2995, west: 114.1750, east: 114.1928 };
const MASJID_LANDMARKS = [
  { id: 'homantin-halls', label: 'Homantin Halls', lat: 22.3095, lng: 114.1841, src: 'maps/landmarks/homantin-halls.webp', cls: 'masjid-lm-homantin', w: 300, h: 443 },
  { id: 'polyu-campus', label: 'PolyU Campus', lat: 22.3052, lng: 114.1794, src: 'maps/landmarks/polyu-campus.webp', cls: 'masjid-lm-campus', w: 380, h: 509 },
  { id: 'hunghom-halls', label: 'Hung Hom Halls', lat: 22.3039, lng: 114.1852, src: 'maps/landmarks/hunghom-halls.webp', cls: 'masjid-lm-hunghom', w: 340, h: 354 },
  { id: 'hotel-icon', label: 'Hotel ICON', lat: 22.30075, lng: 114.17965, src: 'maps/landmarks/hotel-icon.webp', cls: 'masjid-lm-icon', w: 260, h: 425 },
];

function projectMasjidPoint(lat, lng) {
  const b = MASJID_MAP_BOUNDS;
  const x = ((lng - b.west) / (b.east - b.west)) * 100;
  const rad = (deg) => (deg * Math.PI) / 180;
  const merc = (deg) => Math.log(Math.tan(Math.PI / 4 + rad(deg) / 2));
  const y = ((merc(b.north) - merc(lat)) / (merc(b.north) - merc(b.south))) * 100;
  return { x: Math.max(8, Math.min(92, x)), y: Math.max(12, Math.min(93, y)) };
}

function renderMasjidMap(entries) {
  const canvas = h(
    'div',
    { class: 'masjid-map-canvas' },
    h('img', {
      class: 'shop-map-img',
      src: 'maps/masjid-map.webp',
      alt: 'Map showing PolyU Campus, Homantin Halls, Hung Hom Halls, Hotel ICON, and nearby masajids',
      width: '1200',
      height: '984',
      loading: 'lazy',
      decoding: 'async',
    }),
  );

  // 3D isometric PolyU landmark miniatures for spatial distance context
  for (const lm of MASJID_LANDMARKS) {
    const pos = projectMasjidPoint(lm.lat, lm.lng);
    canvas.append(
      h(
        'div',
        {
          class: `masjid-landmark ${lm.cls}`,
          style: `left: ${pos.x.toFixed(1)}%; top: ${pos.y.toFixed(1)}%`,
          'aria-hidden': 'true',
        },
        h('img', { class: 'masjid-landmark-img', src: lm.src, alt: '', width: String(lm.w), height: String(lm.h), loading: 'lazy', decoding: 'async' }),
        h('span', { class: 'masjid-landmark-label' }, lm.label),
      ),
    );
  }

  const pins = new Map();
  const popups = new Map();
  let activeId = null;

  function selectMasjid(id) {
    activeId = activeId === id ? null : id;
    for (const [key, pin] of pins) {
      const isActive = key === activeId;
      pin.classList.toggle('active', isActive);
      pin.setAttribute('aria-expanded', String(isActive));
    }
    for (const [key, popup] of popups) {
      popup.hidden = key !== activeId;
    }
  }

  for (const entry of entries) {
    const parts = rowParts(entry);
    const place = parts.link ? view.maps.places?.[parts.link.href] : null;
    const pos = place ? projectMasjidPoint(place.lat, place.lng) : { x: 50, y: 45 };

    const pinBtn = h(
      'button',
      {
        type: 'button',
        class: 'masjid-map-pin',
        'aria-label': entry.name,
        'aria-expanded': 'false',
        title: entry.name,
        style: `left: ${pos.x.toFixed(1)}%; top: ${pos.y.toFixed(1)}%`,
      },
      masjidPinIcon(entry.id),
    );
    pinBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectMasjid(entry.id);
    });
    pins.set(entry.id, pinBtn);
    canvas.append(pinBtn);

    const closeBtn = h(
      'button',
      { type: 'button', class: 'masjid-popup-close', 'aria-label': `Close ${entry.name}` },
      '×',
    );
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      selectMasjid(null);
    });

    const popup = h(
      'div',
      {
        class: 'masjid-map-popup',
        id: `entry-${entry.id}`,
        'data-entry-id': entry.id,
        role: 'dialog',
        'aria-label': entry.name,
        hidden: true,
      },
      h(
        'div',
        { class: 'masjid-popup-head' },
        h(
          'div',
          { class: 'masjid-popup-titles' },
          h('h3', { class: 'masjid-popup-name' }, entry.name),
          parts.summary ? h('p', { class: 'masjid-popup-sub' }, parts.summary) : null,
        ),
        closeBtn,
      ),
      parts.link
        ? h(
            'a',
            {
              class: 'masjid-popup-cta',
              href: parts.link.href,
              target: '_blank',
              rel: 'noopener',
            },
            googleMapsLogo(),
            h('span', {}, 'Open Google Maps'),
            h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
          )
        : null,
    );
    popup.addEventListener('click', (event) => event.stopPropagation());
    popups.set(entry.id, popup);
    canvas.append(popup);
  }

  canvas.addEventListener('click', () => {
    if (activeId) selectMasjid(null);
  });
  document.addEventListener('click', (event) => {
    if (!activeId) return;
    const activePopup = popups.get(activeId);
    const activePin = pins.get(activeId);
    if (activePopup?.contains(event.target) || activePin?.contains(event.target)) return;
    selectMasjid(null);
  });
  canvas.append(h('span', { class: 'shop-map-credit' }, 'Map © Esri, OpenStreetMap contributors'));
  return canvas;
}

function masjidPinIcon(id = 'default') {
  const gradId = `masjid-pin-grad-${id}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'masjid-pin-svg');
  svg.setAttribute('viewBox', '0 0 48 60');
  svg.setAttribute('aria-hidden', 'true');

  const defs = document.createElementNS(SVG_NS, 'defs');
  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', gradId);
  grad.setAttribute('x1', '0');
  grad.setAttribute('y1', '0');
  grad.setAttribute('x2', '0');
  grad.setAttribute('y2', '1');
  for (const [offset, color] of [
    ['0%', '#34D399'],
    ['52%', '#10B981'],
    ['100%', '#0D7A5F'],
  ]) {
    const stop = document.createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', color);
    grad.append(stop);
  }
  defs.append(grad);
  svg.append(defs);

  // White outer pin shell with curved downward tail
  const shell = document.createElementNS(SVG_NS, 'path');
  shell.setAttribute('class', 'masjid-pin-shell');
  shell.setAttribute('fill', '#FFFFFF');
  shell.setAttribute(
    'd',
    'M24 2C12.4 2 3 11.4 3 23c0 9.8 6.7 18 15.8 20.3 2.4.6 4 2.5 5.2 5.5 1.2-3 2.8-4.9 5.2-5.5C38.3 41 45 32.8 45 23 45 11.4 35.6 2 24 2Z',
  );
  svg.append(shell);

  // Vibrant green gradient inner circle
  const disc = document.createElementNS(SVG_NS, 'circle');
  disc.setAttribute('class', 'masjid-pin-disc');
  disc.setAttribute('cx', '24');
  disc.setAttribute('cy', '23');
  disc.setAttribute('r', '17.4');
  disc.setAttribute('fill', `url(#${gradId})`);
  svg.append(disc);

  // Exact white mosque silhouette (minaret cap + spire, minaret shaft, pointed dome, arched base)
  const logo = document.createElementNS(SVG_NS, 'g');
  logo.setAttribute('fill', '#FFFFFF');
  const shapes = [
    // Minaret cap + finial spire (left top)
    'M15.4 13.4c.38 0 .7.31.7.7v1.15c1.15.36 2 1.44 2 2.72v1.13c0 .33-.27.6-.6.6h-4.2c-.33 0-.6-.27-.6-.6v-1.13c0-1.28.85-2.36 2-2.72V14.1c0-.39.32-.7.7-.7Z',
    // Minaret shaft (left bottom, clean gap below cap)
    'M13.3 21.1h4.2c.33 0 .6.27.6.6v9.8c0 .33-.27.6-.6.6h-4.2c-.33 0-.6-.27-.6-.6v-9.8c0-.33.27-.6.6-.6Z',
    // Pointed onion dome (right top)
    'M27.3 15.2c1.9 1.9 5.9 4.1 5.9 7.5 0 .45-.36.8-.8.8H22.2c-.44 0-.8-.35-.8-.8 0-3.4 4-5.6 5.9-7.5Z',
    // Arched mosque base (right bottom, clean gap below dome)
    'M21.8 25h11c1.1 0 2 .9 2 2v4.5c0 .33-.27.6-.6.6h-4.1v-2.7c0-1.55-1.25-2.8-2.8-2.8s-2.8 1.25-2.8 2.8v2.7h-4.1c-.33 0-.6-.27-.6-.6V27c0-1.1.9-2 2-2Z',
  ];
  for (const d of shapes) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    logo.append(p);
  }
  svg.append(logo);

  // Anchor dot right beneath the pin tip
  const dotRing = document.createElementNS(SVG_NS, 'circle');
  dotRing.setAttribute('cx', '24');
  dotRing.setAttribute('cy', '54.5');
  dotRing.setAttribute('r', '4.2');
  dotRing.setAttribute('fill', '#FFFFFF');
  const dotCore = document.createElementNS(SVG_NS, 'circle');
  dotCore.setAttribute('class', 'masjid-pin-dot');
  dotCore.setAttribute('cx', '24');
  dotCore.setAttribute('cy', '54.5');
  dotCore.setAttribute('r', '2.35');
  dotCore.setAttribute('fill', '#0D7A5F');
  svg.append(dotRing, dotCore);

  return svg;
}

function renderMasjidAppCard(entry) {
  const { link, logo } = rowParts(entry);
  return h(
    'div',
    { class: 'masjid-app-wrap', id: `entry-${entry.id}`, 'data-entry-id': entry.id },
    h('p', { class: 'masjid-app-caption' }, 'You can find more masajids and their live prayer timings here'),
    h(
      'div',
      { class: 'masjid-app-card' },
      h(
        'div',
        { class: 'masjid-app-identity' },
        logo ? renderLogo(logo, 'masjid-app-logo') : null,
        h('h3', { class: 'masjid-app-name' }, entry.name),
      ),
      link
        ? h(
            'a',
            {
              class: 'prayer-ticket-cta',
              href: link.href,
              target: '_blank',
              rel: 'noopener',
            },
            googlePlayLogo(),
            h('span', {}, 'Google Play'),
            exploreArrow(),
            h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
          )
        : null,
    ),
  );
}

function googlePlayLogo() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'masjid-play-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = [
    ['#4285F4', 'M3.6 2.4c-.36.38-.6.96-.6 1.72v15.76c0 .76.24 1.34.6 1.72l.1.09 8.83-8.83v-.21L3.7 2.31l-.1.09z'],
    ['#34A853', 'M15.47 15.8l-2.94-2.94v-.21l2.94-2.94.07.04 3.49 1.98c1 .57 1 1.5 0 2.07l-3.49 1.98-.07.02z'],
    ['#FBBC04', 'M15.54 15.76l-3.01-3.01L3.6 21.68c.33.35.88.39 1.5.04l10.44-5.96z'],
    ['#EA4335', 'M15.54 9.75L5.1 3.79c-.62-.35-1.17-.31-1.5.04l8.93 8.93 3.01-3.01z'],
  ];
  for (const [fill, d] of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('fill', fill);
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

function renderPrayerTicketCard(heading, headingId, entries, { accessNote = null } = {}) {
  const header = h(
    'div',
    { class: 'prayer-ticket-header' },
    h('h2', { class: 'prayer-ticket-heading', id: headingId }, heading),
    accessNote ? h('span', { class: 'prayer-ticket-access' }, accessNote) : null,
  );

  const body = h('div', { class: 'prayer-ticket-body' });
  entries.forEach((entry, index) => {
    const parts = rowParts(entry);
    const hasJummah = parts.prayers?.jummah === true;
    const detailLine = parts.prayers?.held?.length ? parts.prayers.held.join(' · ') : parts.summary;

    if (index > 0) {
      body.append(h('div', { class: 'prayer-ticket-divider', 'aria-hidden': 'true' }));
    }

    const topRow = h(
      'div',
      { class: 'prayer-ticket-top' },
      h('h3', { class: 'prayer-ticket-name' }, entry.name),
      hasJummah ? h('span', { class: 'prayer-ticket-jummah' }, 'Jummah held here') : null,
    );

    const footer =
      detailLine || parts.link
        ? h(
            'div',
            { class: parts.link ? 'prayer-ticket-footer' : 'prayer-ticket-footer prayer-ticket-footer-text' },
            detailLine ? h('p', { class: 'prayer-ticket-prayers' }, detailLine) : null,
            parts.link
              ? h(
                  'a',
                  {
                    class: 'prayer-ticket-cta',
                    href: parts.link.href,
                    target: '_blank',
                    rel: 'noopener',
                  },
                  parts.link.whatsapp
                    ? h('img', { class: 'link-icon prayer-ticket-wa', src: 'icons/whatsapp.svg', alt: '', width: '13', height: '13', loading: 'lazy', decoding: 'async' })
                    : null,
                  h('span', {}, 'Prayer timings'),
                  exploreArrow(),
                  h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
                )
              : null,
          )
        : null;

    body.append(
      h('div', { class: 'prayer-ticket-slot', id: `entry-${entry.id}`, 'data-entry-id': entry.id }, topRow, footer),
    );
  });

  return h('div', { class: 'prayer-ticket' }, header, body);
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

function campusFoodPlaceholderIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'campus-food-placeholder-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '3');
  rect.setAttribute('y', '4');
  rect.setAttribute('width', '18');
  rect.setAttribute('height', '16');
  rect.setAttribute('rx', '3');
  const sun = document.createElementNS(SVG_NS, 'circle');
  sun.setAttribute('cx', '8.5');
  sun.setAttribute('cy', '9.5');
  sun.setAttribute('r', '1.5');
  const hills = document.createElementNS(SVG_NS, 'path');
  hills.setAttribute('d', 'M21 15.5l-4.5-4.5a1.5 1.5 0 0 0-2.12 0L6 19.5');
  svg.append(rect, sun, hills);
  return svg;
}

const CAMPUS_FOOD_THUMBS = {
  'halal-by-the-forest': 'venue-photos/halal-by-the-forest.webp',
  'va-student-canteen': 'venue-photos/the-forest-va-student-canteen.webp',
  'pacific-coffee': 'venue-photos/pacific-coffee.webp',
  '7-eleven': 'venue-photos/7-eleven.webp',
  'student-canteen': 'venue-photos/hung-hom-halls-canteen.webp',
  'vending-machine': 'venue-photos/homantin-halls-vending-machine.webp',
};

// A row in a screen (routable, with shared facts hidden) or in search results
// (self-contained, labelled with its heading).
function renderEntry(entry, { shared = [], routable = false, context = null, logoSlot = false, foodCard = false, campusFoodCard = false, prayerCard = false, shopCard = false } = {}) {
  const id = routable ? `entry-${entry.id}` : null;
  if (isInfoCard(entry)) return renderInfoCard(entry, id, context, { prayerCard });

  const parts = rowParts(entry, shared);

  // Horizontal boxless Keeta/Foodpanda row with raised square photo/logo for Campus, Halls & Grocery Delivery.
  if (campusFoodCard) {
    const thumbPhoto = entry.id === 'campus-vending-machine' && parts.photo
      ? parts.photo
      : CAMPUS_FOOD_THUMBS[entry.id]
        ? { src: CAMPUS_FOOD_THUMBS[entry.id], alt: `Photo of ${entry.name}` }
        : parts.logo
          ? { src: parts.logo.src, alt: `${entry.name} logo` }
          : null;
    const thumb = thumbPhoto
      ? h(
          'div',
          { class: 'campus-food-thumb campus-food-thumb-photo', 'data-photo-slot': entry.id },
          h('img', { class: 'campus-food-thumb-img', src: thumbPhoto.src, alt: thumbPhoto.alt, width: '88', height: '88', loading: 'lazy', decoding: 'async' }),
        )
      : h(
          'div',
          { class: 'campus-food-thumb campus-food-thumb-placeholder', 'data-photo-slot': entry.id, 'aria-hidden': 'true' },
          campusFoodPlaceholderIcon(),
        );
    const isDeliveryRow = Boolean(parts.link?.whatsapp || parts.website);
    const top = h(
      'div',
      { class: 'campus-food-top' },
      h('h2', { class: 'row-name' }, entry.name),
      !isDeliveryRow && parts.status ? renderStatus(parts.status, { iconOnly: true, soft: true }) : null,
    );
    const descNodes = [];
    if (isDeliveryRow && parts.summary) {
      descNodes.push(h('p', { class: 'campus-food-desc' }, parts.summary));
    }
    if (parts.chips.length) {
      descNodes.push(h('p', { class: 'campus-food-desc campus-food-tag' }, parts.chips.map((c) => c.text).join(' · ')));
    }
    if (parts.warnings.length) {
      descNodes.push(h('p', { class: 'campus-food-desc' }, parts.warnings[0]));
    }
    if (isDeliveryRow) {
      const waBtn = parts.link
        ? h(
            'a',
            { class: 'campus-food-action delivery-wa-btn', href: parts.link.href, target: '_blank', rel: 'noopener' },
            parts.link.whatsapp
              ? h('img', { class: 'delivery-wa-icon', src: 'icons/whatsapp.svg', alt: '', width: '13', height: '13', loading: 'lazy', decoding: 'async' })
              : null,
            'WhatsApp ↗',
            h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
          )
        : null;
      const webHref = parts.website;
      let webLink = null;
      if (webHref) {
        const globe = svgIcon('tips-link-globe', [
          'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
          'M3.6 9h16.8',
          'M3.6 15h16.8',
          'M12 3a14 14 0 0 1 0 18',
          'M12 3a14 14 0 0 0 0 18',
        ]);
        globe.setAttribute('stroke-width', '1.9');
        webLink = h(
          'a',
          { class: 'tips-card-link', href: webHref, target: '_blank', rel: 'noopener' },
          globe,
          'Website ↗',
          h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'),
        );
      }
      const foot = h('div', { class: 'campus-food-foot delivery-foot' }, waBtn, webLink);
      return h('div', { class: 'row row-flat row-campus-food', id, 'data-entry-id': entry.id }, h('div', { class: 'row-head campus-food-head' }, thumb, h('div', { class: 'campus-food-content' }, top, ...descNodes, foot)));
    }
    const bodyPhoto = thumbPhoto === parts.photo ? null : parts.photo;
    const chevron = svgIcon('campus-food-chevron', ['M6 9l6 6 6-6']);
    chevron.setAttribute('stroke-width', '2.4');
    const hasBody = Boolean(bodyPhoto || parts.facts.length || (parts.link && !parts.link.onRow) || parts.copyAddress);
    const actionBtn = parts.expandable && hasBody
      ? h('span', { class: 'campus-food-action campus-food-menu-btn', 'aria-hidden': 'true' }, bodyPhoto ? 'Halal menu' : 'Details', chevron)
      : null;
    const foot = h(
      'div',
      { class: 'campus-food-foot' },
      parts.summary ? h('span', { class: 'row-summary campus-food-where' }, parts.summary) : h('span', { class: 'campus-food-where' }),
      actionBtn,
    );
    const head = [thumb, h('div', { class: 'campus-food-content' }, top, ...descNodes, foot)];
    if (!parts.expandable || !hasBody) {
      return h('div', { class: 'row row-flat row-campus-food', id, 'data-entry-id': entry.id }, h('div', { class: 'row-head campus-food-head' }, ...head));
    }
    const body = h('div', { class: 'row-body campus-food-body' });
    if (bodyPhoto) body.append(h('img', { class: 'row-photo-large campus-food-menu-img', src: bodyPhoto.src, alt: photoAlt(bodyPhoto), ...photoDims(bodyPhoto.src), loading: 'lazy', decoding: 'async' }));
    if (parts.facts.length) {
      body.append(h('dl', { class: 'facts' }, ...parts.facts.map((f) => h('div', { class: 'fact' }, h('dt', {}, f.label), h('dd', {}, f.value)))));
    }
    if (parts.link && !parts.link.onRow) body.append(renderLink(parts.link, { pill: true, lightPill: true }));
    if (parts.copyAddress) body.append(renderCopyButton(parts.copyAddress));
    const summaryEl = h('summary', { class: 'row-head campus-food-head' }, ...head);
    const detailsEl = h('details', { class: 'row row-campus-food', id, 'data-entry-id': entry.id }, summaryEl, body);

    // Smooth slide-down / slide-up animation for the menu photo reveal.
    let anim = null;
    summaryEl.addEventListener('click', (ev) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      ev.preventDefault();
      if (anim) anim.cancel();
      if (detailsEl.open) {
        detailsEl.classList.add('is-closing');
        const startH = body.offsetHeight;
        anim = body.animate(
          [
            { height: `${startH}px`, opacity: 1, transform: 'translateY(0)' },
            { height: '0px', opacity: 0, transform: 'translateY(-8px)' },
          ],
          { duration: 240, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
        );
        anim.onfinish = () => {
          detailsEl.open = false;
          detailsEl.classList.remove('is-closing');
          anim = null;
        };
      } else {
        detailsEl.open = true;
        const targetH = body.scrollHeight;
        anim = body.animate(
          [
            { height: '0px', opacity: 0, transform: 'translateY(-8px)' },
            { height: `${targetH}px`, opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
        anim.onfinish = () => {
          anim = null;
        };
      }
    });
    return detailsEl;
  }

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

function googleMapsLogo() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'masjid-maps-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = [
    ['#1A73E8', 'M12 2.2c-2.3 0-4.38.94-5.88 2.46l4.03 3.38A2.86 2.86 0 0 1 12 7.36c1.58 0 2.86 1.28 2.86 2.86 0 .7-.25 1.34-.67 1.84l4.02 3.38A8.16 8.16 0 0 0 20.2 10.4C20.2 5.87 16.53 2.2 12 2.2z'],
    ['#EA4335', 'M6.12 4.66A8.16 8.16 0 0 0 3.8 10.4c0 1.94.68 3.72 1.81 5.13l4.54-3.82a2.85 2.85 0 0 1-.82-2c0-.66.22-1.26.6-1.74L6.12 4.66z'],
    ['#FBBC04', 'M5.61 15.53c1.03 1.3 2.13 2.38 3.12 3.63l5.46-4.6a2.86 2.86 0 0 1-4.04-2.85l-4.54 3.82z'],
    ['#34A853', 'M8.73 19.16c1.1 1.39 2.02 2.9 2.66 4.18.25.5.97.5 1.22 0 .92-1.84 2.42-3.92 4.13-5.95.55-.65 1.04-1.28 1.47-1.95l-4.02-3.38-5.46 7.1z'],
  ];
  for (const [fill, d] of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('fill', fill);
    p.setAttribute('d', d);
    svg.append(p);
  }
  const hole = document.createElementNS(SVG_NS, 'circle');
  hole.setAttribute('cx', '12');
  hole.setAttribute('cy', '10.22');
  hole.setAttribute('r', '2.2');
  hole.setAttribute('fill', '#FFFFFF');
  svg.append(hole);
  return svg;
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
  if (parts.photo) body.append(h('img', { class: 'row-photo-large', src: parts.photo.src, alt: photoAlt(parts.photo), ...photoDims(parts.photo.src), loading: 'lazy', decoding: 'async' }));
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
    photo ? h('img', { class: 'info-photo', src: photo.src, alt: photoAlt(photo), ...photoDims(photo.src), loading: 'lazy', decoding: 'async' }) : null,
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
  return h('img', { class: className, src, alt: '', width: '44', height: '44', loading: 'lazy', decoding: 'async' });
}

// A distinct icon and word inside a pill badge: the word carries the meaning,
// so colour is never alone. When iconOnly is true, the full legend sits visibly
// above the list and the label remains accessible to screen readers.
function renderStatus(status, { iconOnly = false, soft = false } = {}) {
  const icon = soft ? softStatusIcon(status.key) : statusIcon(status.key);
  const softClass = soft ? ' status-soft' : '';
  if (iconOnly) {
    return h(
      'span',
      { class: `status status-${status.key}${softClass} status-icon-only`, title: `${status.label} — ${status.meaning}` },
      icon,
      h('span', { class: 'visually-hidden' }, `Halal status: ${status.label}`),
    );
  }
  return h('span', { class: `status status-${status.key}${softClass}` }, icon, h('span', { class: 'visually-hidden' }, 'Halal status: '), status.label);
}

function softStatusIcon(key) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'status-icon');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.85');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (key === 'certified') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '7.75');
    const check = document.createElementNS(SVG_NS, 'path');
    check.setAttribute('d', 'M6.8 10.2l2.2 2.2 4.4-4.6');
    svg.append(circle, check);
    return svg;
  }
  if (key === 'certified-section') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '7.75');
    const half = document.createElementNS(SVG_NS, 'path');
    half.setAttribute('d', 'M10 2.25a7.75 7.75 0 0 1 0 15.5Z');
    half.setAttribute('fill', 'currentColor');
    half.setAttribute('stroke', 'none');
    svg.append(circle, half);
    return svg;
  }
  if (key === 'check-packaging') {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', '10');
    circle.setAttribute('cy', '10');
    circle.setAttribute('r', '7.75');
    const mark = document.createElementNS(SVG_NS, 'path');
    mark.setAttribute('d', 'M10 6.2v4.3M10 13.7h.01');
    svg.append(circle, mark);
    return svg;
  }
  const circle = document.createElementNS(SVG_NS, 'circle');
  circle.setAttribute('cx', '10');
  circle.setAttribute('cy', '10');
  circle.setAttribute('r', '7.25');
  if (key === 'none') circle.setAttribute('stroke-dasharray', '3 2.5');
  svg.append(circle);
  return svg;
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
        ? h('img', { class: 'pill-brand-icon', src: 'icons/whatsapp.svg', alt: '', width: '16', height: '16', loading: 'lazy', decoding: 'async' })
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
    whatsapp ? h('img', { class: 'link-icon', src: 'icons/whatsapp.svg', alt: '', width: '24', height: '24', loading: 'lazy', decoding: 'async' }) : null,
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
  if (match) return h('img', { class: 'group-art', src: match[1], alt: '', width: '56', height: '56', loading: 'lazy', decoding: 'async' });
  return h('span', { class: 'menu-tile' }, groupIcon(title));
}

function groupIcon(title) {
  const match = GROUP_ICONS.find(([pattern]) => pattern.test(title)) ?? MENU_ICONS.find(([pattern]) => pattern.test(title));
  return svgIcon('menu-icon', match ? match[1] : FALLBACK_ICON);
}

const MENU_CARDS = [
  [/prayer|salah|jummah/i, { art: 'menu-art/prayer.webp', width: 560, height: 503, variant: 'light', artClass: 'menu-art-prayer' }],
  [/washroom|wudu|toilet|bidet/i, { art: 'menu-art/washrooms.webp', width: 455, height: 560, variant: 'blue', artClass: 'menu-art-washrooms' }],
  [/food|eat|grocer|canteen|restaurant|meal/i, { art: 'menu-art/food.webp', width: 560, height: 556, variant: 'light', artClass: 'menu-art-food' }],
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

function renderInlineLegend(entries) {
  const used = new Map();
  for (const entry of entries) {
    const status = statusOf(entry);
    if (status) used.set(status.key, status);
  }
  if (!used.size) return null;

  const strip = h('div', { class: 'legend-inline', role: 'list', 'aria-label': 'What the halal labels mean' });
  for (const key of [...Object.keys(STATUS_LABELS), 'none']) {
    const status = used.get(key);
    if (status) {
      strip.append(h('span', { class: 'legend-inline-item', role: 'listitem', title: status.meaning }, renderStatus(status, { soft: true })));
    }
  }
  return strip;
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
  const old = !first && leaving ? view.screens.get(leaving) : null;
  const oldNode = !first ? (old?.node ?? view.home.node) : null;
  const isGoingBack = !first && Boolean(leaving) && (screenId === null || parentScreen(leaving) === screenId);
  const oldScrollY = isGoingBack ? window.scrollY : 0;
  let scroll = 0;
  if (!first) {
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
    // Cancel any leftover back-leave animation on all views before transitioning
    if (oldNode && (!isGoingBack || reducedMotion.matches)) {
      oldNode.hidden = true;
    }
  }

  const next = screenId ? view.screens.get(screenId) : null;
  if (siteFooter) siteFooter.hidden = Boolean(screenId);
  next?.load?.();
  const nextNode = next?.node ?? view.home.node;
  if (nextNode._backAnims) {
    for (const anim of nextNode._backAnims) anim.cancel();
    nextNode._backAnims = null;
  }
  nextNode.classList.remove('back-leaving-overlay');
  nextNode.style.removeProperty('top');

  const w3dShell = next?.node?.querySelector('.w3d-shell');
  const isPrayerEnter = !isGoingBack && screenId === 'prayer-facilities' && next?.node && !first && !reducedMotion.matches;
  const isFoodEnter = !isGoingBack && screenId === 'halal-food-groceries' && next?.node && !first && !reducedMotion.matches;
  const isFoodSubEnter = !isGoingBack && Boolean(screenId?.startsWith('halal-food-groceries/')) && next?.node && !first && !reducedMotion.matches;
  if (!isGoingBack && w3dShell && !first && !reducedMotion.matches) {
    w3dShell.classList.remove('w3d-entered');
    w3dShell.classList.add('w3d-entering');
  }
  if (isPrayerEnter) {
    next.node.classList.remove('pf-entered');
    next.node.classList.add('pf-entering');
  }
  if (isFoodEnter) {
    next.node.classList.remove('hf-entered');
    next.node.classList.add('hf-entering');
  }
  if (isFoodSubEnter) {
    next.node.classList.remove('fsub-entered');
    next.node.classList.add('fsub-entering');
  }

  nextNode.hidden = false;

  // Snappy Staggered Return (Sample 3) for every Back navigation:
  // outgoing view clears crisply right (170ms) while the parent screen's elements
  // glide back in from the left in a tight stagger (no sluggish mid-fade gap).
  if (isGoingBack && oldNode && oldNode !== nextNode && !reducedMotion.matches) {
    if (oldNode._backAnims) {
      for (const anim of oldNode._backAnims) anim.cancel();
      oldNode._backAnims = null;
    }
    oldNode.style.top = `calc(var(--appbar-height) - ${oldScrollY}px)`;
    oldNode.classList.add('back-leaving-overlay');
    const leaveAnim = oldNode.animate(
      [
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        { opacity: 0, transform: 'translate3d(24px, 0, 0)' },
      ],
      { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    );
    oldNode._backAnims = [leaveAnim];
    leaveAnim.onfinish = () => {
      oldNode.hidden = true;
      oldNode.classList.remove('back-leaving-overlay');
      oldNode.style.removeProperty('top');
      leaveAnim.cancel();
      if (oldNode._backAnims?.[0] === leaveAnim) oldNode._backAnims = null;
    };

    const incomingAnims = [];
    const staggerSlide = (el, delay) => {
      if (!el) return;
      incomingAnims.push(
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(-28px, 0, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          { duration: 340, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
        ),
      );
    };

    if (screenId === null) {
      // Returning to Home: stagger the 3 main menu cards in from the left
      const homeCards = nextNode.querySelectorAll('.menu-link');
      homeCards.forEach((card, i) => staggerSlide(card, 30 + i * 60));
    } else if (screenId === 'halal-food-groceries') {
      // Returning from Campus / Halls / Supermarkets / Grocery Delivery to Halal Food dial:
      // blend the ambient gradient aura in place (no box slide) and stagger the dial items in
      const aura = nextNode.querySelector('.food-dial-auras');
      if (aura) {
        incomingAnims.push(
          aura.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 280, delay: 20, easing: 'ease-out', fill: 'backwards' },
          ),
        );
      }
      staggerSlide(nextNode.querySelector('.food-dial-track'), 30);
      staggerSlide(nextNode.querySelector('.food-dial-caption'), 95);
      staggerSlide(nextNode.querySelector('.food-dial-dots'), 155);
      nextNode.querySelectorAll('.food-dial-nav:not(:disabled)').forEach((btn) => {
        incomingAnims.push(
          btn.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 240, delay: 110, easing: 'ease-out', fill: 'backwards' },
          ),
        );
      });
    } else {
      // Fallback for any other parent screen
      const items = nextNode.querySelectorAll('.group-link, .prayer-ticket-card, .row-campus-food');
      if (items.length) {
        items.forEach((item, i) => staggerSlide(item, 30 + Math.min(i, 5) * 55));
      } else {
        staggerSlide(nextNode, 30);
      }
    }

    nextNode._backAnims = incomingAnims;
    const lastAnim = incomingAnims[incomingAnims.length - 1];
    if (lastAnim) {
      lastAnim.onfinish = () => {
        if (nextNode._backAnims === incomingAnims) nextNode._backAnims = null;
      };
    }
  }

  if (!isGoingBack && w3dShell && !first && !reducedMotion.matches) {
    void w3dShell.offsetWidth;
    requestAnimationFrame(() => {
      w3dShell.classList.add('w3d-entered');
    });
    clearTimeout(w3dShell._enterTimer);
    w3dShell._enterTimer = setTimeout(() => {
      w3dShell.classList.remove('w3d-entering', 'w3d-entered');
    }, 1220);
  }
  if (isPrayerEnter) {
    void next.node.offsetWidth;
    requestAnimationFrame(() => {
      next.node.classList.add('pf-entered');
    });
    clearTimeout(next.node._enterTimer);
    next.node._enterTimer = setTimeout(() => {
      next.node.classList.remove('pf-entering', 'pf-entered');
    }, 1300);
  }
  if (isFoodEnter) {
    void next.node.offsetWidth;
    requestAnimationFrame(() => {
      next.node.classList.add('hf-entered');
    });
    clearTimeout(next.node._enterTimer);
    next.node._enterTimer = setTimeout(() => {
      next.node.classList.remove('hf-entering', 'hf-entered');
    }, 950);
  }
  if (isFoodSubEnter) {
    void next.node.offsetWidth;
    requestAnimationFrame(() => {
      next.node.classList.add('fsub-entered');
    });
    clearTimeout(next.node._enterTimer);
    next.node._enterTimer = setTimeout(() => {
      next.node.classList.remove('fsub-entering', 'fsub-entered');
    }, 1100);
  }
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
