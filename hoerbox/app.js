'use strict';
/* Hörbox als Web-App. Vorbild: die Android-App (../app). Spielt über das Spotify Web Playback SDK. */

const CLIENT_ID = '007e36a19ad84efe9b61b68cb113bff8';
const REDIRECT_URI = location.origin + location.pathname.replace(/index\.html$/, ''); // muss so im Spotify Dashboard stehen
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state';
const MARKET = 'DE';
const CATALOG_MAX_AGE = 72 * 3600 * 1000;
const EXCLUDED = ['Hörprobe', 'Leseprobe', 'Teaser', 'Trailer', 'Hörbuchauszug'];

const $ = id => document.getElementById(id);
const store = {
  get(key, fallback = null) { try { const v = localStorage.getItem('hb:' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('hb:' + key, JSON.stringify(value)); } catch (e) { console.warn('Speicher voll', e); } },
  del(key) { localStorage.removeItem('hb:' + key); },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ICONS = {
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
  lock: 'M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM9 6a3 3 0 0 1 6 0v2H9z',
  play: 'M8 5v14l11-7z', pause: 'M6 19h4V5H6zm8-14v14h4V5z',
  prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z', next: 'M6 18l8.5-6L6 6zM16 6v12h2V6z',
  back15: 'M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z',
};
const icon = name => `<svg viewBox="0 0 24 24"><path d="${ICONS[name]}"/></svg>`;
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

/* ---------- Anmeldung (PKCE, ohne Server) ---------- */
let access = null, expiry = 0, refreshing = null, authMessage = '';
const loggedIn = () => !!store.get('refresh');
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function login() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(64)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  store.set('verifier', verifier);
  store.set('state', state);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.assign('https://accounts.spotify.com/authorize?' + new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI, scope: SCOPES, state,
    code_challenge_method: 'S256', code_challenge: challenge,
  }));
}

async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams({ client_id: CLIENT_ID, ...params }) });
  if (!res.ok) {
    if (res.status === 400 && params.grant_type === 'refresh_token') logout(); // abgelaufen → neu anmelden
    throw new Error('Spotify-Anmeldung: Fehler ' + res.status);
  }
  const json = await res.json();
  access = json.access_token;
  expiry = Date.now() + json.expires_in * 1000;
  if (json.refresh_token) store.set('refresh', json.refresh_token);
}

async function token() {
  if (access && Date.now() < expiry - 60000) return access;
  const refresh = store.get('refresh');
  if (!refresh) throw new Error('Nicht bei Spotify angemeldet.');
  refreshing = refreshing || tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh }).finally(() => refreshing = null);
  await refreshing;
  return access;
}

function logout() { store.del('refresh'); access = null; }

async function handleRedirect() {
  const query = new URLSearchParams(location.search);
  if (!query.has('code') && !query.has('error')) return;
  history.replaceState(null, '', location.pathname);
  if (!query.has('code') || query.get('state') !== store.get('state')) { authMessage = 'Anmeldung abgebrochen.'; return; }
  try {
    await tokenRequest({ grant_type: 'authorization_code', code: query.get('code'), redirect_uri: REDIRECT_URI, code_verifier: store.get('verifier', '') });
  } catch (e) { authMessage = e.message; }
}

