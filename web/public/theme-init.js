// Sets the colour theme before the first paint, so a saved "Dark" never flashes white.
// A separate file (not inline) because the Content Security Policy blocks inline scripts.
// src/ui/theme.js owns the toggle; keep the storage key and values in step with it.
(function () {
  var mode = 'auto';
  try {
    mode = window.localStorage.getItem('metascrub.theme') || 'auto';
  } catch {
    // Storage blocked (private mode, settings): just follow the system.
  }
  if (mode !== 'light' && mode !== 'dark') mode = 'auto';
  var dark =
    mode === 'dark' ||
    (mode === 'auto' &&
      !!window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme-mode', mode);
})();
