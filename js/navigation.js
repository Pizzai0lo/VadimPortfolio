(() => {
  'use strict';

  const toggle = document.querySelector('.menu-toggle');
  const menu = document.getElementById(toggle.getAttribute('aria-controls'));
  function setMenuOpen(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    menu.inert = !open;
  }

  toggle.addEventListener('click', () => setMenuOpen(menu.inert));
  for (const link of document.querySelectorAll('.menu a, .header-brand')) {
    link.addEventListener('click', () => setMenuOpen(false));
  }

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.inert) {
      setMenuOpen(false);
      toggle.focus();
    }
  });
})();
