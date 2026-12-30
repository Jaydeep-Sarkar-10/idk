(function () {
  var STORAGE_KEY = 'cu-marketplace-theme';
  var VALID = { light: true, dark: true, system: true };
  var pref = 'system';

  try {
    var stored = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (stored && VALID[stored]) {
      pref = stored;
    }
  } catch {
    pref = 'system';
  }

  var systemDark = false;
  try {
    systemDark = Boolean(
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    );
  } catch {
    systemDark = false;
  }

  var resolved = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
  var root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themePreference = pref;
  root.style.colorScheme = resolved;

  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', pref === 'system' ? 'light dark' : resolved);
  }
})();
