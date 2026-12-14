import { createTimeline } from './northline-timeline.js?v=1';

const root = document.documentElement;
const story = document.querySelector('[data-cinema]');
const viewport = story.querySelector('.nl-viewport');
const exteriorCanvas = story.querySelector('[data-exterior]');
const officeCanvas = story.querySelector('[data-office]');
const header = story.querySelector('[data-cinema-header]');
const menu = header.querySelector('.nl-menu');
const skip = document.querySelector('[data-skip-tour]');
const staticButton = header.querySelector('[data-static-view]');
const resumeButton = header.querySelector('[data-resume-view]');
const cue = story.querySelector('.nl-scroll-cue');
const intro = story.querySelector('.nl-intro');
const chapters = [...story.querySelectorAll('[data-chapter]')];
const home = document.getElementById('demo-main');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const data = matchMedia('(prefers-reduced-data: reduce)');
const connection = navigator.connection;

let timeline;
let office;
let exterior;
let loading = false;
let officeUnavailable = false;
let reader = new URLSearchParams(location.search).get('vista') === 'estatica';
let active;
let presentation;
let pending;
let lastDistance = 0;
let backwards = false;
let height = 1;
let frame = 0;
let disposed = false;

const prefersStatic = () => motion.matches || data.matches || connection?.saveData ||
  (navigator.deviceMemory && navigator.deviceMemory <= 2);
const inCinema = () => root.dataset.nlMode === 'cinema';
const findChapter = () => chapters.find((chapter) => `#${chapter.id}` === location.hash);
const storyTop = () => window.scrollY + story.getBoundingClientRect().top;

function setUsable(element, visible, focusable = visible) {
  if (element.hidden === visible) element.hidden = !visible;
  if (element.inert === focusable) element.inert = !focusable;
}

