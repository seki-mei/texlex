// Day/night: follows the system until the button is pressed, then the choice is kept (localStorage).
// The button shows where it goes, drawn like wasysym's \sun (☉) and \leftmoon (☾); MathJax has neither,
// and CMU has no such glyphs, so they are small SVGs in currentColor.
// Loaded in <head> without defer so the stored theme applies before the first paint.
{
  const root = document.documentElement, KEY = 'texlex-theme';
  const svg = body => `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.1">${body}</svg>`;
  const SUN = svg('<circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none"/>');
  const MOON = svg('<path stroke-linejoin="round" d="M7.55 2.02A6 6 0 1 0 13.18 11.02A5.4 5.4 0 0 1 7.55 2.02Z"/>');
  const dark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const apply = () => {
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = dark() ? '#1a1a19' : '#ffffff';
    const b = document.getElementById('theme');
    if (b) { b.innerHTML = dark() ? SUN : MOON; b.setAttribute('aria-label', dark() ? 'Switch to day mode' : 'Switch to night mode'); }
  };
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') root.dataset.theme = t; } catch {}
  addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme')?.addEventListener('click', () => {
      root.dataset.theme = dark() ? 'light' : 'dark';
      try { localStorage.setItem(KEY, root.dataset.theme); } catch {}
      apply();
    });
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
}
