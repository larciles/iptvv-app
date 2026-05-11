// update-channels.js
// Actualiza www/channels.json filtrando playlists M3U publicas por CORS + 200 OK,
// y enriqueciendo con country + categories del API JSON de iptv-org.
// Uso: node update-channels.js
//
// Sin dependencias externas. Requiere Node 18+ (fetch nativo).

const fs = require('fs');
const path = require('path');

const SOURCES = [
  'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
  'https://iptv-org.github.io/iptv/categories/news.m3u',
  'https://iptv-org.github.io/iptv/categories/science.m3u',
  'https://iptv-org.github.io/iptv/categories/documentary.m3u',
  'https://iptv-org.github.io/iptv/categories/music.m3u',
  'https://iptv-org.github.io/iptv/categories/movies.m3u',
  'https://iptv-org.github.io/iptv/index.m3u',
];

// API JSON de iptv-org: id (=tvg-id), name, country, categories[], languages[], is_nsfw
const API_INDEX_URL = 'https://iptv-org.github.io/api/channels.json';

// Seeds: siempre se incluyen (NO pasan por CORS check). country opcional.
const SEEDS = [
  { name: 'NASA TV',             group: 'Science',  country: 'US', url: 'https://ntv1.akamaized.net/hls/live/2014075/NASA-NTV1-HLS/master.m3u8' },
  { name: 'DW Espanol',          group: 'News',     country: 'DE', url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/index.m3u8' },
  { name: 'DW English',          group: 'News',     country: 'DE', url: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8' },
  { name: 'France 24 Espanol',   group: 'News',     country: 'FR', url: 'https://static.france24.com/live/F24_ES_LO_HLS/live_web.m3u8' },
  { name: 'France 24 English',   group: 'News',     country: 'FR', url: 'https://static.france24.com/live/F24_EN_LO_HLS/live_web.m3u8' },
  { name: 'RT en Espanol',       group: 'News',     country: 'RU', url: 'https://rt-esp.rttv.com/live/rtesp/playlist.m3u8' },
  { name: 'TRT World',           group: 'News',     country: 'TR', url: 'https://tv-trtworld.medya.trt.com.tr/master.m3u8' },
  { name: 'Bloomberg',           group: 'News',     country: 'US', url: 'https://bloomberg.com/media-manifest/streams/us.m3u8' },
  { name: 'Mux Test (demo)',     group: 'Demo',     country: null, url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { name: 'Apple BipBop (demo)', group: 'Demo',     country: null, url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8' },
];

const MAX_PER_SOURCE_DEFAULT = 200;
const MAX_PER_SOURCE_OVERRIDE = {
  'https://iptv-org.github.io/iptv/index.m3u': 3000,
};
const CONCURRENCY = 50;
const TIMEOUT_MS = 5000;
const ORIGIN = 'http://localhost:5500';
const OUTPUT = path.join(__dirname, 'www', 'channels.json');

// Mapeo de categorias oficiales iptv-org (en ingles) a nombre canonical en espanol
const CANONICAL = {
  news: 'Noticias', sports: 'Deportes', music: 'Musica', movies: 'Cine',
  series: 'Series', kids: 'Ninos', animation: 'Animacion',
  documentary: 'Documentales', science: 'Ciencia', education: 'Educacion',
  culture: 'Cultura', religious: 'Religion', comedy: 'Comedia',
  entertainment: 'Entretenimiento', family: 'Familia',
  lifestyle: 'Estilo de vida', travel: 'Viajes', weather: 'Clima',
  cooking: 'Cocina', business: 'Negocios', auto: 'Autos', shop: 'Compras',
  relax: 'Relax', outdoor: 'Aire libre', classic: 'Clasico',
  general: 'General', legislative: 'Politica', public: 'Publico',
  xxx: 'Adultos',
};

// Fallback regex sobre name+group (para canales que NO estan en el API)
const REGEX_FALLBACK = [
  { rx: /news|noticias|info|cnn|bbc/i,                   cat: 'Noticias' },
  { rx: /sport|deport|futbol|football|espn/i,            cat: 'Deportes' },
  { rx: /music|musica|mtv|hits/i,                        cat: 'Musica' },
  { rx: /movie|cine|film|cinema/i,                       cat: 'Cine' },
  { rx: /kids|children|cartoon|disney|nick/i,            cat: 'Ninos' },
  { rx: /doc(umentary)?|discovery|history|nat\s?geo/i,   cat: 'Documentales' },
  { rx: /science|nasa|space/i,                           cat: 'Ciencia' },
  { rx: /religi|christian|gospel|catholic/i,             cat: 'Religion' },
  { rx: /comedy|comedia/i,                               cat: 'Comedia' },
  { rx: /demo|test/i,                                    cat: 'Demo' },
];

// Sub-generos overlay: si matchean por nombre, ganan como PRIMARIA
// (la oficial pasa a categories secundario).
const SUB_GENRES = [
  { rx: /terror|horror|miedo|scary/i,        cat: 'Terror' },
  { rx: /\baccion\b|\baction\b/i,            cat: 'Accion' },
  { rx: /romance|romantic|romantic/i,         cat: 'Romance' },
  { rx: /novela|telenovela/i,                 cat: 'Novelas' },
];

// Normaliza tvg-id quitando sufijo "@SD", "@HD", "@1080p", etc.
// iptv-org M3U: "123tv.de@SD" → API JSON: "123tv.de"
function normalizeTvgId(raw) {
  if (!raw) return '';
  return raw.split('@')[0];
}

function classify(name, group, tvgId, apiIndex) {
  const haystack = `${group || ''} ${name || ''}`;
  let primary = null;
  const allCats = new Set();
  const cleanId = normalizeTvgId(tvgId);

  // 1. Categorias oficiales via API (si tvg-id matchea)
  if (cleanId && apiIndex.has(cleanId)) {
    const ch = apiIndex.get(cleanId);
    for (const c of (ch.categories || [])) {
      const canon = CANONICAL[c] || null;
      if (canon) allCats.add(canon);
    }
    if (allCats.size > 0) {
      primary = [...allCats][0];
    }
  }

  // 1b. group-title del M3U puede traer categorias separadas por ";"
  // ej: "Entertainment;Family;General" -> agregamos todas a categories
  if (group) {
    for (const g of group.split(/[;,]/)) {
      const canon = CANONICAL[g.trim().toLowerCase()] || null;
      if (canon) {
        allCats.add(canon);
        if (!primary) primary = canon;
      }
    }
  }

  // 2. Fallback regex si no vino nada del API
  if (!primary) {
    for (const { rx, cat } of REGEX_FALLBACK) {
      if (rx.test(haystack)) {
        primary = cat;
        allCats.add(cat);
        break;
      }
    }
  }

  // 3. Sub-generos: si matchea, gana como primaria (la oficial queda secundaria)
  for (const { rx, cat } of SUB_GENRES) {
    if (rx.test(haystack)) {
      if (primary) allCats.add(primary); // demote la previa
      primary = cat;
      allCats.add(cat);
      break;
    }
  }

  if (!primary) primary = 'Otros';
  allCats.add(primary);

  return { primary, all: [...allCats] };
}

// Parser M3U minimo. Devuelve [{ name, group, url, tvgId }]
function parseM3U(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let pending = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      const groupMatch = line.match(/group-title="([^"]*)"/);
      const nameMatch = line.match(/,(.+)$/);
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      pending = {
        group: groupMatch ? groupMatch[1] : '',
        name: nameMatch ? nameMatch[1].trim() : '',
        tvgId: tvgIdMatch ? tvgIdMatch[1] : '',
      };
    } else if (line.startsWith('#')) {
      // ignorar otras directivas
    } else if (pending) {
      pending.url = line;
      out.push(pending);
      pending = null;
    }
  }
  return out;
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS * 4);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

async function fetchJSON(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS * 6); // API es ~7MB
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

async function checkStream(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { Origin: ORIGIN },
      redirect: 'follow',
    });
    if (!r.ok) return false;
    const acao = r.headers.get('access-control-allow-origin');
    if (!acao) return false;
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('mpegurl') && !ct.includes('m3u')) return false;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function pool(items, fn, n) {
  const results = new Array(items.length);
  let cursor = 0;
  let done = 0;
  const total = items.length;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= total) return;
      results[i] = await fn(items[i], i);
      done++;
      if (done % 25 === 0 || done === total) {
        process.stdout.write(`  progreso: ${done}/${total}\r`);
      }
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
  process.stdout.write('\n');
  return results;
}

