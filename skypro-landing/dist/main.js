// The domain previously hosted the tracker PWA; release its old root-scoped worker.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => registration.unregister());
  }).catch(() => {});
}

const header = document.querySelector('#site-header');
const menuToggle = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('#nav-links');
const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

const syncHeader = () => header?.classList.toggle('scrolled', window.scrollY > 20);
syncHeader();
window.addEventListener('scroll', syncHeader, { passive: true });

function closeMenu() {
  header?.classList.remove('menu-open');
  menuToggle?.setAttribute('aria-expanded', 'false');
  menuToggle?.setAttribute('aria-label', 'Open menu');
}
menuToggle?.addEventListener('click', () => {
  const open = !header.classList.contains('menu-open');
  header.classList.toggle('menu-open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
});
navLinks?.addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenu();
});

const navAnchors = [...document.querySelectorAll('.nav-links a[href^="#"]')];
const observedSections = navAnchors.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    navAnchors.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${visible.target.id}`));
  }, { rootMargin: '-25% 0px -55% 0px', threshold: [0, 0.2, 0.5] });
  observedSections.forEach((section) => observer.observe(section));
}

const previewCopy = {
  live: {
    listTitle: 'Fleet activity',
    note: 'See vehicle activity in one place and find what needs your attention.',
    mapLabel: 'Live fleet overview',
    mapDetail: '3 sample vehicles in view',
    footerTitle: 'Visibility, when you need it.',
    footerCopy: 'A practical overview of vehicle locations and activity.',
  },
  routes: {
    listTitle: 'Routes & areas',
    note: 'Explore how assigned routes and geographic boundaries can add context.',
    mapLabel: 'Assigned route view',
    mapDetail: 'Illustrative route and area',
    footerTitle: 'More context for every movement.',
    footerCopy: 'See activity in relation to the routes and areas that matter.',
  },
  insights: {
    listTitle: 'Activity insights',
    note: 'Review past activity and operational summaries in a clearer view.',
    mapLabel: 'Activity review',
    mapDetail: 'Sample historical movement',
    footerTitle: 'Turn activity into understanding.',
    footerCopy: 'Bring journey history and useful summaries together.',
  },
};
const previewFields = {
  listTitle: document.querySelector('#preview-list-title'),
  note: document.querySelector('#preview-note'),
  mapLabel: document.querySelector('#preview-map-label'),
  mapDetail: document.querySelector('#preview-map-detail'),
  footerTitle: document.querySelector('#preview-footer-title'),
  footerCopy: document.querySelector('#preview-footer-copy'),
};
const tabs = [...document.querySelectorAll('[data-preview]')];
const previewPanel = document.querySelector('#preview-panel');
function setPreview(tab, focus = false) {
  const mode = tab.dataset.preview;
  if (!previewCopy[mode] || !previewPanel) return;
  tabs.forEach((item) => {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
  });
  previewPanel.dataset.mode = mode;
  previewPanel.setAttribute('aria-labelledby', tab.id);
  Object.entries(previewFields).forEach(([key, element]) => {
    if (element) element.textContent = previewCopy[mode][key];
  });
  if (focus) tab.focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => setPreview(tab));
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    setPreview(tabs[next], true);
  });
});

if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const targets = document.querySelectorAll('.section h2, .section .section-lead, .section .feature-card, .section .purpose-grid article, .section .industry-grid article');
  const reveal = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        reveal.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  targets.forEach((target) => {
    target.classList.add('reveal-item');
    reveal.observe(target);
  });
}
