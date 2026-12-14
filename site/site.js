// The night queue plays once on load; everything else is static. No dependencies.
document.documentElement.classList.add('js');

(() => {
  const log = document.getElementById('night-log');
  const clock = document.getElementById('clock');
  if (!log || !clock) return;
  const rows = [...log.querySelectorAll('li')];
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (still) {
    rows.forEach((r) => r.classList.add('on'));
    clock.textContent = rows[rows.length - 1].dataset.t;
    return;
  }

  let i = 0;
  const step = () => {
    rows.forEach((r) => r.classList.remove('now'));
    const row = rows[i];
    row.classList.add('on', 'now');
    clock.textContent = row.dataset.t;
    i += 1;
    if (i < rows.length) setTimeout(step, i === 1 ? 700 : 520);
    else setTimeout(() => row.classList.remove('now'), 2400);
  };

  // Start when the panel is on screen, so nobody misses the night.
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); setTimeout(step, 300); }
  }, { threshold: 0.25 });
  io.observe(log);
})();

// Copy buttons
document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const src = document.querySelector(btn.dataset.copy);
    const status = btn.closest('.prompt')?.querySelector('.copied');
    try {
      await navigator.clipboard.writeText(src.textContent);
      btn.textContent = 'Copied';
      if (status) status.textContent = 'Copied. Paste it into Claude Code and fill in the three lines.';
    } catch {
      if (status) status.textContent = 'Your browser blocked the clipboard. Select the text and copy it.';
    }
    setTimeout(() => { btn.textContent = 'Copy prompt'; }, 2400);
  });
});

// Hairline under the nav once the page scrolls
const nav = document.querySelector('.nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();
