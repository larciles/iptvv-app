const video = document.getElementById('video');
const playBtn = document.getElementById('playBtn');
const streamUrl = document.getElementById('streamUrl');
const status = document.getElementById('status');
const statsEl = document.getElementById('stats');
const channelsEl = document.getElementById('channels');
const searchEl = document.getElementById('search');

const FAV_KEY = 'iptvv:favorites';
let favorites = new Map(); // url -> {name, url, category}
let _lastChannels = [];
let _filterText = '';
let _currentUrl = null;

let hls = null;
let statsTimer = null;
let fragsLoaded = 0;
let bytesLoaded = 0;
let bufferingStart = 0;
let bufferingTotal = 0;

function setStatus(msg) {
  status.textContent = msg;
}

function fmtBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function fmtKbps(bps) {
  if (!bps) return '-';
  return Math.round(bps / 1000) + ' kbps';
}

function bufferAhead() {
  if (!video.buffered.length) return 0;
  const last = video.buffered.length - 1;
  return Math.max(0, video.buffered.end(last) - video.currentTime);
}

function updateStats() {
  if (!hls && !video.src) {
    statsEl.textContent = '';
    return;
  }
  const lvl = hls && hls.levels && hls.levels[hls.currentLevel];
  const w = video.videoWidth || 0;
  const h = video.videoHeight || 0;
  const q = video.getVideoPlaybackQuality && video.getVideoPlaybackQuality();
  const dropped = q ? q.droppedVideoFrames : 0;

  // Dimensiones DOM vs media: si DOM=0 pero media>0, el CSS oculta el video.
  const domW = video.clientWidth;
  const domH = video.clientHeight;

  statsEl.innerHTML = [
    'Bitrate: <b>' + fmtKbps(lvl ? lvl.bitrate : 0) + '</b>',
    'Res media: <b>' + w + 'x' + h + '</b>',
    'Caja DOM: <b>' + domW + 'x' + domH + '</b>',
    'Buffer: <b>' + bufferAhead().toFixed(1) + 's</b>',
    'Frags: <b>' + fragsLoaded + '</b>',
    'Bytes: <b>' + fmtBytes(bytesLoaded) + '</b>',
    'Buffering total: <b>' + (bufferingTotal / 1000).toFixed(1) + 's</b>',
    'Dropped: <b>' + dropped + '</b>',
  ].join(' &nbsp;|&nbsp; ');
}

function resetStats() {
  fragsLoaded = 0;
  bytesLoaded = 0;
  bufferingStart = 0;
  bufferingTotal = 0;
  if (statsTimer) {
    clearInterval(statsTimer);
    statsTimer = null;
  }
  statsEl.textContent = '';
}

// Flag: true SOLO si el user mute con la tecla M. Si esto es false y algo
// externo mutea (hls.js, autoplay policy, change de track), el listener
// volumechange revierte el mute.
let _userWantsMuted = false;

function tryPlay() {
  const p = video.play();
  if (!p || typeof p.catch !== 'function') return;
  p.catch(err => {
    console.warn('play() rechazado:', err);
    setStatus('Play rechazado: ' + err.message + ' (Apreta OK en el canal de nuevo)');
    // NO mutear automaticamente. Si autoplay-with-sound fue bloqueado, mejor
    // que el user reintente con un user-gesture nuevo (OK en el canal) en
    // lugar de empezar muted y arrastrar ese estado.
  });
}

function toggleMute() {
  _userWantsMuted = !video.muted;
  video.muted = _userWantsMuted;
  setStatus('Audio: ' + (video.muted ? 'MUTED (M para activar)' : 'ON'));
}

// Watchdog: si algo externo mutea el video sin que el user lo haya pedido,
// des-mutearlo automaticamente. Pasa con hls.js cambiando de audio track,
// con algun fallback interno, o con streams que declaran "muted" por default.
video.addEventListener('volumechange', () => {
  if (video.muted && !_userWantsMuted) {
    video.muted = false;
  }
});

