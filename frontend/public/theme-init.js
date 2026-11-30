(function () {
  try {
    var t = localStorage.getItem('sentravax_theme');
    var theme = t === 'light' || t === 'dark' ? t : 'dark';
    document.documentElement.classList.add(theme);
    document.documentElement.style.colorScheme = theme;
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
