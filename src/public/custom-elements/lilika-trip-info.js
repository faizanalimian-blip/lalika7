// Custom element of the page "Detail": the "Informations utiles" sections that open and close.
//   in:  attributes   sections   (JSON made by backend/trips/tripDetail.js, buildSections)
//                     open-all   ("yes <time>" or "no <time>": the button "Tout ouvrir" of the page)
//   out: events       openChange (detail.allOpen), contentResize (the page answers with a "ping" attribute)
// Editor: tag name `lilika-trip-info`, element ID `customElement1`. The page code is public/detailPage.js.
const TAG = 'lilika-trip-info';

// Debug logs (temporary): open the browser console (F12) and look for "[debug trip info]". Set DEBUG to false to silence them.
const DEBUG = true;
const debug = (...args) => {
  if (DEBUG) {
    console.log('[debug trip info]', ...args);
  }
};

const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600&family=Raleway:wght@400;500;600;700&display=swap';

const ICONS = {
  documents: '<path d="M6 3.5h8l4 4v13H6Z"/><path d="M14 3.5v4h4M9 12.5h6M9 16h6"/>',
  programme: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
  included: '<path d="m4 6.500 1.500 1.500L8 5M4 13.500 5.500 15 8 12M11.500 7H20M11.500 14H20"/>',
  flight: '<path d="M10.500 13.500 3 11l1.500-1.500 7 .5 5-5.500c1-1 3-1.500 3.500-1s0 2.500-1 3.500l-5.500 5 .5 7L12.500 21Z"/>',
  guide: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500"/>',
  transport: '<path d="M4 16.500v-4l2-5.500h12l2 5.500v4Z"/><path d="M4 12.500h16M6 16.500V19M18 16.500V19"/>',
  insurances: '<path d="M12 3 5 6v5.500c0 4.200 2.900 7.600 7 9.500 4.100-1.900 7-5.300 7-9.500V6Z"/>',
  payment: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.500h18"/>',
  cancellation: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a5.500 5.500 0 0 1 0 11H8"/>',
  other: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8h.01"/>',
  arrow: '<path d="m6 9.500 6 6 6-6"/>',
  download: '<path d="M12 4v11M7.500 11l4.500 4.500L16.500 11M5 19.500h14"/>'
};
const icon = (name, extra = '') =>
  `<svg class="icon ${extra}" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.other}</svg>`;

