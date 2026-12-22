// Pausen-Wecker mit Elternbereich, wie im iPhone-Spiel: Schloss gedrückt halten, PIN eingeben.
// Eigener Speicher, damit "Spielstand löschen" die Sperre nicht aufhebt.
const KEY = 'bikegame-parent';
const PLAY = [5, 10, 15, 20, 30, 45, 60], PAUSE = [15, 30, 60, 90, 120];
const BREAK_RESET = 10 * 60 * 1000;   // so lange nicht gespielt = Spielzeit fängt neu an

export function createParent({ show, leave, wipe, buzz }) {
  const S = { enabled: false, play: 10, pause: 60, pin: '1234', until: 0, used: 0, last: 0 };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  let screen = null, entered = '', first = '', armed = '', note = '', before = Date.now();

  const locked = () => S.until > Date.now();
  const clock = () => {
    const s = Math.ceil(Math.max(0, S.until - Date.now()) / 1000), two = n => String(n).padStart(2, '0');
    return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  };
  const lockBtn = '<button class="hold" data-hold>🔒</button>';

  function draw() {
    if (screen === 'lock') show('lock', `<h2>Mach eine Pause! 🌿</h2>
      <p>Du hast ${S.play} Minuten gespielt. Leg das Gerät weg und mach etwas anderes.</p>
      <p class="count">Weiter geht's in <span id="count">${clock()}</span></p>
      <div class="row">${lockBtn}</div><p class="sub">Eltern: Schloss gedrückt halten</p>`);
    else if (screen === 'pin' || screen === 'newPin' || screen === 'confirmPin') show('parent', `
      <h3>${screen === 'pin' ? 'Eltern-PIN eingeben' : screen === 'newPin' ? 'Neue PIN (4 Ziffern)' : 'Neue PIN wiederholen'}</h3>
      <p class="dots">${'● '.repeat(entered.length)}${'○ '.repeat(4 - entered.length)}</p>
      <p class="sub">${note}</p>
      <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✕'].map(k => `<button data-a="pkey" data-v="${k}">${k}</button>`).join('')}</div>`);
    else if (screen === 'menu') show('parent', `<h2>Elternbereich</h2>
      <p class="sub">${locked() ? 'Gerade gesperrt, noch ' + clock() : S.enabled ? `Gespielt am Stück: ${Math.floor(S.used / 60)} von ${S.play} Minuten` : 'Pausen-Wecker ist aus'}</p>
      <div class="two">
        <button class="${S.enabled ? 'done' : ''}" data-a="p" data-v="toggle">Pausen-Wecker: ${S.enabled ? 'an' : 'aus'}</button>
        <button data-a="p" data-v="play">Spielzeit: ${S.play} Min</button>
        <button data-a="p" data-v="pause">Pause: ${S.pause} Min</button>
        <button class="primary" data-a="p" data-v="reset">${locked() ? 'Jetzt entsperren' : 'Zeit zurücksetzen'}</button>
        <button data-a="p" data-v="pin">PIN ändern</button>
        <button class="locked" data-a="p" data-v="wipe">Spielstand …</button>
      </div>
      <div class="row"><button class="primary" data-a="p" data-v="done">Fertig</button></div>
      <p class="sub">${note || 'Spielzeit und Pause antippen zum Ändern.'}</p>`);
    else if (screen === 'wipe') show('parent', `<h2>Spielstand löschen</h2>
      <p class="sub">${note || 'Zum Löschen den Knopf zweimal tippen. Das kann man nicht zurückholen.'}</p>
      <div class="col">${[['stars', 'Sterne und Bestzeiten löschen'], ['coins', 'Münzen löschen'], ['all', 'Alles löschen (auch Käufe)']]
        .map(([id, text]) => `<button class="locked" data-a="pwipe" data-v="${id}">${armed === id ? 'Wirklich? Nochmal tippen!' : text}</button>`).join('')}
        <button data-a="p" data-v="back">Zurück</button></div>`);
  }
  const go = (s, n = '') => { screen = s; entered = ''; armed = ''; note = n; draw(); };
  const exit = () => { if (locked()) go('lock'); else { screen = null; leave(); } };
  const lockNow = () => go('lock');

  // Spielzeit zählen: nur solange die Seite sichtbar ist
  if (Date.now() - S.last > BREAK_RESET) S.used = 0;
  setInterval(() => {
    const now = Date.now(), dt = Math.min(2, (now - before) / 1000);
    before = now;
    if (screen === 'lock') {
      if (!locked()) { screen = null; leave(); return; }
      const c = document.getElementById('count'); if (c) c.textContent = clock();
      return;
    }
    if (document.hidden) return;
    if (now - S.last > BREAK_RESET) S.used = 0;
    S.last = now;
    if (S.enabled && !locked()) {
      S.used += dt;
      if (S.used >= S.play * 60) { S.used = 0; S.until = now + S.pause * 60000; save(); if (!screen) lockNow(); return; }
    } else if (locked() && !screen) lockNow();
    save();
  }, 1000);

  return {
    locked,
    /** true = Sperre oder Elternbereich ist offen; das Spiel darf nichts darüberlegen. */
    busy: () => screen !== null,
    start() { if (locked()) lockNow(); },
    open() { buzz(40); go('pin'); },
    key(k) {
      if (k === '✕') { if (screen === 'pin') exit(); else go('menu'); return; }
      if (k === '⌫') { entered = entered.slice(0, -1); draw(); return; }
      if (entered.length >= 4) return;
      entered += k; note = '';
      if (entered.length < 4) { draw(); return; }
      if (screen === 'pin') go(entered === S.pin ? 'menu' : 'pin', entered === S.pin ? '' : 'Falsche PIN');
      else if (screen === 'newPin') { first = entered; go('confirmPin'); }
      else if (entered === first) { S.pin = entered; save(); go('menu', 'Neue PIN gespeichert.'); }
      else go('menu', 'PIN nicht geändert: Die Eingaben waren verschieden.');
    },
    action(a) {
      if (a === 'toggle') { S.enabled = !S.enabled; S.used = 0; }
      else if (a === 'play') { S.play = PLAY[(PLAY.indexOf(S.play) + 1) % PLAY.length]; }
      else if (a === 'pause') { S.pause = PAUSE[(PAUSE.indexOf(S.pause) + 1) % PAUSE.length]; }
      else if (a === 'reset') { S.until = 0; S.used = 0; }
      else if (a === 'pin') return go('newPin');
      else if (a === 'wipe') return go('wipe');
      else if (a === 'back') return go('menu');
      else if (a === 'done') return exit();
      save(); note = ''; draw();
    },
    wipe(what) {
      if (armed !== what) { armed = what; note = ''; draw(); return; }
      wipe(what); armed = ''; note = 'Gelöscht.'; draw();
    },
  };
}
