import './style.css';
import { CLASSES, slotsFor, toICS, bookingRef, iso, type Slot, type ClassType } from './booking';
import { GLAZE_INFO, drawCard } from './card';
import { kilnTemp } from './clay';
import type { Wheel, Stage } from './wheel';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(document.querySelectorAll(s)) as T[];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = () => innerWidth < 900;
document.documentElement.classList.add('js');

const app = $('#throw'), canvas = $<HTMLCanvasElement>('#gl'), panel = $('#panel'), tide = $('#tide');
const say = (t: string) => { $('#announce').textContent = t; };

/* ---------- header turns light once past the wheel ---------- */
new IntersectionObserver(([e]) => $('.top').classList.toggle('light', !e.isIntersecting), { rootMargin: '-60px 0px 0px 0px' }).observe(app);

/* ---------- reveal plates and soften headings as they arrive ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.2 });
$$('.plate, .soften').forEach((el) => io.observe(el));

/* ---------- the wheel, loaded when the page is idle ---------- */
let wheel: Wheel | null = null;
let booting: Promise<Wheel | null> | null = null;
let onscreen = true;
function boot() {
  booting ??= import('./wheel')
    .then((m) => {
      const w = m.createWheel(canvas, { reduced, small: phone() });
      wheel = w;
      (window as unknown as { __w: Wheel }).__w = w; // console hook, also used to script the recorded demo
      layout();
      w.warm.then(() => { canvas.classList.add('on'); $('#loading').classList.add('gone'); });
      new IntersectionObserver(([e]) => { onscreen = e.isIntersecting; w.setRunning(onscreen && !document.hidden); }).observe(app);
      document.addEventListener('visibilitychange', () => w.setRunning(onscreen && !document.hidden));
      requestAnimationFrame(uiLoop);
      return w;
    })
    .catch((err) => {
      console.warn(err);
      $('#loading').textContent = 'The wheel needs WebGL. The booking below still works.';
      return null;
    });
  return booting;
}
const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1200 }) : setTimeout(f, 300));
// three.js, the WebGL context and the PMREM bake block for ~0.7 s on a laptop: start them on the
// visitor's first move, or once the page has sat idle, so the booking stays responsive on slow phones.
const wakeEvents = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];
function wake() { wakeEvents.forEach((e) => removeEventListener(e, wake)); idle(boot); }
wakeEvents.forEach((e) => addEventListener(e, wake, { passive: true }));
const afterLoad = () => setTimeout(wake, 2500);
if (document.readyState === 'complete') afterLoad();
else addEventListener('load', afterLoad);

/** Frame the pot in the space the copy or panel leaves free. */
function layout() {
  if (!wheel) return;
  const r = app.getBoundingClientRect();
  const side = (stage === 'intro' ? $('.hero-copy') : panel).getBoundingClientRect();
  if (phone()) {
    const top = stage === 'intro' ? side.bottom - r.top + 8 : 64;
    const bottom = stage === 'intro' ? r.height : side.top - r.top;
    const fh = Math.max(0.3, (bottom - top) / r.height);
    wheel.setView(0, (top + bottom) / 2 / r.height - 0.5, 1, fh);
    app.style.setProperty('--cx', '50%');
  } else {
    const left = side.right - r.left + 24;
    const fw = Math.max(0.4, (r.width - left) / r.width);
    const cx = (left + r.width) / 2 / r.width;
    wheel.setView(cx - 0.5, 0.02, fw, 0.9);
    app.style.setProperty('--cx', `${Math.round(cx * 100)}%`);
  }
}
let rz = 0;
addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(layout); });

/* ---------- stages ---------- */
const ORDER: Stage[] = ['throw', 'glaze', 'fire', 'keep'];
let stage: 'intro' | Stage = 'intro';
let glazeChosen = false, fired = false;
const allowed = (s: Stage) => s === 'throw' || s === 'glaze' || (s === 'fire' && glazeChosen) || (s === 'keep' && fired);