function play(url) {
  if (!url) {
    setStatus('URL vacia');
    return;
  }

  if (hls) {
    hls.destroy();
    hls = null;
  }
  resetStats();
  _currentUrl = url;

  // Reset audio: cada canal arranca con sonido activo a volumen full.
  // El watchdog volumechange se encarga de revertir cualquier mute externo
  // posterior. El user puede pedir mute con M (setea _userWantsMuted).
  _userWantsMuted = false;
  video.muted = false;
  video.volume = 1.0;

  setStatus('Cargando manifest...');

  if (Hls.isSupported()) {

    hls = new Hls();
    hls.loadSource(url);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_LOADING, () => setStatus('Cargando manifest...'));
    hls.on(Hls.Events.MANIFEST_LOADED,  () => setStatus('Manifest descargado, parseando...'));
    hls.on(Hls.Events.MANIFEST_PARSED,  () => {
      setStatus('Manifest OK, conectando con servidor de segmentos...');
      tryPlay();
    });

    hls.on(Hls.Events.FRAG_LOADING, () => {
      // primer fragmento marca el inicio del download
    });
    hls.on(Hls.Events.FRAG_LOADED, (e, data) => {
      fragsLoaded++;
      const t = data.frag && data.frag.stats && data.frag.stats.total;
      if (t) bytesLoaded += t;
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, (e, data) => {
      const lvl = hls.levels[data.level];
      if (lvl) {
        setStatus('Cambio a ' + (lvl.height || '?') + 'p / ' + fmtKbps(lvl.bitrate));
      }
    });

    hls.on(Hls.Events.ERROR, (e, data) => {
      console.error('HLS Error:', data);
      const fatal = data.fatal ? ' [FATAL]' : '';
      setStatus('HLS error' + fatal + ': ' + data.type + ' / ' + data.details);
    });

    statsTimer = setInterval(updateStats, 500);

  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {

    video.src = url;
    video.addEventListener('loadedmetadata', () => {
      setStatus('Manifest cargado (Safari nativo)');
      tryPlay();
    }, { once: true });
    statsTimer = setInterval(updateStats, 500);

  } else {
    setStatus('HLS no soportado en este navegador');
  }
}

// Eventos del <video> para distinguir buffering real de "ya conecte el manifest"
video.addEventListener('waiting', () => {
  setStatus('Buffering...');
  if (!bufferingStart) bufferingStart = Date.now();
});
video.addEventListener('playing', () => {
  setStatus('Reproduciendo');
  if (bufferingStart) {
    bufferingTotal += Date.now() - bufferingStart;
    bufferingStart = 0;
  }
});
video.addEventListener('pause',   () => setStatus('Pausado'));
video.addEventListener('stalled', () => setStatus('Stalled (sin datos del servidor)'));
video.addEventListener('error',   () => setStatus('Error en el elemento <video>'));

playBtn.addEventListener('click', () => {
  play(streamUrl.value.trim());
});

// ======= Favoritos =======

function loadFavorites() {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    arr.forEach(ch => favorites.set(ch.url, ch));
  } catch (e) {
    console.warn('Favoritos: localStorage corrupto, ignoro', e);
  }
}

function saveFavorites() {
  localStorage.setItem(FAV_KEY, JSON.stringify([...favorites.values()]));
}

function toggleFavorite(ch) {
  // Recordar si el foco estaba en el boton estrella (asi volvemos a la
  // estrella, no al cuerpo del canal, despues del re-render)
  const wasOnFavBtn = document.activeElement &&
                      document.activeElement.classList.contains('fav-btn');

  if (favorites.has(ch.url)) {
    favorites.delete(ch.url);
  } else {
    favorites.set(ch.url, { name: ch.name, url: ch.url, category: ch.category });
  }
  saveFavorites();
  renderChannels(_lastChannels);

  // El canal puede aparecer 2 veces: en seccion "Favoritos" arriba y en su
  // categoria original. Queremos volver al de la categoria (donde el user
  // realmente estaba), no al de la seccion Favoritos.
  const matches = Array.from(channelsEl.querySelectorAll('li[tabindex="0"]'))
    .filter(li => li.dataset.url === ch.url);
  const target = matches[matches.length - 1]; // el ultimo = categoria original

  if (target) {
    if (wasOnFavBtn) {
      const fav = target.querySelector('.fav-btn');
      if (fav) fav.focus();
      else target.focus();
    } else {
      target.focus();
    }
    target.scrollIntoView({ block: 'center' });
  }
}