async function api(path, options = {}, retry = true) {
  const res = await fetch('https://api.spotify.com/v1' + path, {
    method: options.method || 'GET',
    headers: { Authorization: 'Bearer ' + await token() },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (res.status === 429) {
    const wait = Number(res.headers.get('Retry-After')) || 60;
    if (!retry || wait > 10) throw Object.assign(new Error(`Spotify bremst gerade die Abfragen (noch ca. ${Math.max(1, Math.round(wait / 60))} Min.).`), { wait });
    await sleep(wait * 1000 + 500);
    return api(path, options, false);
  }
  if (!res.ok) throw Object.assign(new Error(`Spotify-Fehler ${res.status}`), { status: res.status });
  const text = await res.text();
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

/* ---------- Hörspiele ---------- */
let seriesConfig = [], catalog = {}, series = [], albums = new Map(), syncing = '', libraryError = '';

const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const containsWord = (text, word) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(word)}($|[^\\p{L}\\p{N}])`, 'iu').test(text);
const normalized = name => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

async function loadLibrary() {
  const [config, seed] = await Promise.all(['serien.json', 'katalog.json'].map(f => fetch(f, { cache: 'no-cache' }).then(r => r.json())));
  seriesConfig = config;
  catalog = store.get('katalog', {});
  for (const [name, s] of Object.entries(seed.catalog)) if (!catalog[name]?.albums?.length) catalog[name] = s;
  publish();
}

function publish() {
  albums = new Map();
  series = seriesConfig.map(c => ({ name: c.name, albums: catalog[c.name]?.albums || [] })).filter(s => s.albums.length);
  for (const s of series) for (const a of s.albums) albums.set(a.id, a);
}

async function sync(force = false) {
  if (syncing || !loggedIn() || Date.now() < store.get('blockedUntil', 0)) return;
  syncing = 'Serien';
  libraryError = '';
  try {
    for (const s of seriesConfig) {
      const cache = catalog[s.name] || (catalog[s.name] = { fetched: 0, total: -1, albums: [] });
      if (!force && Date.now() - cache.fetched < CATALOG_MAX_AGE) continue;
      syncing = s.name;
      showParents();
      await loadSeries(s, cache, force);
      publish();
      store.set('katalog', catalog);
      render();
    }
    store.set('lastSync', Date.now());
  } catch (e) {
    if (e.wait) store.set('blockedUntil', Date.now() + e.wait * 1000);
    libraryError = e.message; // offline o.ä.: die gespeicherte Liste bleibt
  } finally {
    syncing = '';
    showParents();
  }
}

async function loadSeries(s, cache, force) {
  const found = new Map();
  let total = 0;
  for (const [index, artist] of s.artistIDs.entries()) {
    for (let offset = 0; ; offset += 10) {
      await sleep(600);
      const page = await api(`/artists/${artist}/albums?include_groups=album,single,compilation&market=${MARKET}&limit=10&offset=${offset}`);
      if (offset === 0) {
        total += page.total;
        // gleiche Anzahl wie beim letzten Mal: nichts Neues, Rest sparen
        if (!force && s.artistIDs.length === 1 && index === 0 && page.total === cache.total && cache.albums.length) { cache.fetched = Date.now(); return; }
      }
      for (const a of page.items) {
        if ([...EXCLUDED, ...(s.titleMustNotContain || [])].some(w => containsWord(a.name, w))) continue;
        if (s.titleMustContain && !containsWord(a.name, s.titleMustContain)) continue;
        const key = normalized(a.name);
        if (!found.has(key)) found.set(key, { id: a.id, name: a.name, artist: s.name, series: s.name, image: a.images?.[0]?.url || '' });
      }
      if (!page.items.length || offset + 10 >= page.total) break;
    }
  }
  if (found.size) { cache.albums = [...found.values()]; cache.total = total; } // leere Antwort ersetzt nichts
  cache.fetched = Date.now();
}

/** Kapitel eines Albums; einmal geholt, dauerhaft gespeichert */
async function loadTracks(album) {
  const saved = store.get('tr:' + album.id);
  if (saved) return saved;
  const result = [];
  while (result.length < 500) {
    const page = await api(`/albums/${album.id}/tracks?market=${MARKET}&limit=50&offset=${result.length}`);
    result.push(...page.items.map(t => ({ uri: t.uri, name: t.name })));
    if (!page.items.length || !page.next) break;
  }
  if (result.length) store.set('tr:' + album.id, result);
  return result;
}

/* ---------- Wiedergabe ---------- */
const P = {
  current: store.get('current'), paused: true, loading: false, tracks: [], index: 0, position: 0, duration: 0,
  finished: new Set(store.get('finished', [])), error: '',
};
let sdk = null, deviceId = null, deviceWaiters = [];
let owning = false, started = false, switchingUntil = 0, stateTime = Date.now(), playRun = 0;
const uriOf = album => 'spotify:album:' + album.id;
const currentAlbum = () => albums.get(P.current);

function createPlayer() {
  if (sdk || !window.Spotify || !loggedIn()) return;
  sdk = new Spotify.Player({ name: 'Hörbox', getOAuthToken: cb => token().then(cb).catch(e => { P.error = e.message; }), volume: 1 });
  sdk.addListener('ready', ({ device_id }) => { deviceId = device_id; deviceWaiters.splice(0).forEach(f => f(device_id)); });
  sdk.addListener('not_ready', () => { deviceId = null; });
  sdk.addListener('player_state_changed', onState);
  sdk.addListener('autoplay_failed', () => { P.loading = false; P.paused = true; render(); });
  for (const type of ['initialization_error', 'authentication_error', 'account_error', 'playback_error']) {
    sdk.addListener(type, ({ message }) => {
      P.error = `${type}: ${message}`;
      if (type !== 'playback_error') { P.loading = false; showSleep(true); }
    });
  }
  sdk.connect();
}
window.onSpotifyWebPlaybackSDKReady = createPlayer;

function device() {
  createPlayer();
  if (deviceId) return Promise.resolve(deviceId);
  sdk?.connect();
  return new Promise(resolve => { deviceWaiters.push(resolve); setTimeout(() => resolve(deviceId), 10000); });
}

function tap(id) {
  if (id === P.current && owning) toggle();
  else play(albums.get(id));
}

async function play(album, fromStart = false) {
  if (!album) return;
  if (!loggedIn()) return showSleep(true, 'Nicht bei Spotify angemeldet.');
  sdk?.activateElement(); // iPhone: Ton muss direkt beim Antippen freigegeben werden
  save();
  const run = ++playRun;
  owning = false;
  sdk?.pause(); // das bisherige Hörspiel sofort anhalten
  P.current = album.id;
  store.set('current', album.id);
  if (fromStart || P.finished.has(album.id)) { store.del('p:' + album.id); setFinished(album.id, false); }
  Object.assign(P, { loading: true, paused: true, tracks: [], index: 0, position: 0, duration: 0, error: '' });
  render();
  try {
    let tracks = [];
    try { tracks = await loadTracks(album); } catch (e) { P.error = e.message; } // ohne Kapitelliste trotzdem abspielen
    const id = await device();
    if (run !== playRun) return;
    if (!id) throw new Error(P.error || 'Der Spotify-Player startet nicht.');
    const saved = store.get('p:' + album.id);
    const byUri = saved ? tracks.findIndex(t => t.uri === saved.track) : -1;
    P.tracks = tracks;
    P.index = byUri >= 0 ? byUri : saved?.index || 0;
    P.position = saved?.position > 3000 ? saved.position : 0;
    owning = true;
    started = false;
    switchingUntil = Date.now() + 6000;
    const body = { context_uri: uriOf(album), offset: { position: P.index }, position_ms: Math.round(P.position) };
    try {
      await api('/me/player/play?device_id=' + id, { method: 'PUT', body });
    } catch (e) {
      if (e.status !== 404) throw e; // Gerät bei Spotify noch nicht angekommen: einmal nachfassen
      await sleep(1500);
      await api('/me/player/play?device_id=' + id, { method: 'PUT', body });
    }
    api('/me/player/repeat?state=off&device_id=' + id, { method: 'PUT' }).catch(() => {});
    verify(run, album, id, body);
    setTimeout(() => { if (run === playRun && P.loading) { P.loading = false; render(); } }, 8000);
  } catch (e) {
    if (run !== playRun) return;
    owning = false;
    P.loading = false;
    showSleep(true, e.message);
  }
  render();
}

/** Spielt wirklich das Angetippte? Sonst die Kapitel einzeln schicken, dann Bescheid sagen. */
async function verify(run, album, id, body) {
  const playsIt = async () => {
    await sleep(4000);
    if (run !== playRun || !sdk) return true; // inzwischen etwas anderes angetippt
    const state = await sdk.getCurrentState();
    const track = state?.track_window?.current_track;
    return !!track && (track.album?.uri === uriOf(album) || state.context?.uri === uriOf(album) ||
      P.tracks.some(t => t.uri === track.uri || t.uri === track.linked_from?.uri));
  };
  try {
    if (await playsIt()) return;
    if (P.tracks.length) {
      switchingUntil = Date.now() + 6000;
      const { context_uri, ...rest } = body;
      await api('/me/player/play?device_id=' + id, { method: 'PUT', body: { ...rest, uris: P.tracks.slice(0, 100).map(t => t.uri) } });
      if (await playsIt()) return;
    }
    throw new Error('Spotify startet dieses Hörspiel nicht.');
  } catch (e) {
    if (run !== playRun) return;
    owning = false;
    P.loading = false;
    P.paused = true;
    sdk?.pause();
    showSleep(true, `${e.message} (${album.name})`);
  }
}

function onState(state) {
  const album = currentAlbum();
  const track = state?.track_window?.current_track;
  if (!album) return;
  if (!track) { if (Date.now() > switchingUntil) { owning = false; P.paused = true; render(); } return; }
  const now = Date.now();
  const sameAlbum = track.album?.uri === uriOf(album) || state.context?.uri === uriOf(album);
  let found = P.tracks.findIndex(t => t.uri === track.uri || t.uri === track.linked_from?.uri);
  if (found < 0 && sameAlbum) found = P.tracks.findIndex(t => t.name === track.name);
  if (!sameAlbum && found < 0) {
    if (!owning || now < switchingUntil) return;
    // nach dem letzten Kapitel spielt Spotify sonst fremde Sachen weiter
    if (wasAtEnd()) { sdk.pause(); markFinished(album.id); }
    owning = false;
    P.paused = true;
    return render();
  }
  if (!owning) { if (state.paused) return; owning = true; }
  const index = found >= 0 ? found : P.index;
  // am Ende springt Spotify an den Anfang und pausiert
  if (state.paused && P.tracks.length && wasAtEnd() && ((index === 0 && state.position < 1500) || state.position >= state.duration - 1500)) {
    markFinished(album.id);
    owning = false;
    P.paused = true;
    return render();
  }
  if (P.loading && state.paused) return;
  const changed = P.paused !== state.paused || P.loading;
  Object.assign(P, { loading: false, index, duration: state.duration, position: state.position, paused: state.paused });
  stateTime = now;
  if (!state.paused) { started = true; if (P.finished.has(album.id)) setFinished(album.id, false); }
  save();
  if (changed) render(); else renderProgress();
}

function wasAtEnd() {
  if ((P.tracks.length && P.index !== P.tracks.length - 1) || P.duration <= 0) return false;
  return P.position + (P.paused ? 0 : Date.now() - stateTime) >= P.duration - 9000;
}

function save() {
  if (!P.current || !owning || !started || P.finished.has(P.current) || P.duration <= 0) return;
  store.set('p:' + P.current, { index: P.index, track: P.tracks[P.index]?.uri || '', position: P.position });
}

function setFinished(id, value) {
  value ? P.finished.add(id) : P.finished.delete(id);
  store.set('finished', [...P.finished]);
}
function markFinished(id) { store.del('p:' + id); setFinished(id, true); }

function toggle() {
  if (!currentAlbum()) return;
  if (!owning || !sdk || !deviceId) return play(currentAlbum());
  sdk.activateElement();
  P.paused ? sdk.resume() : sdk.pause();
}
const next = () => { if (owning && (!P.tracks.length || P.index < P.tracks.length - 1)) sdk.nextTrack(); };
const previous = () => { if (owning) (P.position > 5000 || P.index === 0) ? sdk.seek(0) : sdk.previousTrack(); };
const back15 = () => { if (owning) sdk.seek(Math.max(0, Math.round(P.position - 15000))); };

let ticks = 0;
setInterval(() => {
  if (owning && !P.paused) { P.position = Math.min(P.duration, P.position + Date.now() - stateTime); renderProgress(); }
  stateTime = Date.now();
  if (++ticks % 4 === 0 && owning && sdk) sdk.getCurrentState().then(s => { if (s) onState(s); });
}, 1000);
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

/* ---------- Oberfläche ---------- */
let open = null, homeScroll = 0;
const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
const sorted = list => [...list].sort((a, b) => (P.finished.has(a.id) - P.finished.has(b.id)) || collator.compare(a.name, b.name));
const allDone = s => s.albums.every(a => P.finished.has(a.id));
let gridKey = '';

function cover(album) { const img = el('img'); img.loading = 'lazy'; img.alt = ''; img.src = album.image; return img; }

function tile(name, covers, { current, done, count, onTap }) {
  const item = el('button', 'item' + (current ? ' current' : '') + (done ? ' done' : ''));
  const box = el('div', 'tile');
  const imgs = el('div', 'covers' + (covers.length >= 4 ? ' four' : ''));
  (covers.length >= 4 ? covers.slice(0, 4) : covers.slice(0, 1)).forEach(a => imgs.append(cover(a)));
  box.append(imgs);
  if (count) box.append(el('span', 'badge count', count));
  if (done && !current) box.append(el('span', 'badge check', '✓'));
  item.append(box, el('div', 'name', name));
  item.onclick = onTap;
  return item;
}

function render() {
  const shown = series.find(s => s.name === open);
  $('title').textContent = shown ? shown.name : 'Hörbox';
  $('back').classList.toggle('off', !shown);
  $('banner').hidden = loggedIn();
  $('banner').textContent = 'Mama oder Papa: Schloss oben rechts gedrückt halten und bei Spotify anmelden';
  // Kacheln nur neu bauen, wenn sich etwas Sichtbares geändert hat
  const key = JSON.stringify([open, P.current, [...P.finished], series.map(s => s.albums.length)]);
  if (key !== gridKey) {
    gridKey = key;
    const grid = $('grid'), top = $('scroll').scrollTop;
    grid.textContent = '';
    if (!series.length) grid.append(el('div', 'empty', 'Noch keine Hörspiele'));
    else if (shown) for (const a of sorted(shown.albums)) {
      grid.append(tile(a.name, [a], { current: a.id === P.current, done: P.finished.has(a.id), onTap: () => tap(a.id) }));
    } else for (const s of [...series].sort((a, b) => allDone(a) - allDone(b))) {
      const single = s.albums.length === 1;
      grid.append(tile(s.name, sorted(s.albums), {
        current: s.albums.some(a => a.id === P.current), done: allDone(s), count: single ? 0 : s.albums.length,
        onTap: () => single ? tap(s.albums[0].id) : openSeries(s.name),
      }));
    }
    $('scroll').scrollTop = top;
  }
  const album = currentAlbum();
  $('player').hidden = !album;
  if (album) {
    if ($('pcover').getAttribute('src') !== album.image) $('pcover').src = album.image;
    $('pname').textContent = album.name;
    $('toggle').innerHTML = icon(P.paused ? 'play' : 'pause');
    $('toggle').classList.toggle('loading', P.loading);
    renderProgress();
  }
}

function renderProgress() {
  $('bar').firstElementChild.style.width = (P.duration > 0 ? Math.min(100, P.position / P.duration * 100) : 0) + '%';
  $('chapter').textContent = P.tracks.length > 1 ? `Kapitel ${P.index + 1} von ${P.tracks.length}` : '';
}

function openSeries(name) { homeScroll = $('scroll').scrollTop; open = name; gridKey = ''; render(); $('scroll').scrollTop = 0; }
function closeSeries() { open = null; gridKey = ''; render(); $('scroll').scrollTop = homeScroll; }

function showSleep(show, message) {
  if (message) P.error = message;
  $('sleeperror').textContent = P.error;
  $('sleep').hidden = !show;
  if (show) render();
}

/* ---------- Elternbereich ---------- */
function showParents() {
  if ($('parents').hidden || $('settings').hidden) return;
  $('loginstate').textContent = loggedIn() ? 'Angemeldet ✓ (alle 6 Monate neu anmelden)' : 'Noch nicht angemeldet';
  $('login').textContent = loggedIn() ? 'Neu anmelden' : 'Bei Spotify anmelden';
  $('logout').hidden = !loggedIn();
  $('perror').textContent = [authMessage, P.error, libraryError].filter(Boolean).join(' · ');
  const last = store.get('lastSync', 0);
  $('stats').textContent = `${albums.size} Hörspiele in ${series.length} Serien` +
    (syncing ? ` – lädt: ${syncing} …` : last ? ', aktualisiert ' + new Date(last).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '');
  $('sync').disabled = !!syncing || !loggedIn();
  $('restart').disabled = !currentAlbum();
  $('reset').disabled = !P.finished.size;
}

function openParents() {
  $('parents').hidden = false;
  $('pinbox').hidden = false;
  $('settings').hidden = true;
  $('pinwrong').hidden = true;
  $('pin').value = '';
  $('pin').focus();
}
const closeParents = () => { $('parents').hidden = true; };

let pressTimer;
const lock = $('lock');
lock.addEventListener('pointerdown', () => {
  lock.classList.add('pressing');
  pressTimer = setTimeout(() => { lock.classList.remove('pressing'); openParents(); }, 2000);
});
for (const type of ['pointerup', 'pointerleave', 'pointercancel']) lock.addEventListener(type, () => { lock.classList.remove('pressing'); clearTimeout(pressTimer); });
addEventListener('contextmenu', e => e.preventDefault());

$('pin').oninput = () => {
  if ($('pin').value.length < 4) return;
  if ($('pin').value === store.get('pin', '1234')) { $('pinbox').hidden = true; $('settings').hidden = false; $('pin').blur(); showParents(); }
  else { $('pinwrong').hidden = false; $('pin').value = ''; }
};
$('close').onclick = closeParents;
$('login').onclick = login;
$('logout').onclick = () => { sdk?.disconnect(); sdk = deviceId = null; owning = false; P.paused = true; logout(); showParents(); render(); };
$('sync').onclick = () => sync(true);
$('restart').onclick = () => { closeParents(); play(currentAlbum(), true); };
$('reset').onclick = () => { P.finished.clear(); store.set('finished', []); render(); showParents(); };
$('savepin').onclick = () => {
  if (!/^\d{4}$/.test($('newpin').value)) return;
  store.set('pin', $('newpin').value);
  $('newpin').value = '';
  $('savepin').textContent = 'Gespeichert ✓';
};

$('back').innerHTML = icon('back');
lock.firstElementChild.innerHTML = icon('lock');
$('prev').innerHTML = icon('prev');
$('next').innerHTML = icon('next');
$('back15').innerHTML = icon('back15');
$('back').onclick = closeSeries;
$('toggle').onclick = toggle;
$('prev').onclick = previous;
$('next').onclick = next;
$('back15').onclick = back15;
$('wake').onclick = () => { showSleep(false); sdk?.disconnect(); sdk = deviceId = null; createPlayer(); play(currentAlbum()); };
$('dismiss').onclick = () => showSleep(false);

(async () => {
  await handleRedirect();
  try { await loadLibrary(); } catch (e) { libraryError = 'Liste konnte nicht geladen werden.'; }
  render();
  if (loggedIn()) {
    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    document.body.append(script);
    sync();
  }
})();