async function go(s: Stage) {
  await boot();
  if (!wheel) return;
  const first = stage === 'intro';
  stage = s;
  app.dataset.stage = s;
  panel.hidden = false;
  $$<HTMLButtonElement>('[data-step]').forEach((b) => {
    const st = b.dataset.step as Stage;
    b.disabled = !allowed(st);
    if (st === s) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  $$('[data-body]').forEach((b) => (b.hidden = b.dataset.body !== s));
  tide.hidden = s !== 'glaze';
  $('#card-view').hidden = s !== 'keep';
  wheel.setStage(s);
  if (s === 'keep') makeCard();
  say(`Step ${ORDER.indexOf(s) + 1} of 4: ${s}.`);
  requestAnimationFrame(layout);
  if (!first) ($(`[data-body="${s}"]`) as HTMLElement).querySelector<HTMLElement>('button:not(:disabled), input, a')?.focus({ preventScroll: true });
}

$('#start').addEventListener('click', () => go('throw'));
$$<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => go(b.dataset.step as Stage)));
$$<HTMLButtonElement>('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go as Stage)));
$$<HTMLButtonElement>('[data-preset]').forEach((b) => b.addEventListener('click', () => wheel?.preset(b.dataset.preset as 'cup')));
$('[data-act="reset"]').addEventListener('click', () => wheel?.reset());
$('[data-act="again"]').addEventListener('click', () => {
  wheel?.reset();
  glazeChosen = fired = false;
  pickGlaze(-1);
  resetKiln();
  go('throw');
});

/* ---------- shaping with a finger ---------- */
const finger = $('.finger');
let pressing = false;
function moveFinger(e: PointerEvent) {
  const r = app.getBoundingClientRect();
  finger.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
}
canvas.addEventListener('pointerdown', async (e) => {
  if (stage === 'intro') {
    if (e.pointerType !== 'mouse') return; // a tap starts it (click below); a swipe scrolls
    await go('throw');
  }
  if (stage !== 'throw' || !wheel) return;
  pressing = true;
  canvas.setPointerCapture(e.pointerId);
  wheel.pointer(e.clientX, e.clientY, true);
  finger.classList.add('down');
  e.preventDefault();
});
canvas.addEventListener('click', () => { if (stage === 'intro') go('throw'); });
canvas.addEventListener('pointermove', (e) => {
  if (stage !== 'throw') return;
  if (e.pointerType === 'mouse') { moveFinger(e); finger.classList.add('on'); }
  if (pressing) wheel?.pointer(e.clientX, e.clientY, true);
});
const lift = () => { pressing = false; wheel?.pointer(0, 0, false); finger.classList.remove('down'); };
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('pointerleave', () => finger.classList.remove('on'));

let handY = 0.5;
canvas.addEventListener('keydown', (e) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  if (stage === 'intro') { go('throw'); return; }
  if (stage !== 'throw' || !wheel) return;
  if (e.key === 'ArrowUp') handY = Math.min(1, handY + 0.08);
  if (e.key === 'ArrowDown') handY = Math.max(0, handY - 0.08);
  if (e.key === 'ArrowLeft') wheel.nudge(handY, -0.1);
  if (e.key === 'ArrowRight') wheel.nudge(handY, 0.1);
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') say(`Hand at ${Math.round(handY * 100)}% of the height.`);
});

/* ---------- glaze and the tidemark ---------- */
const sw = $('#swatches');
GLAZE_INFO.forEach((g, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'swatch';
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-checked', 'false');
  b.tabIndex = i === 0 ? 0 : -1;
  b.innerHTML = `<i style="background:radial-gradient(circle at 35% 30%, ${g.swatch[0]}, ${g.swatch[1]})"></i><b>${g.name}</b><small>${g.short}</small>`;
  b.addEventListener('click', () => pickGlaze(i));
  b.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + 4) % 4;
    pickGlaze(n);
    (sw.children[n] as HTMLElement).focus();
  });
  sw.append(b);
});
function pickGlaze(i: number) {
  Array.from(sw.children).forEach((b, j) => {
    b.setAttribute('aria-checked', String(i === j));
    (b as HTMLElement).tabIndex = i === j || (i < 0 && j === 0) ? 0 : -1;
  });
  if (i < 0) return;
  wheel?.setGlaze(i);
  glazeChosen = true;
  fired = false;
  resetKiln();
  $('#glaze-note').textContent = `${GLAZE_INFO[i].note} It goes on chalky and pale; the kiln makes the colour.`;
  $<HTMLButtonElement>('[data-go="fire"]').disabled = false;
  $<HTMLButtonElement>('[data-step="fire"]').disabled = false;
  $<HTMLButtonElement>('[data-step="keep"]').disabled = true;
}

