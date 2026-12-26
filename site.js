const video = document.getElementById('film');
const play = document.getElementById('film-start');
const fehler = document.getElementById('film-fehler');
const kapitel = [...document.querySelectorAll('.kapitel a')];
const start = a => Number(a.dataset.start);
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Ohne JavaScript bleiben die Bedienelemente des Browsers und die Kapitel als normale Links nutzbar.
video.removeAttribute('controls');
play.hidden = false;

function abspielen() {
  play.hidden = true;
  video.controls = true;
  video.play().catch(() => { if (!video.error) play.hidden = false; });
}
play.addEventListener('click', () => { abspielen(); video.focus({ preventScroll: true }); });
video.addEventListener('error', () => { play.hidden = true; fehler.hidden = false; });

kapitel.forEach(a => a.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  if (video.readyState) video.currentTime = start(a);
  else video.addEventListener('loadedmetadata', () => { video.currentTime = start(a); }, { once: true });
  abspielen();
  const r = video.getBoundingClientRect();
  if (r.top < 0 || r.bottom > innerHeight) video.scrollIntoView({ block: 'center', behavior: ruhig ? 'auto' : 'smooth' });
}));

video.addEventListener('timeupdate', () => {
  const jetzt = kapitel.filter(a => start(a) <= video.currentTime + .05).pop();
  kapitel.forEach(a => a === jetzt ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
});
