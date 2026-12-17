// Pure logic shared by the page (app.js) and the tests. No DOM access here.
// How each key appears on screen is described in CLAUDE.md, "How entries render".

// Words for each status. Meanings mirror the table in CLAUDE.md and content.md.
// Each status keeps its own word: never collapse certified-section into certified.
export const STATUS_LABELS = {
  certified: { label: 'Certified', meaning: 'Holds halal certification.' },
  'certified-section': { label: 'Section only', meaning: 'Only part of the shop or menu is halal certified.' },
  'check-packaging': { label: 'Check packaging', meaning: 'Some products are halal certified. Look for the logo before buying.' },
  unverified: { label: 'Community-known', meaning: 'Community-known. Not endorsed or checked by MUSA.' },
};

// Shown on food listings that have no status in content.md (see FOOD_KEYS in
// scripts/schema.mjs). It describes the data, not the place.
export const STATUS_NOT_RECORDED = { label: 'Status not recorded', meaning: 'MUSA has no halal status on record.' };

// The grey line under a row's name, visible without tapping, in this order.
export const SUMMARY_KEYS = ['tag', 'location', 'where', 'walk', 'district', 'what', 'sells', 'price'];

// Highlighted tags, visible without tapping.
// `tags` holds several chips separated by ' · '.
export const CHIP_KEYS = ['tags', 'perk', 'delivery'];

// Which prayers a room or masjid holds, shown on the row without tapping: the prayer
// names held ("Dhuhr · Asr · Maghrib · Isha"), and a highlighted Jummah line.
export const PRAYER_KEYS = ['prayers', 'jummah'];

// Rendered in their own way: the status badge, the link button and the photo, which
// sits on the right of the row, visible without tapping.
// `warning` is a caveat that must be read before acting, like "only these meals
// are halal": it shows on the row in amber and is never folded away.
export const SPECIAL_KEYS = ['status', 'link', 'link-label', 'website', 'warning', 'photo', 'logo', 'washrooms'];

// Washroom types, in the order they show on each floor.
export const WASHROOM_TYPES = { male: 'Male', female: 'Female', accessible: 'Accessible' };

// "G: female, accessible · 1: male" → [{ floor: 'G', types: ['female', 'accessible'] }, ...]
export function parseWashrooms(value) {
  return splitTags(value).map((part) => {
    const at = part.indexOf(':');
    const types = part.slice(at + 1).split(',').map((t) => t.trim());
    return { floor: part.slice(0, at).trim(), types: Object.keys(WASHROOM_TYPES).filter((t) => types.includes(t)) };
  });
}

// Everything else is a labelled fact inside the opened row. A key with no home
// in any of these lists fails loudly when rendered.
export const FIELD_LABELS = {
  access: 'Access',
  arrangement: 'Layout',
  wudu: 'Wudu',
  'jummah-note': 'Jummah',
  floors: 'Floors',
  feature: 'Feature',
  address: 'Address',
  menu: 'Menu',
  note: 'Note',
  notes: 'Notes',
};

// An entry made only of these renders as an always-open card (tips, apps, lists).
// `logo` is a shop's or app's logo, shown beside the name.
// On an always-open card, `photo` shows full width in the card.
const INFO_KEYS = ['note', 'link', 'link-label', 'logo', 'photo'];

// Chips belong to their own row; a status shared by every row in a group is
// shown once above them instead.
const NEVER_SHARED = new Set(['washrooms', 'photo', 'logo', 'link', 'link-label', 'website', 'jummah', 'jummah-note', 'prayers', 'tags', 'perk', 'delivery', 'warning']);

// A `tags` value is several chips: "South Asian meals · Several options daily".
export function splitTags(value) {
  return value.split(' · ').map((part) => part.trim()).filter(Boolean);
}

export function fieldMap(entry) {
  return Object.fromEntries(entry.fields.map((f) => [f.key, f.value]));
}

export function statusOf(entry) {
  const status = fieldMap(entry).status;
  if (status) {
    if (!STATUS_LABELS[status]) throw new Error(`Unknown status "${status}" on "${entry.name}"`);
    return { key: status, ...STATUS_LABELS[status] };
  }
  return entry.statusMissing ? { key: 'none', ...STATUS_NOT_RECORDED } : null;
}

// Screens whose groups each open as their own page, matched on the screen title so a
// rename that keeps the word keeps the behaviour. Only long lists need it.
const GROUP_PAGE_SCREENS = [/\bfood\b/i];

export function hasGroupPages(section) {
  return section.subsections.length > 1 && GROUP_PAGE_SCREENS.some((pattern) => pattern.test(section.title));
}

// A group page's screen id sits under its section's: "halal-food-groceries/campus".
export function groupScreenId(section, subsection) {
  return `${section.id}/${subsection.id}`;
}

// The screen Back leads to: a group page's section, or home (null).
export function parentScreen(screenId) {
  return screenId?.includes('/') ? screenId.slice(0, screenId.indexOf('/')) : null;
}