function setDip(v: number) {
  if (!wheel) return;
  wheel.setDip(v);
  const p = Math.round(wheel.dip * 100);
  tide.setAttribute('aria-valuenow', String(p));
  tide.setAttribute('aria-valuetext', `Glaze stops ${p}% up the pot`);
}
let dragging = false;
tide.addEventListener('pointerdown', (e) => { dragging = true; tide.setPointerCapture(e.pointerId); e.preventDefault(); });
tide.addEventListener('pointermove', (e) => {
  if (!dragging || !wheel) return;
  const p = wheel.dipScreen(), r = app.getBoundingClientRect();
  setDip((p.bottom - (e.clientY - r.top)) / (p.bottom - p.top));
});
tide.addEventListener('pointerup', () => (dragging = false));
tide.addEventListener('pointercancel', () => (dragging = false));
tide.addEventListener('keydown', (e) => {
  const d = { ArrowUp: 0.04, ArrowRight: 0.04, ArrowDown: -0.04, ArrowLeft: -0.04, PageUp: 0.15, PageDown: -0.15 }[e.key];
  if (d && wheel) { e.preventDefault(); setDip(wheel.dip + d); }
});

/* ---------- the kiln ---------- */
const curvePts = Array.from({ length: 101 }, (_, i) => `${i * 3},${(96 - (kilnTemp(i / 100) / 1300) * 90).toFixed(1)}`);
$('#curve-bg').setAttribute('d', 'M' + curvePts.join('L'));
$('#curve').setAttribute('d', 'M' + curvePts.join('L'));
const fmt = new Intl.NumberFormat('en-GB');
function phaseFor(f: number, T: number, done: boolean) {
  if (done) return 'Done. Open the kiln.';
  if (f < 0.46) return T < 300 ? 'Lit. Driving off the last of the water.' : T < 700 ? 'Climbing. Carbon burns out of the clay.' : T < 1060 ? 'Glowing. The clay starts to vitrify.' : 'The glaze melts and starts to move.';
  if (f < 0.58) return 'Soaking at cone 10, 1,285 °C.';
  if (f < 0.84) return 'Cooling. The colour comes back out of the glow.';
  return wheel?.glaze === 'celadon' ? 'The glaze crazes as it shrinks. Listen for the ping.' : 'Cooling until it is safe to touch.';
}
function resetKiln() {
  $('#light').hidden = false;
  $('#skip').hidden = true;
  $('[data-go="keep"]').hidden = true;
  $('#temp').textContent = '20';
  $('#phase').textContent = 'The kiln is cold.';
  $('#curve').style.strokeDasharray = '0 1';
  $('#curve-dot').style.left = '0%';
  $('#curve-dot').style.top = '96%';
  app.style.setProperty('--heat', '0');
  delete app.dataset.hot;
}
$('#light').addEventListener('click', () => {
  if (!wheel) return;
  $('#light').hidden = true;
  $('#skip').hidden = false;
  $('#skip').focus();
  let last = '';
  wheel.fire(reduced ? 3 : 10, ({ f, T, done }) => {
    $('#temp').textContent = fmt.format(Math.round(T));
    $('#curve').style.strokeDasharray = `${f} 1`;
    $('#curve-dot').style.left = `${f * 100}%`;
    $('#curve-dot').style.top = `${96 - (T / 1300) * 90}%`;
    app.style.setProperty('--heat', String(Math.max(0, Math.min(1, (T - 500) / 800))));
    if (T > 600) app.dataset.hot = ''; else delete app.dataset.hot;
    const ph = phaseFor(f, T, done);
    if (ph !== last) $('#phase').textContent = last = ph;
    if (done) {
      fired = true;
      $('#skip').hidden = true;
      const next = $<HTMLButtonElement>('[data-go="keep"]');
      next.hidden = false;
      next.focus();
      $<HTMLButtonElement>('[data-step="keep"]').disabled = false;
    }
  });
});
$('#skip').addEventListener('click', () => wheel?.skipFire());