// ======= Render =======

function makeChannelLi(ch, opts) {
  opts = opts || {};
  const li = document.createElement('li');
  li.title = ch.url;
  li.tabIndex = 0; // navegable con D-pad / Tab
  li.dataset.url = ch.url;
  li.dataset.name = ch.name;

  // Chip de pais (codigo ISO 2 letras) si esta disponible
  if (ch.country) {
    const flag = document.createElement('span');
    flag.className = 'ch-country';
    flag.textContent = ch.country;
    li.appendChild(flag);
  }

  const nameSpan = document.createElement('span');
  nameSpan.className = 'ch-name';
  nameSpan.textContent = ch.name;
  li.appendChild(nameSpan);

  const isFav = favorites.has(ch.url);
  const favBtn = document.createElement('button');
  favBtn.className = 'fav-btn' + (isFav ? ' active' : '');
  favBtn.textContent = isFav ? '★' : '☆';
  favBtn.title = isFav ? 'Quitar de favoritos' : 'Agregar a favoritos';
  favBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavorite(ch);
  });
  li.appendChild(favBtn);

  li.addEventListener('click', () => {
    // Segundo OK sobre el canal que ya esta reproduciendo => fullscreen
    if (_currentUrl === ch.url && !document.fullscreenElement) {
      enterFullscreen();
      return;
    }
    channelsEl.querySelectorAll('li').forEach(x => x.classList.remove('active'));
    li.classList.add('active');
    play(ch.url);
  });

  return li;
}

function enterFullscreen() {
  const target = video;
  const req = target.requestFullscreen
           || target.webkitRequestFullscreen
           || target.webkitEnterFullscreen;
  if (req) {
    try { req.call(target); } catch (e) { console.warn('fullscreen fallo:', e); }
  }
}

function exitFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      try { exit.call(document); } catch (e) { console.warn('exit fs fallo:', e); }
    }
  }
}

// Hook que llama MainActivity.java cuando el user aprieta Back en el remote.
// Si devolvemos true, Android no cierra la app.
window.__onBackPressed = function () {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    exitFullscreen();
    return true;
  }
  // Si hay filtro activo, primer Back lo vacia
  if (_filterText) {
    searchEl.value = '';
    _filterText = '';
    renderChannels(_lastChannels);
    return true;
  }
  // Si no hay nada para "deshacer", dejar que Android cierre la app
  return false;
};

function addCategoryHeader(label, isFavorites) {
  const header = document.createElement('li');
  header.textContent = label;
  header.className = 'cat-header' + (isFavorites ? ' favorites-header' : '');
  channelsEl.appendChild(header);
}

function matchesFilter(ch) {
  if (!_filterText) return true;
  const q = _filterText.toLowerCase();
  if ((ch.name || '').toLowerCase().includes(q)) return true;
  if ((ch.category || '').toLowerCase().includes(q)) return true;
  if ((ch.country || '').toLowerCase().includes(q)) return true;
  // Tambien matchear contra cualquiera de las categorias secundarias
  if (ch.categories && ch.categories.some(c => (c || '').toLowerCase().includes(q))) return true;
  return false;
}

function renderChannels(channels) {
  _lastChannels = channels;
  channelsEl.innerHTML = '';

  // 1. Seccion Favoritos arriba (filtrados igual que el resto)
  if (favorites.size > 0) {
    const favList = [...favorites.values()]
      .filter(matchesFilter)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (favList.length > 0) {
      addCategoryHeader('★ Favoritos (' + favList.length + ')', true);
      favList.forEach(ch => channelsEl.appendChild(makeChannelLi(ch)));
    }
  }

  // 2. Categorias normales (filtradas)
  const groups = {};
  channels.filter(matchesFilter).forEach(ch => {
    (groups[ch.category] = groups[ch.category] || []).push(ch);
  });
  Object.keys(groups).sort().forEach(cat => {
    addCategoryHeader(cat + ' (' + groups[cat].length + ')', false);
    groups[cat].forEach(ch => channelsEl.appendChild(makeChannelLi(ch)));
  });

  if (channelsEl.children.length === 0) {
    const empty = document.createElement('li');
    empty.textContent = 'Sin resultados';
    empty.className = 'cat-header';
    channelsEl.appendChild(empty);
  }
}