function setPresentation(room, reveal) {
  const next = reveal > 0 ? chapters[room] : undefined;
  const visible = Boolean(next);
  const progress = visible ? reveal.toFixed(4) : '0';
  if (active === next && presentation === progress) return;
  const focusable = visible && reveal >= 0.9;
  const previous = document.activeElement;
  if (!focusable && (header.contains(previous) || active?.contains(previous))) {
    viewport.focus({ preventScroll: true });
  }

  if (next !== active) {
    menu.open = false;
    if (next) story.dataset.room = next.id;
    else delete story.dataset.room;
    for (const link of header.querySelectorAll('.nl-nav a')) {
      if (next && link.hash === `#${next.id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  active = next;
  presentation = progress;
  story.style.setProperty('--nl-reveal', progress);
  setUsable(header, visible, focusable);
  for (const chapter of chapters) setUsable(chapter, chapter === active, chapter === active && focusable);
}

function requestFrame() {
  if (!frame && !disposed && inCinema()) frame = requestAnimationFrame(render);
}

function showReader(target, focus = false) {
  reader = true;
  pending = undefined;
  delete root.dataset.nlMode;
  delete story.dataset.scene;
  story.dataset.state = 'static';
  delete story.dataset.room;
  active = presentation = undefined;
  menu.open = false;
  setUsable(header, true);
  chapters.forEach((chapter) => setUsable(chapter, true));
  staticButton.hidden = true;
  resumeButton.hidden = Boolean(officeUnavailable || prefersStatic());
  if (target) {
    target.scrollIntoView({ behavior: 'instant' });
    if (focus) target.focus({ preventScroll: true });
  }
}

function resizeTrack() {
  const previous = height;
  height = Math.max(1, viewport.clientHeight);
  story.style.setProperty('--nl-distance', `${Math.ceil(timeline.length * height)}px`);
  if (!inCinema() || previous === height) return;
  if (pending) {
    window.scrollTo({ top: pending.top = storyTop() + pending.stop * height, behavior: 'smooth' });
  } else if (lastDistance > 0) {
    window.scrollTo({ top: storyTop() + lastDistance * height, behavior: 'instant' });
  }
}

function render() {
  frame = 0;
  if (!inCinema()) return;
  const distance = Math.max(0, -story.getBoundingClientRect().top / height);
  if (Math.abs(distance - lastDistance) > 0.0001) backwards = distance < lastDistance;
  lastDistance = distance;
  const current = timeline.sample(distance, backwards);
  const exit = Math.min(1, Math.max(0, (distance - .055) / .40));
  const hideTitle = exit >= 1 || Boolean(pending && pending.target !== home);
  if (hideTitle && !intro.hidden) intro.dataset.entered = '';
  if (intro.hidden !== hideTitle) intro.hidden = hideTitle;
  if (!hideTitle) intro.style.setProperty('--nl-title-exit', `${-105 * exit * exit * (3 - 2 * exit)}%`);
  const exteriorPhase = current.exterior !== undefined;
  if (exteriorPhase) exterior.draw(current.exterior, viewport.clientWidth, height);
  else office.draw(current.leg, current.phase, viewport.clientWidth, height);
  const scene = exteriorPhase ? 'exterior' : 'office';
  if (story.dataset.scene !== scene) story.dataset.scene = scene;
  if (story.dataset.state !== current.state) story.dataset.state = current.state;

  const arrived = pending && Math.abs(window.scrollY - pending.top) <= 2;
  const route = arrived ? pending : undefined;
  if (arrived) pending = undefined;
  setPresentation(pending ? undefined : current.room, current.reveal ?? 0);
  const hideCue = Boolean(active) || distance >= timeline.length;
  if (cue.hidden !== hideCue) cue.hidden = hideCue;

  if (route) {
    if (route.push && location.hash !== `#${route.target.id}`) {
      history.pushState(history.state, '', `#${route.target.id}`);
    }
    if (route.focus) route.target.focus({ preventScroll: true });
  }
}

intro.addEventListener('animationend', (event) => {
  if (event.animationName === 'nl-title-in' && event.target === intro.querySelector('.nl-intro-word > :last-child')) {
    intro.dataset.entered = '';
  }
});

function go(target, { smooth = true, push = false, focus = false } = {}) {
  const index = chapters.indexOf(target);
  const stop = index < 0 ? 0 : timeline.stops[index];
  const top = storyTop() + stop * height;
  pending = { target, push, focus, stop, top };
  const samePlace = Math.abs(window.scrollY - top) <= 2;
  if (!samePlace) setPresentation(undefined, 0);
  window.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
  requestFrame();
}

async function openExterior() {
  if (exterior || !exteriorCanvas.dataset.exteriorSrc) return;
  let candidate;
  try {
    const { createExteriorRenderer } = await import('./northline-exterior.js?v=3');
    candidate = await createExteriorRenderer(exteriorCanvas);
    candidate.draw(0, viewport.clientWidth, viewport.clientHeight);
    if (await candidate.ready && !disposed) {
      exterior = candidate;
      if (root.dataset.nlMode === 'loading') story.dataset.scene = 'exterior';
      return;
    }
  } catch (error) {
    console.warn('Northline: no se pudo abrir la animación exterior.', error);
  }
  candidate?.dispose();
}

async function openOffice() {
  if (office) return true;
  let candidate;
  try {
    const { createOfficeRenderer } = await import('./northline-office.js?v=5');
    if (disposed) return false;
    candidate = await createOfficeRenderer(officeCanvas);
    if (!candidate) return false;
    await candidate.prepare(viewport.clientWidth, viewport.clientHeight);
    if (!disposed) {
      office = candidate;
      if (!exterior && root.dataset.nlMode === 'loading') story.dataset.scene = 'office';
      return true;
    }
  } catch (error) {
    console.warn('Northline: no se pudo abrir el recorrido interior.', error);
  }
  candidate?.dispose();
  return false;
}

async function enableCinema(target = findChapter()) {
  if (loading || disposed || prefersStatic()) return;
  reader = false;
  loading = true;
  root.dataset.nlMode = 'loading';
  const [ready] = await Promise.all([openOffice(), openExterior()]);
  loading = false;
  if (disposed) return;
  officeUnavailable = !ready;
  if (reader || prefersStatic() || !ready) {
    if (root.dataset.nlMode === 'loading') showReader(target);
    return;
  }

  timeline = createTimeline(chapters.length, Boolean(exterior));
  backwards = false;
  lastDistance = 0;
  resizeTrack();
  setPresentation(undefined, 0);
  staticButton.hidden = false;
  resumeButton.hidden = true;
  root.dataset.nlMode = 'cinema';
  go(target || home, { smooth: false });
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('[data-office-link]');
  if (!link || !inCinema() || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = document.getElementById(link.hash.slice(1));
  if (!target || (target !== home && !chapters.includes(target))) return;
  event.preventDefault();
  go(target, { push: true, focus: true });
});

skip.addEventListener('click', (event) => {
  event.preventDefault();
  showReader(chapters[0], true);
});
staticButton.addEventListener('click', () => showReader(active || chapters[0], true));
resumeButton.addEventListener('click', () => enableCinema(chapters.find((chapter) =>
  chapter.getBoundingClientRect().bottom > window.innerHeight / 2) || chapters[0]));
window.addEventListener('hashchange', () => {
  if (inCinema()) go(findChapter() || home, { smooth: false });
});

function cancelDestination() {
  if (!pending) return;
  pending = undefined;
  requestFrame();
}
window.addEventListener('wheel', cancelDestination, { passive: true });
window.addEventListener('touchstart', cancelDestination, { passive: true });
window.addEventListener('pointerdown', (event) => {
  if (event.clientX >= root.clientWidth) cancelDestination();
});
window.addEventListener('keydown', (event) => {
  if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) cancelDestination();
});
window.addEventListener('scroll', requestFrame, { passive: true });
// A previous scroll can dispatch its final event after the next link was clicked.
// Only arrival at the current destination or a new user input ends that trip.
window.addEventListener('scrollend', requestFrame);
window.addEventListener('resize', () => {
  if (!inCinema()) return;
  resizeTrack();
  requestFrame();
});

for (const preference of [motion, data, connection]) {
  preference?.addEventListener('change', () => {
    if (prefersStatic()) showReader(active || findChapter());
    else if (!inCinema() && !officeUnavailable) resumeButton.hidden = false;
  });
}

officeCanvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  office?.dispose();
  office = undefined;
  officeUnavailable = true;
  showReader(active || findChapter());
});
officeCanvas.addEventListener('webglcontextrestored', () => {
  officeUnavailable = false;
  resumeButton.hidden = Boolean(prefersStatic());
});
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  disposed = true;
  office?.dispose();
  exterior?.dispose();
});

if (reader || prefersStatic()) showReader();
else enableCinema();
