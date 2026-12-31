// Custom element of the page "Detail": the photos of the trip, one at a time, with arrows (or a swipe on a phone).
//   in:  attribute   photos   (JSON: [{ src, alt }], made by backend/trips/tripDetail.js)
// Editor: tag name `lilika-trip-photos`, element ID `tripPhotos`, placed on the main photo with the same size.
// The page code (public/detailPage.js) then hides the single photo under it.
const TAG = 'lilika-trip-photos';

function esc(value) {
  return String(value == null ? '' : value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
}

const arrow = (path) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

const CSS = `
:host { display: block; width: 100%; font-family: 'Raleway', system-ui, -apple-system, 'Segoe UI', sans-serif; font-feature-settings: 'lnum'; }
*, *::before, *::after { box-sizing: border-box; }
.frame { position: relative; aspect-ratio: 683 / 423; border-radius: 12px; overflow: hidden; background: #EFEFEF; }
.track { display: flex; height: 100%; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.track::-webkit-scrollbar { display: none; }
.track:focus-visible { outline: 3px solid rgba(219, 116, 20, 0.6); outline-offset: -3px; }
.track img { flex: 0 0 100%; width: 100%; height: 100%; object-fit: cover; scroll-snap-align: start; scroll-snap-stop: always; display: block; }
button { position: absolute; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: rgba(255, 255, 255, 0.92); color: #924D0D; display: grid; place-items: center; cursor: pointer; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25); }
button:hover { background: #fff; color: #DB7414; }
button:focus-visible { outline: 3px solid #DB7414; outline-offset: 2px; }
.previous { left: 14px; }
.next { right: 14px; }
.count { position: absolute; right: 14px; bottom: 14px; padding: 5px 12px; border-radius: 99px; background: rgba(0, 0, 0, 0.62); color: #fff; font-size: 14px; font-weight: 600; line-height: 1.3; }
`;

class LilikaTripPhotos extends HTMLElement {
  static get observedAttributes() {
    return ['photos'];
  }

  constructor() {
    super();
    this._root = this.attachShadow({ mode: 'open' });
    this._root.innerHTML = `<style>${CSS}</style><div class="frame"></div>`;
    this._frame = this._root.querySelector('.frame');
  }

  attributeChangedCallback(name, oldValue, value) {
    if (value && value !== oldValue) {
      this._draw(value);
    }
  }

  _draw(json) {
    let photos = [];
    try {
      photos = JSON.parse(json).filter((photo) => /^https:\/\//.test(photo.src));
    } catch (error) {
      console.error('[debug trip photos] ERROR the photos could not be read', error && error.message);
    }
    const many = photos.length > 1;
    this._frame.innerHTML = `<div class="track"${many ? ' tabindex="0" role="group" aria-label="Photos du séjour"' : ''}>${photos
      .map((photo, index) => `<img src="${esc(photo.src)}" alt="${esc(photo.alt)}"${index ? ' loading="lazy"' : ''} draggable="false">`)
      .join('')}</div>${
      many
        ? `<button type="button" class="previous" aria-label="Photo précédente">${arrow('M15 5l-7 7 7 7')}</button><button type="button" class="next" aria-label="Photo suivante">${arrow('M9 5l7 7-7 7')}</button><div class="count" aria-live="polite"></div>`
        : ''
    }`;
    if (!many) {
      return;
    }
    const track = this._frame.querySelector('.track');
    const count = this._frame.querySelector('.count');
    const current = () => Math.round(track.scrollLeft / (track.clientWidth || 1));
    const show = () => {
      const text = `${current() + 1} / ${photos.length}`;
      if (count.textContent !== text) {
        count.textContent = text;
      }
    };
    // After the last photo comes the first one again.
    const move = (step) => {
      const next = (current() + step + photos.length) % photos.length;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({ left: next * track.clientWidth, behavior: calm || Math.abs(next - current()) > 1 ? 'auto' : 'smooth' });
    };
    this._frame.querySelector('.previous').addEventListener('click', () => move(-1));
    this._frame.querySelector('.next').addEventListener('click', () => move(1));
    track.addEventListener('scroll', show, { passive: true });
    track.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        move(event.key === 'ArrowLeft' ? -1 : 1);
      }
    });
    show();
  }
}

if (!customElements.get(TAG)) {
  customElements.define(TAG, LilikaTripPhotos);
}