/* ---------- keep: the specimen card ---------- */
let snap: HTMLCanvasElement | null = null, cardThumb = '', saveUrl = '';
async function makeCard(reuse = false) {
  if (!wheel) return;
  if (!reuse || !snap) snap = wheel.snapshot(720, 900);
  const g = GLAZE_INFO.findIndex((x) => x.short.toLowerCase() === wheel!.glaze);
  const { canvas: cv, fig, title } = await drawCard({ snap, clay: wheel.clay, dip: wheel.dip, glaze: Math.max(0, g), name: $<HTMLInputElement>('#sig').value, date: new Date() });
  const img = $<HTMLImageElement>('#card');
  img.src = cv.toDataURL('image/png');
  img.alt = `Specimen card, Fig. ${fig}: ${title}, with a section drawing of the wall and its firing notes.`;
  $('#keep-title').textContent = `Fig. ${fig}: ${title}.`;
  const t = document.createElement('canvas');
  t.width = 300;
  t.height = 375;
  t.getContext('2d')!.drawImage(cv, 0, 0, 300, 375);
  cardThumb = t.toDataURL('image/jpeg', 0.85);
  $('#bring').hidden = false;
  cv.toBlob((b) => {
    if (!b) return;
    if (saveUrl) URL.revokeObjectURL(saveUrl);
    saveUrl = URL.createObjectURL(b);
    const a = $<HTMLAnchorElement>('#save');
    a.href = saveUrl;
    a.download = `tidemark-fig-${fig}.png`;
  }, 'image/png');
}
let sigT = 0;
$('#sig').addEventListener('input', () => { clearTimeout(sigT); sigT = window.setTimeout(() => makeCard(true), 250); });

/* ---------- the readout and the tidemark handle follow the pot ---------- */
let lastH = '', lastW = '';
function uiLoop() {
  requestAnimationFrame(uiLoop);
  if (!wheel || !onscreen) return;
  const c = wheel.clay;
  const h = (c.H * 10).toFixed(1), w = (Math.max(...c.r) * 20).toFixed(1);
  if (h !== lastH) $('#r-h').textContent = lastH = h;
  if (w !== lastW) $('#r-w').textContent = lastW = w;
  if (stage === 'glaze') {
    const p = wheel.dipScreen();
    const x = Math.min(p.x, app.clientWidth - tide.offsetWidth - 6); // keep the handle on screen
    tide.style.transform = `translate(${x}px, ${p.y}px) translateY(-50%)`;
  }
}

