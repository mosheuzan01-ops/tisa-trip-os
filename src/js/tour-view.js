// Guided tour (owner request, 2026-12-24): coach marks over the real screens.
// One element at a time (the bottom-nav tab), a small bubble with an arrow pointing at it,
// next/back/skip always visible, progress "step X of 5". Overlay only: no data, schema or sync touched.
// A missing target skips its step quietly instead of breaking the app.
import { interpolate } from './core/i18n.js';

const STEPS = [
  { key: 'home', route: 'home', tab: 'home' },
  { key: 'itinerary', route: 'itinerary', tab: 'itinerary' },
  { key: 'budget', route: 'money', tab: 'budget' },
  { key: 'lists', route: 'checklist', tab: 'lists' },
  { key: 'tools', route: 'tools', tab: 'tools' },
];

export function startGuidedTour(t) {
  document.querySelector('.gt-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.className = 'gt-overlay';
  const bubble = document.createElement('div');
  bubble.className = 'gt-bubble';
  bubble.setAttribute('role', 'dialog');
  bubble.setAttribute('aria-live', 'polite');
  overlay.append(bubble);
  document.body.append(overlay);
  let i = 0;
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  const btn = (cls, text, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = text;
    b.addEventListener('click', fn);
    return b;
  };
  function draw() {
    const step = STEPS[i];
    const target = document.querySelector(`[data-tab="${step.tab}"]`);
    if (!target) { i += 1; if (i < STEPS.length) draw(); else close(); return; }
    location.hash = `#/${step.route}`;
    document.querySelectorAll('.gt-spot').forEach((n) => n.classList.remove('gt-spot'));
    target.classList.add('gt-spot');
    const title = document.createElement('h2');
    title.className = 'gt-title'; title.textContent = t(`tour.${step.key}.title`);
    const text = document.createElement('p');
    text.className = 'gt-text'; text.textContent = t(`tour.${step.key}.text`);
    const count = document.createElement('p');
    count.className = 'gt-count';
    count.textContent = interpolate(t('tour.count'), { current: i + 1, total: STEPS.length });
    const row = document.createElement('div');
    row.className = 'gt-row';
    const last = i === STEPS.length - 1;
    if (i > 0) row.append(btn('gt-back', t('tour.back'), () => { i -= 1; draw(); }));
    row.append(btn('gt-skip', t('tour.skip'), close));
    row.append(btn('gt-next', t(last ? 'tour.done' : 'tour.next'),
      () => { if (last) close(); else { i += 1; draw(); } }));
    const dots = document.createElement('div');
    dots.className = 'gt-dots'; dots.setAttribute('aria-hidden', 'true');
    STEPS.forEach((_, d) => { const dot = document.createElement('i'); if (d === i) dot.className = 'on'; dots.append(dot); });
    bubble.replaceChildren(count, dots, title, text, row);
    const r = target.getBoundingClientRect();
    const bw = Math.min(320, window.innerWidth - 24);
    bubble.style.width = `${bw}px`;
    const left = Math.max(12, Math.min(window.innerWidth - bw - 12, r.left + r.width / 2 - bw / 2));
    bubble.style.left = `${left}px`;
    bubble.style.bottom = `${window.innerHeight - r.top + 14}px`;
    bubble.style.setProperty('--gt-arrow-s', `${Math.max(16, Math.min(bw - 16, r.left + r.width / 2 - left))}px`);
    bubble.querySelector('.gt-next')?.focus();
  }
  draw();
}