function esc(value) {
  return String(value == null ? '' : value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
}

const safeHref = (url) => (/^(https?:\/\/|mailto:|tel:)\S+$/i.test(String(url || '').trim()) ? String(url).trim() : '');

// The rich texts are typed by people in the CMS: only plain text tags are kept, without their styles.
const KEPT_TAGS = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'A']);
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE', 'NOSCRIPT']);
function cleanHtml(html) {
  const write = (node) => {
    if (node.nodeType === 3) {
      return esc(node.nodeValue);
    }
    if (node.nodeType !== 1 || DROPPED_TAGS.has(node.tagName)) {
      return '';
    }
    const inside = [...node.childNodes].map(write).join('');
    if (/^H[1-6]$/.test(node.tagName)) {
      return `<p><strong>${inside}</strong></p>`;
    }
    if (!KEPT_TAGS.has(node.tagName)) {
      return inside;
    }
    const tag = node.tagName.toLowerCase();
    if (tag === 'br') {
      return '<br>';
    }
    if (tag === 'a') {
      const href = safeHref(node.getAttribute('href'));
      return href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${inside}</a>` : inside;
    }
    return `<${tag}>${inside}</${tag}>`;
  };
  const page = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return [...page.body.childNodes].map(write).join('');
}

const PARTS = {
  html: (part) => `<div class="text">${cleanHtml(part.html)}</div>`,
  title: (part) => `<p class="title">${esc(part.text)}</p>`,
  list: (part) => `<div class="text"><ul>${part.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></div>`,
  rows: (part) =>
    `<dl class="rows">${part.rows
      .map((row) => `<div><dt>${esc(row.label)}${row.note ? `<small>${esc(row.note)}</small>` : ''}</dt><dd>${esc(row.value)}</dd></div>`)
      .join('')}</dl>`,
  columns: (part) =>
    `<div class="columns">${part.columns.map((column) => `<div class="text"><p class="title">${esc(column.title)}</p>${cleanHtml(column.html)}</div>`).join('')}</div>`,
  links: (part) =>
    `<p class="links">${part.links
      .filter((link) => safeHref(link.url))
      .map((link) => `<a href="${esc(safeHref(link.url))}" target="_blank" rel="noopener">${esc(link.label)}</a>`)
      .join('')}</p>`,
  files: (part) =>
    `<div class="files">${part.files
      .filter((file) => safeHref(file.url))
      .map((file) => `<a class="file" href="${esc(safeHref(file.url))}" target="_blank" rel="noopener"><span class="pdf" aria-hidden="true">PDF</span><span class="name">${esc(file.label)}</span>${icon('download')}</a>`)
      .join('')}</div>`
};

const CSS = `
:host {
  display: block; width: 100%;
  --orange: #DB7414; --orange-dark: #924D0D; --orange-soft: #FDF3EA; --orange-light: #F7D1AC;
  --ink: #111; --text: #404040; --muted: #6B6B6B; --line: #E5E5E5;
  font-family: 'Raleway', system-ui, -apple-system, 'Segoe UI', sans-serif; font-feature-settings: 'lnum';
  font-size: 16px; line-height: 1.6; color: var(--text); -webkit-font-smoothing: antialiased;
}
*, *::before, *::after { box-sizing: border-box; }
p, ul, ol, dl, dd { margin: 0; }
a { color: var(--orange-dark); }
a:focus-visible, summary:focus-visible { outline: 3px solid rgba(219, 116, 20, 0.45); outline-offset: -3px; }
.icon { flex: none; color: var(--orange); }
/* The padding leaves room for the shadow of the cards, which would be cut at the edge of the element. */
.wrap { display: grid; gap: 12px; padding: 2px 2px 10px; }
details { background: #fff; border-radius: 12px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.07); overflow: hidden; }
summary { display: flex; align-items: center; gap: 16px; padding: 18px 22px; cursor: pointer; list-style: none; font-weight: 700; color: var(--ink); }
summary::-webkit-details-marker { display: none; }
summary:hover { background: var(--orange-soft); }
.arrow { margin-left: auto; transition: transform 0.2s; }
details[open] .arrow { transform: rotate(180deg); }
.body { padding: 4px 22px 24px 60px; }
.body > * + * { margin-top: 16px; }
.text > * + * { margin-top: 12px; }
.text strong, .text b, .title { color: var(--ink); font-weight: 700; }
.text ul { list-style: none; padding: 0; }
.text ol { padding-left: 20px; }
.text li + li { margin-top: 6px; }
.text ul > li { position: relative; padding-left: 20px; }
.text ul > li::before { content: ''; position: absolute; left: 2px; top: 0.62em; width: 7px; height: 7px; border-radius: 50%; background: var(--orange); }
.programme .text p + p { margin-top: 4px; }
.programme .text p.day:not(:first-child) { margin-top: 20px; padding-top: 18px; border-top: 1px solid var(--line); }
.columns { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
.rows > div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 11px 0; border-bottom: 1px solid var(--line); }
.rows > div:last-child { border-bottom: 0; }
.rows small { display: block; font-size: 14px; color: var(--muted); }
.rows dd { font-weight: 700; color: var(--ink); white-space: nowrap; }
.body > .title + .rows { margin-top: 4px; }
.links { display: flex; flex-wrap: wrap; gap: 8px 20px; font-weight: 600; overflow-wrap: anywhere; }
.files { display: grid; gap: 10px; }
.file { display: flex; align-items: center; gap: 16px; padding: 12px 16px; border: 1px solid #CFCFCF; border-radius: 10px; text-decoration: none; color: var(--ink); font-weight: 700; transition: border-color 0.15s, background 0.15s; }
.file:hover { border-color: var(--orange); background: var(--orange-soft); }
.pdf { flex: none; width: 40px; height: 44px; border-radius: 5px; background: var(--orange-soft); border: 1px solid var(--orange-light); color: var(--orange-dark); font: 600 13px/42px 'Oswald', sans-serif; text-align: center; }
.name { min-width: 0; overflow-wrap: anywhere; }
.file .icon { margin-left: auto; }
.wrap.narrow summary { padding: 16px; gap: 12px; }
.wrap.narrow .body { padding: 4px 16px 20px; }
.wrap.narrow .columns { grid-template-columns: minmax(0, 1fr); }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;

class LilikaTripInfo extends HTMLElement {
  static get observedAttributes() {
    return ['sections', 'open-all'];
  }

  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    this._root.innerHTML = `<style>${CSS}</style><div class="wrap"></div>`;
    this._wrap = this._root.querySelector('.wrap');
    // "toggle" does not bubble, so it is caught on its way down.
    this._wrap.addEventListener('toggle', () => this._reportOpen(), true);
  }

  connectedCallback() {
    debug('connected');
    // Browsers ignore @font-face inside a shadow root, so the fonts are linked once in the page head.
    if (document.head && !document.querySelector('link[data-lilika-fonts]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = FONTS_URL;
      link.setAttribute('data-lilika-fonts', '');
      document.head.appendChild(link);
    }
    if (typeof ResizeObserver !== 'undefined') {
      this._resizer = new ResizeObserver(() => this._measure());
      this._resizer.observe(this._wrap);
    }
  }

  disconnectedCallback() {
    if (this._resizer) {
      this._resizer.disconnect();
    }
  }

  attributeChangedCallback(name, oldValue, value) {
    if (!value || value === oldValue) {
      return;
    }
    if (name === 'sections') {
      this._draw(value);
    } else {
      const open = value.startsWith('yes');
      this._all().forEach((section) => { section.open = open; });
    }
  }

  _all() {
    return [...this._wrap.querySelectorAll('details')];
  }

  _draw(json) {
    let sections = [];
    try {
      sections = JSON.parse(json);
    } catch (error) {
      console.error('[debug trip info] ERROR the sections could not be read', error && error.message);
    }
    this._wrap.innerHTML = sections
      .map(
        (section) => `<details class="${esc(section.key)}"><summary>${icon(section.key)}<span>${esc(section.title)}</span>${icon('arrow', 'arrow')}</summary><div class="body">${section.parts
          .map((part) => (PARTS[part.type] ? PARTS[part.type](part) : ''))
          .join('')}</div></details>`
      )
      .join('');
    // In the programme, a paragraph that is only bold text is the title of a day.
    this._wrap.querySelectorAll('.programme .text p').forEach((line) => {
      const bold = line.querySelector('strong, b');
      line.classList.toggle('day', Boolean(bold) && bold.textContent.trim() === line.textContent.trim());
    });
    debug('drawn:', sections.length, 'sections');
  }

  _reportOpen() {
    const sections = this._all();
    this._send('openChange', { allOpen: sections.length > 0 && sections.every((section) => section.open) });
  }

  // Wix re-measures a custom element only after an attribute is set, so the page answers this event with one.
  _measure() {
    const { width, height } = this._wrap.getBoundingClientRect();
    this._wrap.classList.toggle('narrow', width < 520);
    if (Math.abs(height - (this._height || 0)) >= 1) {
      this._height = height;
      this._send('contentResize', { height: Math.round(height) });
    }
  }

  _send(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }
}

if (!customElements.get(TAG)) {
  customElements.define(TAG, LilikaTripInfo);
}