(async () => {
  console.log('=== update-channels ===');

  // 0. Bajar API JSON de iptv-org y armar el index por tvg-id
  console.log('Bajando API JSON de iptv-org...');
  let apiIndex = new Map();
  try {
    const apiArr = await fetchJSON(API_INDEX_URL);
    for (const ch of apiArr) {
      if (ch && ch.id) apiIndex.set(ch.id, ch);
    }
    console.log(`API: ${apiIndex.size} canales con metadata`);
  } catch (e) {
    console.log(`API fallo: ${e.message}. Sigo con regex-only.`);
  }

  // 1. Bajar fuentes M3U
  const allCandidates = [];
  for (const src of SOURCES) {
    process.stdout.write(`Bajando ${src} ... `);
    try {
      const text = await fetchText(src);
      const parsed = parseM3U(text);
      const limit = MAX_PER_SOURCE_OVERRIDE[src] || MAX_PER_SOURCE_DEFAULT;
      const limited = parsed.slice(0, limit);
      console.log(`${parsed.length} entradas (uso ${limited.length})`);
      allCandidates.push(...limited);
    } catch (e) {
      console.log(`fallo: ${e.message}`);
    }
  }

  // 2. Dedup candidatos por URL (seeds van separados)
  const seedUrls = new Set(SEEDS.map(s => s.url));
  const byUrl = new Map();
  for (const c of allCandidates) {
    if (!c.url || !c.url.startsWith('http')) continue;
    if (seedUrls.has(c.url)) continue;
    if (!byUrl.has(c.url)) byUrl.set(c.url, c);
  }
  const candidates = [...byUrl.values()];
  console.log(`Total candidatos unicos (sin seeds): ${candidates.length}`);

  // 3. CORS check para los no-seeds
  console.log('Verificando streams (puede tardar varios minutos)...');
  const checked = await pool(candidates, async (c) => {
    const ok = await checkStream(c.url);
    return ok ? c : null;
  }, CONCURRENCY);

  // 4. Seeds incondicionales
  const passed = [...SEEDS, ...checked.filter(Boolean)];
  console.log(`Seeds incluidos sin check: ${SEEDS.length}`);

  // 5. Clasificar + enriquecer con country/categories
  const channels = passed.map(c => {
    const { primary, all } = classify(c.name, c.group, c.tvgId, apiIndex);
    // country: del seed si tiene, sino del API por tvg-id (normalizado)
    let country = c.country || null;
    if (!country && c.tvgId) {
      const cleanId = normalizeTvgId(c.tvgId);
      if (apiIndex.has(cleanId)) {
        country = apiIndex.get(cleanId).country || null;
      }
    }
    return {
      name: c.name || '(sin nombre)',
      url: c.url,
      category: primary,
      categories: all,
      country: country,
    };
  });

  // 6. Ordenar por categoria, luego por nombre
  channels.sort((a, b) => {
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    return a.name.localeCompare(b.name);
  });

  // 7. Escribir
  fs.writeFileSync(OUTPUT, JSON.stringify(channels, null, 2) + '\n', 'utf8');

  // 8. Resumen
  const byCat = channels.reduce((m, c) => (m[c.category] = (m[c.category] || 0) + 1, m), {});
  const withCountry = channels.filter(c => c.country).length;
  console.log(`\nResultado: ${passed.length}/${candidates.length + SEEDS.length} canales totales.`);
  console.log(`Con country definido: ${withCountry}/${channels.length} (${((withCountry/channels.length)*100).toFixed(0)}%)`);
  console.log('Por categoria:');
  for (const [cat, n] of Object.entries(byCat).sort((a,b) => b[1]-a[1])) {
    console.log(`  ${cat}: ${n}`);
  }
  console.log(`Escrito: ${OUTPUT}`);
})();
