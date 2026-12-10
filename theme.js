// Day/night: follows the system until the button is pressed, then the choice is kept (localStorage).
// The button names where it goes, as a TeX command in typewriter: \night by day, \day by night.
// Loaded in <head> without defer so the stored theme applies before the first paint.
{
  const root = document.documentElement, KEY = 'texlex-theme';
  const dark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const apply = () => {
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = dark() ? '#1a1a19' : '#ffffff';
    const b = document.getElementById('theme');
    if (b) { b.textContent = dark() ? '\\day' : '\\night'; b.setAttribute('aria-label', dark() ? 'Switch to day mode' : 'Switch to night mode'); }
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