// Filtro live
searchEl.addEventListener('input', () => {
  _filterText = searchEl.value.trim();
  renderChannels(_lastChannels);
});

// ======= Bootstrap =======

loadFavorites();

fetch('channels.json')
  .then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  })
  .then(channels => {
    renderChannels(channels);
    setStatus('Canales cargados (' + channels.length + '). Use flechas + OK para navegar.');
    // Enfocar el primer canal navegable para que el D-pad funcione desde el inicio
    const first = channelsEl.querySelector('li[tabindex="0"]');
    if (first) first.focus();
  })
  .catch(err => {
    setStatus('No se pudo cargar channels.json: ' + err.message);
    console.error(err);
  });

// ======= Navegacion con D-pad / teclado (Fire TV remote, flechas, etc.) =======

function getFocusableChannels() {
  return Array.from(channelsEl.querySelectorAll('li[tabindex="0"]'));
}

function moveFocus(delta) {
  const items = getFocusableChannels();
  if (!items.length) return;
  const current = document.activeElement;
  let idx = items.indexOf(current);
  if (idx === -1) {
    // foco fuera del sidebar: agarrar el primero
    items[0].focus();
    items[0].scrollIntoView({ block: 'nearest' });
    return;
  }
  idx = Math.max(0, Math.min(items.length - 1, idx + delta));
  items[idx].focus();
  items[idx].scrollIntoView({ block: 'nearest' });
}

const NAV_KEYS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter'];
const BACK_KEYS = ['Escape', 'GoBack', 'BrowserBack', 'Backspace'];

document.addEventListener('keydown', (e) => {
  const active = document.activeElement;

  // Back / Escape: si estamos en fullscreen, salimos
  if (BACK_KEYS.includes(e.key)) {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      exitFullscreen();
      e.preventDefault();
      return;
    }
    // Si esta en el search con texto, primer Back vacia el filtro
    if (active === searchEl && _filterText) {
      searchEl.value = '';
      _filterText = '';
      renderChannels(_lastChannels);
      e.preventDefault();
      return;
    }
  }

  // Search input: D-pad ↓ baja al primer canal
  if (active === searchEl) {
    if (e.key === 'ArrowDown') {
      const first = channelsEl.querySelector('li[tabindex="0"]');
      if (first) {
        first.focus();
        first.scrollIntoView({ block: 'nearest' });
        e.preventDefault();
      }
    }
    return;
  }

  // Otros inputs (URL manual): no interceptar
  if (active && active.tagName === 'INPUT') return;

  // M = toggle mute (atajo independiente)
  if (e.key === 'm' || e.key === 'M') {
    toggleMute();
    e.preventDefault();
    return;
  }

  if (!NAV_KEYS.includes(e.key)) return;
  e.preventDefault();

  const inSidebarLi = active && active.matches && active.matches('#channels li[tabindex="0"]');
  const inFavBtn = active && active.classList && active.classList.contains('fav-btn');
  const items = getFocusableChannels();

  // ArrowUp desde el primer canal => focus al search
  if (e.key === 'ArrowUp' && inSidebarLi && items[0] === active) {
    searchEl.focus();
    return;
  }

  // Foco perdido: traerlo al primer canal
  if (!inSidebarLi && !inFavBtn) {
    if (items[0]) {
      items[0].focus();
      items[0].scrollIntoView({ block: 'nearest' });
    }
    return;
  }

  if (e.key === 'ArrowDown') {
    if (inFavBtn) active.closest('li').focus();
    moveFocus(1);
  } else if (e.key === 'ArrowUp') {
    if (inFavBtn) active.closest('li').focus();
    moveFocus(-1);
  } else if (e.key === 'ArrowRight') {
    if (inSidebarLi) {
      const fav = active.querySelector('.fav-btn');
      if (fav) fav.focus();
    }
  } else if (e.key === 'ArrowLeft') {
    if (inFavBtn) {
      active.closest('li').focus();
    }
  } else if (e.key === 'Enter') {
    if (inSidebarLi || inFavBtn) {
      active.click();
    }
  }
});