/* ---------- booking ---------- */
const today = new Date();
const B: { cls: ClassType | null; slots: Slot[]; month: Date; date: string; slot: Slot | null; guests: number } = {
  cls: null, slots: [], month: new Date(today.getFullYear(), today.getMonth(), 1), date: '', slot: null, guests: 1,
};
const money = (n: number) => `£${fmt.format(n)}`;
const longDate = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString('en-GB', opts);
};
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const list = $('#classes-list');
for (const c of CLASSES) {
  const l = document.createElement('label');
  l.className = 'class-card';
  const hrs = c.minutes % 60 ? `${(c.minutes / 60).toFixed(1)} h` : `${c.minutes / 60} h`;
  l.innerHTML = `<input type="radio" name="cls" value="${c.id}" /><span class="meta">${hrs} · up to ${c.seats} · ${c.days.map((d) => DAYS[d]).join(', ')}</span><b>${c.name}</b><p>${c.blurb}</p><span class="price">${money(c.price)} <small>per ${c.per} · sample</small></span>`;
  l.querySelector('input')!.addEventListener('change', () => pickClass(c));
  list.append(l);
}
function pickClass(c: ClassType) {
  B.cls = c;
  B.slots = slotsFor(c, today);
  const first = B.slots.find((s) => s.left > 0) ?? B.slots[0];
  const [y, m] = first.date.split('-').map(Number);
  B.month = new Date(y, m - 1, 1);
  B.date = '';
  B.slot = null;
  B.guests = 1;
  $<HTMLFieldSetElement>('#when').disabled = false;
  $('#guests-label').textContent = c.per === 'pair' ? 'Pairs' : 'Guests';
  renderCal();
  renderTimes();
  summary();
}
function renderCal() {
  const grid = $('#grid'), m = B.month;
  $('#month').textContent = m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const months = B.slots.map((s) => s.date.slice(0, 7));
  const key = iso(m).slice(0, 7);
  $<HTMLButtonElement>('#prev').disabled = !months.some((x) => x < key);
  $<HTMLButtonElement>('#next').disabled = !months.some((x) => x > key);
  grid.innerHTML = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span class="dow" aria-hidden="true">${d.slice(0, 2)}</span>`).join('');
  const lead = (m.getDay() + 6) % 7;
  for (let i = 0; i < lead; i++) grid.append(document.createElement('span'));
  const days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  for (let d = 1; d <= days; d++) {
    const date = iso(new Date(m.getFullYear(), m.getMonth(), d));
    const slots = B.slots.filter((s) => s.date === date);
    const left = slots.reduce((a, s) => a + s.left, 0);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'day';
    b.textContent = String(d);
    const label = longDate(date);
    if (!slots.length) { b.disabled = true; b.setAttribute('aria-label', `${label}, no class`); }
    else if (!left) { b.disabled = true; b.dataset.full = ''; b.setAttribute('aria-label', `${label}, full`); }
    else {
      b.dataset.open = '';
      if (left <= 2) b.dataset.few = '';
      b.setAttribute('aria-label', `${label}, ${left} ${left === 1 ? 'place' : 'places'} left`);
      b.setAttribute('aria-pressed', String(date === B.date));
      b.addEventListener('click', () => { B.date = date; B.slot = null; renderCal(); renderTimes(); summary(); ($('#times .time:not(:disabled)') as HTMLElement | null)?.focus(); });
    }
    grid.append(b);
  }
}
$('#prev').addEventListener('click', () => { B.month = new Date(B.month.getFullYear(), B.month.getMonth() - 1, 1); renderCal(); });
$('#next').addEventListener('click', () => { B.month = new Date(B.month.getFullYear(), B.month.getMonth() + 1, 1); renderCal(); });
function renderTimes() {
  const box = $('#times');
  box.innerHTML = '';
  if (!B.date) { box.innerHTML = `<p class="fine">${B.cls ? 'Pick a day with a green dot.' : ''}</p>`; return; }
  for (const s of B.slots.filter((x) => x.date === B.date)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'time';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(B.slot === s));
    b.disabled = s.left === 0;
    b.innerHTML = `${s.time} <small>${s.left ? `${s.left} of ${s.seats} left` : 'full'}</small>`;
    b.addEventListener('click', () => {
      B.slot = s;
      B.guests = Math.min(B.guests, s.left);
      renderTimes();
      summary();
      $<HTMLFieldSetElement>('#you').disabled = false;
    });
    box.append(b);
  }
}
function maxGuests() { return B.slot ? Math.min(B.slot.left, B.cls?.per === 'pair' ? 2 : 4) : 4; }
$('#minus').addEventListener('click', () => { B.guests = Math.max(1, B.guests - 1); summary(); });
$('#plus').addEventListener('click', () => { B.guests = Math.min(maxGuests(), B.guests + 1); summary(); });
function summary() {
  $('#guests').textContent = String(B.guests);
  $<HTMLButtonElement>('#minus').disabled = B.guests <= 1;
  $<HTMLButtonElement>('#plus').disabled = B.guests >= maxGuests();
  $('#s-class').textContent = B.cls?.name ?? 'Choose a class';
  $('#s-when').textContent = B.slot ? `${longDate(B.slot.date, { weekday: 'short', day: 'numeric', month: 'short' })}, ${B.slot.time}` : B.date ? 'Pick a time' : 'Pick a date';
  $('#s-guests').textContent = `${B.guests} ${B.cls?.per === 'pair' ? (B.guests === 1 ? 'pair' : 'pairs') : B.guests === 1 ? 'guest' : 'guests'}`;
  $('#s-total').textContent = money((B.cls?.price ?? 0) * B.guests);
  $<HTMLButtonElement>('#reserve').disabled = !B.slot;
}

const form = $<HTMLFormElement>('#booking');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!B.cls || !B.slot) return;
  const name = $<HTMLInputElement>('#f-name'), email = $<HTMLInputElement>('#f-email');
  const bad: HTMLInputElement[] = [];
  const check = (el: HTMLInputElement, ok: boolean, msg: string, err: string) => {
    el.setAttribute('aria-invalid', String(!ok));
    el.setAttribute('aria-describedby', err);
    $(`#${err}`).textContent = ok ? '' : msg;
    if (!ok) bad.push(el);
  };
  check(name, name.value.trim().length > 1, 'Please add your name.', 'e-name');
  check(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()), 'Please add an email we could reach you on.', 'e-email');
  if (bad.length) { bad[0].focus(); return; }
  const ref = bookingRef(`${B.cls.id}|${B.slot.date}|${B.slot.time}|${email.value}|${Date.now()}`);
  const booking = { ref, cls: B.cls, slot: B.slot, guests: B.guests, name: name.value.trim(), email: email.value.trim() };
  const [hh, mm] = B.slot.time.split(':').map(Number);
  const end = new Date(2000, 0, 1, hh, mm + B.cls.minutes);
  const rows: [string, string][] = [
    ['Reference', ref],
    ['Class', B.cls.name],
    ['When', `${longDate(B.slot.date)}, ${B.slot.time} to ${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`],
    [B.cls.per === 'pair' ? 'Pairs' : 'Guests', String(B.guests)],
    ['Name', booking.name],
    ['Where', 'The Old Boathouse, Quay Lane, Saltmere'],
  ];
  const dl = $('#c-list');
  dl.innerHTML = '';
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    dl.append(dt, dd);
  }
  $('#c-title').textContent = `See you at the wheel, ${booking.name.split(' ')[0]}.`;
  const ics = $<HTMLAnchorElement>('#ics');
  if (ics.href.startsWith('blob:')) URL.revokeObjectURL(ics.href);
  ics.href = URL.createObjectURL(new Blob([toICS(booking)], { type: 'text/calendar;charset=utf-8' }));
  ics.download = `tidemark-${ref.toLowerCase()}.ics`;
  const thumb = $<HTMLImageElement>('#c-card');
  thumb.hidden = !(cardThumb && $<HTMLInputElement>('#f-card').checked);
  if (!thumb.hidden) { thumb.src = cardThumb; thumb.alt = 'Your thrown pot card, pinned to your wheel'; }
  form.hidden = true;
  const conf = $('#confirm');
  conf.hidden = false;
  conf.focus({ preventScroll: true });
  $('#book').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
});
$('#again').addEventListener('click', () => {
  $('#confirm').hidden = true;
  form.hidden = false;
  form.reset();
  B.cls = null; B.slot = null; B.date = ''; B.slots = []; B.guests = 1;
  $<HTMLFieldSetElement>('#when').disabled = true;
  $<HTMLFieldSetElement>('#you').disabled = true;
  $('#grid').innerHTML = '';
  $('#month').textContent = '';
  renderTimes();
  summary();
  list.querySelector('input')?.focus();
});
summary();
