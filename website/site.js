/* Lightweight site interactions: theme toggle, mobile nav, copy buttons, docs scroll-spy. */

(() => {
  const THEME_KEY = 'ipl-site-theme';
  const root = document.documentElement;

  function applyTheme(theme) {
    root.dataset.theme = theme;
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.textContent = theme === 'light' ? '🌙 Dark' : '☀️ Light';
      btn.setAttribute(
        'aria-label',
        theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme',
      );
    }
  }

  function initialTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'dark';
  }

  applyTheme(initialTheme());

  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = root.dataset.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
    });
  }

  // Mobile navigation toggle
  const menuBtn = document.getElementById('menu-toggle');
  const nav = document.getElementById('site-nav');
  if (menuBtn && nav) {
    menuBtn.addEventListener('click', () => {
      const isOpen = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
    });
  }

  // Copy-to-clipboard buttons for .code-block elements
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const block = btn.closest('.code-block');
      const code = block ? block.querySelector('code') : null;
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        const prev = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => {
          btn.textContent = prev;
        }, 1400);
      } catch {
        btn.textContent = 'Failed';
        setTimeout(() => {
          btn.textContent = 'Copy';
        }, 1400);
      }
    });
  });

  // Scroll-spy for docs sidebar navigation
  const docLinks = Array.from(document.querySelectorAll('.docs-nav-link'));
  const docSections = docLinks
    .map((link) => {
      const id = link.getAttribute('href');
      return id && id.startsWith('#') ? document.querySelector(id) : null;
    })
    .filter(Boolean);

  if (docLinks.length > 0 && docSections.length > 0 && 'IntersectionObserver' in window) {
    const linkById = new Map(
      docLinks.map((link) => [link.getAttribute('href'), link]),
    );

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const activeHref = `#${entry.target.id}`;
            for (const link of docLinks) {
              link.classList.toggle('active', link === linkById.get(activeHref));
            }
          }
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0 },
    );

    docSections.forEach((sec) => observer.observe(sec));
  }

  // Quick Start mode (text/staff) and detail (short/long) switcher
  document.querySelectorAll('[data-quickstart]').forEach((container) => {
    let mode = 'text';
    let size = 'short';

    const modeButtons = container.querySelectorAll('[data-qs-mode]');
    const sizeButtons = container.querySelectorAll('[data-qs-size]');
    const panels = container.querySelectorAll('[data-qs-panel]');

    function update() {
      const target = `${mode}-${size}`;
      modeButtons.forEach((btn) => {
        const active = btn.getAttribute('data-qs-mode') === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      sizeButtons.forEach((btn) => {
        const active = btn.getAttribute('data-qs-size') === size;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      panels.forEach((panel) => {
        panel.hidden = panel.getAttribute('data-qs-panel') !== target;
      });
    }

    modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.getAttribute('data-qs-mode') || 'text';
        update();
      });
    });

    sizeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        size = btn.getAttribute('data-qs-size') || 'short';
        update();
      });
    });
  });
})();
