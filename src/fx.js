// Small interaction effects: touch ripple, number count-up, fly-to-cart.
const on = () => document.documentElement.dataset.fx !== 'off';
const RIPPLE = '.btn, .chip, .qa button, .pcard, .seg button, .nav-i, .bottom button, .top .tb';

export function initFx() {
  document.addEventListener('pointerdown', (e) => {
    if (!on()) return;
    const el = e.target.closest && e.target.closest(RIPPLE);
    if (!el || el.disabled) return;
    const r = el.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2;
    const s = document.createElement('span');
    s.className = 'rip';
    s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    el.appendChild(s);
    setTimeout(() => s.remove(), 700);
  }, { passive: true });
}

/** animate numbers in .stat .v from 0 to their value */
export function countUp(root) {
  if (!on()) return;
  root.querySelectorAll('.stat .v').forEach((el) => {
    const m = el.textContent.trim().match(/^(\D*?)(-?[\d,]+(?:\.\d+)?)(.*)$/);
    if (!m) return;
    const end = parseFloat(m[2].replace(/,/g, ''));
    if (!isFinite(end) || end === 0) return;
    const dec = (m[2].split('.')[1] || '').length;
    const t0 = performance.now(), dur = 900;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = m[1] + (end * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + m[3];
      if (k < 1) requestAnimationFrame(tick); else el.textContent = m[1] + m[2] + m[3];
    };
    requestAnimationFrame(tick);
  });
}

export function pageIn(page) {
  if (!on() || !page) return;
  page.classList.remove('fx-in'); void page.offsetWidth; page.classList.add('fx-in');
}

/** a little emoji flies from `from` element into the `to` element (cart) */
export function flyTo(from, to, emoji = '💊') {
  if (!on() || !from || !to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
  const x1 = Math.min(Math.max(b.left + b.width / 2, 20), innerWidth - 20), y1 = Math.min(Math.max(b.top + 30, 20), innerHeight - 40);
  const el = document.createElement('div');
  el.className = 'fly'; el.textContent = emoji;
  el.style.left = x0 - 13 + 'px'; el.style.top = y0 - 13 + 'px';
  document.body.appendChild(el);
  const dx = x1 - x0, dy = y1 - y0;
  const anim = el.animate([
    { transform: 'translate(0,0) scale(1.2)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 70}px) scale(1.5) rotate(120deg)`, opacity: 1, offset: 0.5 },
    { transform: `translate(${dx}px,${dy}px) scale(0.3) rotate(300deg)`, opacity: 0.2 },
  ], { duration: 650, easing: 'cubic-bezier(.5,0,.7,.4)' });
  anim.onfinish = () => {
    el.remove();
    const c = to.closest('.card') || to;
    c.classList.remove('pulse'); void c.offsetWidth; c.classList.add('pulse');
    setTimeout(() => c.classList.remove('pulse'), 600);
  };
}