// A group made of one note-and-link card needs no page: its card on the section
// screen opens the link itself, like the IUHK list.
export function directLinkEntry(subsection) {
  const entries = subsection.blocks.filter((b) => b.type === 'entry');
  const prose = subsection.blocks.some((b) => b.type === 'prose');
  return entries.length === 1 && !prose && isInfoCard(entries[0]) && entries[0].fields.some((f) => f.key === 'link') ? entries[0] : null;
}

export function isInfoCard(entry) {
  return entry.fields.length > 0 && entry.fields.every((f) => INFO_KEYS.includes(f.key));
}

// A status every row shares need not show above the group when the group's own note
// already says it ("Community-known halal kitchens, ..."): say a fact once.
export function noteSaysStatus(blocks, statusKey) {
  const label = STATUS_LABELS[statusKey]?.label.toLowerCase();
  return Boolean(label) && blocks.some((b) => b.type === 'prose' && b.kind === 'blockquote' && b.runs.map((r) => r.text).join('').toLowerCase().includes(label));
}

// Branches of one shop: rows next to each other named "ParknShop (near campus)",
// "ParknShop (Whampoa)" ... show as one "ParknShop" row that opens to list each branch
// and its map. Only when every branch has the same status and logo and nothing else
// but a link, so no difference between branches is ever hidden.
const BRANCH_NAME = /^(.+?) \((.+)\)$/;
const BRANCH_KEYS = new Set(['status', 'logo', 'link']);

export function branchChains(blocks) {
  const out = [];
  for (const block of blocks) {
    const match = block.type === 'entry' && !isInfoCard(block) && block.name.match(BRANCH_NAME);
    const fields = match ? fieldMap(block) : null;
    const plain = match && fields.link && block.fields.every((f) => BRANCH_KEYS.has(f.key));
    const last = out.at(-1);
    if (plain && last?.type === 'chain' && last.name === match[1] && last.status === fields.status && last.logo === fields.logo) {
      last.branches.push({ entry: block, label: match[2] });
    } else if (plain) {
      out.push({ type: 'chain', name: match[1], status: fields.status, logo: fields.logo, branches: [{ entry: block, label: match[2] }] });
    } else {
      out.push(block);
    }
  }
  // A "chain" of one is just its entry.
  return out.map((b) => (b.type === 'chain' && b.branches.length === 1 ? b.branches[0].entry : b));
}

// Facts that every row in a group has with the same value, so the screen can
// say them once above the rows instead of on each one.
export function sharedFacts(entries) {
  const rows = entries.filter((entry) => !isInfoCard(entry));
  if (rows.length < 2) return [];
  const [first, ...rest] = rows;
  return first.fields
    .filter((f) => !NEVER_SHARED.has(f.key))
    .filter((f) => rest.every((entry) => entry.fields.some((g) => g.key === f.key && g.value === f.value)))
    .map(({ key, value }) => ({ key, value }));
}

// Splits an entry into what a closed row shows and what opening it reveals.
export function rowParts(entry, shared = []) {
  const hidden = new Set(shared.map((f) => f.key));
  const fields = entry.fields.filter((f) => !hidden.has(f.key));
  for (const { key } of fields) {
    const placed = SUMMARY_KEYS.includes(key) || CHIP_KEYS.includes(key) || PRAYER_KEYS.includes(key) || SPECIAL_KEYS.includes(key) || FIELD_LABELS[key];
    if (!placed) throw new Error(`No place to show "${key}" on "${entry.name}" (content.md line ${entry.line})`);
  }

  const summary = SUMMARY_KEYS.flatMap((key) => fields.filter((f) => f.key === key).map((f) => f.value)).join(' · ');
  const chips = fields
    .filter((f) => CHIP_KEYS.includes(f.key))
    .flatMap(({ key, value }) => splitTags(value).map((text) => ({ key, text })));
  const facts = fields.filter((f) => FIELD_LABELS[f.key]).map((f) => ({ key: f.key, label: FIELD_LABELS[f.key], value: f.value }));
  const map = fieldMap(entry);
  // A link with its own label ("Live prayer times") is worth showing without tapping.
  const link = map.link ? { href: map.link, onRow: Boolean(map['link-label']), ...linkText(map.link, map['link-label']) } : null;
  const copyAddress = !link && map.address && !hidden.has('address') ? map.address : null;

  return {
    status: hidden.has('status') ? null : statusOf(entry),
    chips,
    warnings: fields.filter((f) => f.key === 'warning').map((f) => f.value),
    washrooms: map.washrooms ? parseWashrooms(map.washrooms) : null,
    // Shops share a logo but each row still shows it, so it is never lifted above the group.
    logo: map.logo ? { src: `photos/${map.logo}` } : null,
    photo: map.photo ? { src: `photos/${map.photo}`, alt: `Photo of ${entry.name}` } : null,
    summary,
    prayers: map.prayers || map.jummah ? { held: map.prayers ? splitTags(map.prayers) : [], jummah: map.jummah ? map.jummah === 'yes' : null } : null,
    facts,
    link,
    website: map.website || null,
    copyAddress,
    expandable: facts.length > 0 || Boolean(link && !link.onRow) || Boolean(copyAddress) || Boolean(map.photo),
  };
}

// Map previews: OpenStreetMap tiles saved in src/maps/tiles/ by
// scripts/make-map-previews.mjs, placed around the point so it sits in the middle.
export const MAP_PREVIEW = { zoom: 17, halfWidth: 340, halfHeight: 80, tile: 256 };

// Web Mercator: where a latitude and longitude fall, in pixels, on the world map at a zoom.
export function worldPixel(lat, lng, zoom) {
  const scale = 256 * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
}

// The tiles covering the preview, each with its offset from the point in pixels.
export function previewTiles(lat, lng, { zoom, halfWidth, halfHeight, tile } = MAP_PREVIEW) {
  const centre = worldPixel(lat, lng, zoom);
  const tiles = [];
  for (let x = Math.floor((centre.x - halfWidth) / tile); x <= Math.floor((centre.x + halfWidth) / tile); x++) {
    for (let y = Math.floor((centre.y - halfHeight) / tile); y <= Math.floor((centre.y + halfHeight) / tile); y++) {
      tiles.push({ z: zoom, x, y, left: Math.round((x * tile - centre.x) * 10) / 10, top: Math.round((y * tile - centre.y) * 10) / 10 });
    }
  }
  return tiles;
}

// The visible text of a link describes where it goes, judged from the URL
// itself. `link-label` from content.md always wins.
export function linkText(href, label) {
  const { hostname, pathname } = new URL(href);
  const host = hostname.replace(/^www\./, '');
  // Only a Google Maps address gets the map pin: play.google.com is not a map.
  const map = host === 'maps.app.goo.gl' || (/(^|\.)google\.com$/.test(host) && !host.startsWith('play.') && pathname.startsWith('/maps'));
  // WhatsApp group links carry the WhatsApp glyph, so students know the app it opens.
  const whatsapp = host === 'chat.whatsapp.com';
  if (label) return { text: label, host, map, whatsapp };
  if (map) return { text: 'Open in Google Maps', host, map, whatsapp };
  if (whatsapp) return { text: 'Join the WhatsApp group', host, map, whatsapp };
  if (host === 'play.google.com') return { text: 'Open in Google Play', host, map, whatsapp };
  if (pathname.toLowerCase().endsWith('.pdf')) return { text: 'Open the PDF', host, map, whatsapp };
  return { text: 'Visit the website', host, map, whatsapp };
}

// One home-menu button per published `#` section, in content.md order.
export function menuItems(doc) {
  return doc.sections
    .filter((s) => s.published)
    .map((s) => ({ id: s.id, title: s.title }));
}

// Every published entry with the section and subsection it sits in.
export function entryContexts(doc) {
  const out = [];
  for (const section of doc.sections) {
    if (!section.published) continue;
    for (const block of section.blocks) {
      if (block.type === 'entry') out.push({ entry: block, section, subsection: null });
    }
    for (const subsection of section.subsections) {
      for (const block of subsection.blocks) {
        if (block.type === 'entry') out.push({ entry: block, section, subsection });
      }
    }
  }
  return out;
}

// Page addresses: #/ is home, #/<screen> a screen, #/<screen>/<entry> an opened row.
// "#/section/entry", or "#/section/group/entry" when isScreen says "section/group" is
// a group page.
export function parseRoute(hash, isScreen = () => false) {
  const path = (hash ?? '').replace(/^#/, '');
  if (path === '' || path === '/') return { screen: null, entry: null };
  if (!path.startsWith('/')) return null;
  const parts = path.slice(1).split('/').filter(Boolean);
  const depth = parts.length > 1 && isScreen(`${parts[0]}/${parts[1]}`) ? 2 : 1;
  return { screen: parts.slice(0, depth).join('/'), entry: parts[depth] ?? null };
}

export function routeFor(screen, entry) {
  if (!screen) return '#/';
  return entry ? `#/${screen}/${entry}` : `#/${screen}`;
}

// Search matches what a student can read: headings, the name, field values and
// the status word. URLs and link text generated from URLs are left out.
export function searchText({ entry, section, subsection }) {
  const parts = [section.title, subsection?.title, entry.name, statusOf(entry)?.label];
  for (const { key, value } of entry.fields) {
    if (key === 'link' || key === 'status' || key === 'photo' || key === 'logo') continue;
    // The row reads "Jummah", so a search for "jummah" should find it.
    if (key === 'jummah') parts.push(value === 'yes' ? 'Jummah' : '');
    else parts.push(value);
  }
  return parts.filter(Boolean).map(normalize).join('\n');
}

// Case-insensitive, and forgiving about the dashes and quotes phones don't type:
// "Shop 729-733" finds "Shop 729–733".
export function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDate(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
