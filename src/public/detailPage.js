// Fills the dynamic page "Detail" (/sejour/<slug>, collection Trips) with one trip. The flow of the site is:
// home page (list) > this page > /reservation (booking or waiting list).
//
// EDITOR: the page uses the IDs Wix gave when it was designed (#text278, #button20...), listed in ELEMENTS below.
// If an element is deleted and made again it gets a new ID: change it here.
// The section "Informations utiles" is the custom element #customElement1:
//   Choose Source > Velo file > lilika-trip-info.js, tag name: lilika-trip-info
// Several photos: an element with the ID #tripPhotos on the main photo, same size. Two kinds work:
//   a Wix gallery (set it "Hidden" so its sample photos never show), or
//   a custom element (lilika-trip-photos.js, tag lilika-trip-photos).
// Without it, the page shows the main photo only.
import wixLocation from 'wix-location-frontend';
import wixSeo from 'wix-seo-frontend';
import wixWindow from 'wix-window-frontend';
import { getTripDetail, getTrips } from 'backend/trips/trips.web';
import { bookingPath, detailPath, goTo } from 'public/links.js';

const INFO_ELEMENT = '#customElement1';
const PHOTOS_ELEMENT = '#tripPhotos';
const OPEN_ALL = '#button21';

// Debug logs (temporary): open the browser console (F12) and look for "[debug detail]". Set DEBUG to false to silence them.
const DEBUG = true;
const debug = (...args) => {
  if (DEBUG) {
    console.log('[debug detail]', ...args);
  }
};

// Which text is which. The IDs say nothing, so each text is recognised by the sample text it has in the editor;
// `id` is used when the sample text is not recognised. The expressions also match the real values.
const TIME = /\d{1,2}\s?h\s?\d{0,2}/;
const TEXT_GROUPS = [
  {
    price: { id: '#text273', like: /^[\d\s\u00a0\u202f,.]+€$/ },
    priceNote: { id: '#text274', like: /^par pers/i },
    placesLabel: { id: '#text275', like: /^places$/i },
    places: { id: '#text276', like: /^complet$|^\d+ (sur|places?)/i }
  },
  {
    level: { id: '#text282', like: /^(facile|moyen|difficile|niveau)/i },
    format: { id: '#text283', like: /étoile|itinéran/i },
    group: { id: '#text284', like: /max$/i },
    location: { id: '#text280' },
    lodging: { id: '#text281' }
  },
  {
    guideName: { id: '#text287', like: /^avec /i },
    guideText: { id: '#text291' }
  },
  {
    startWhen: { id: '#text297', like: TIME },
    startLabel: { id: '#text296' },
    startPlace: { id: '#text298' }
  },
  {
    endWhen: { id: '#text300', like: TIME },
    endLabel: { id: '#text299' },
    endPlace: { id: '#text301' }
  },
  {
    closingTitle: { id: '#text303', like: /^(this stay|ce séjour|envie)/i },
    closingText: { id: '#text304' }
  }
];
const OTHER_TEXTS = {
  title: { id: '#text307' },
  price: { id: '#text309', like: /€/ },
  dates: { id: '#text308', like: /^(from|du|le) .*\d{4}$/i }
};

// The icon and the text of a detail are one group: an empty detail hides its icon too.
const DETAIL_GROUPS = { '#text280': '#group2', '#text281': '#group3', '#text282': '#group4', '#text283': '#group5', '#text284': '#group6' };

// Everything that has no sense without a trip.
const TRIP_PARTS = [
  '#image103', PHOTOS_ELEMENT, '#box1', '#group2', '#group3', '#group4', '#group5', '#group6', '#text285', '#box2', '#text292', '#box3',
  '#text302', OPEN_ALL, INFO_ELEMENT, '#box4', '#group12'
];

// Each element is handled on its own: a missing one never stops the rest of the page.
function attempt(label, work) {
  try {
    return work();
  } catch (error) {
    console.error('[debug detail] ERROR', label, '| message:', error && error.message);
    return undefined;
  }
}

/** Decides which ID plays which role in a group of texts: by its sample text first, then by its number. */
export function matchTexts($item, group) {
  const free = Object.values(group).map((role) => role.id);
  const found = {};
  const take = (name, id) => {
    found[name] = id;
    free.splice(free.indexOf(id), 1);
  };
  const sample = (id) => String(attempt(`reading ${id}`, () => $item(id).text) || '').trim();
  Object.entries(group).forEach(([name, role]) => {
    const id = role.like && free.find((one) => role.like.test(sample(one)));
    if (id) {
      take(name, id);
    }
  });
  Object.entries(group).forEach(([name, role]) => {
    if (!found[name]) {
      take(name, free.includes(role.id) ? role.id : free[0]);
    }
  });
  return found;
}

export async function initDetailPage($w) {
  const slug = await chosenSlug();
  debug('page ready | trip in the address:', JSON.stringify(slug));

  const setText = (id, text) => attempt(`text of ${id}`, () => { $w(id).text = text || ''; });
  const setLabel = (id, label) => attempt(`label of ${id}`, () => { $w(id).label = label; });
  const onClick = (id, run) => attempt(`click on ${id}`, () => $w(id).onClick(run));

  const ids = Object.assign({}, ...TEXT_GROUPS.map((group) => matchTexts($w, group)));
  debug('texts recognised:', JSON.stringify(ids));

  // The words that are the same for every trip.
  setLabel('#button19', 'Tous les séjours');
  setText(ids.placesLabel, 'Places');
  setText('#text292', 'Rendez-vous');
  setText(ids.startLabel, 'Début');
  setText(ids.endLabel, 'Fin');
  setText('#text302', 'Informations utiles');
  setText('#text305', 'Partager');
  setLabel('#button23', 'WhatsApp');
  setLabel('#button24', 'Facebook');
  setLabel('#button25', 'Copier le lien');
  setText('#text306', 'Autres séjours');
  onClick('#button19', () => goTo('/'));

  let trip;
  try {
    trip = await getTripDetail(slug);
    if (trip.failed) {
      throw new Error(trip.message);
    }
  } catch (error) {
    console.error('[debug detail] ERROR the trip could not be loaded | message:', error && error.message);
    showNoTrip($w, slug ? (trip && trip.message) || 'Impossible de charger ce séjour pour le moment.' : 'Aucun séjour sélectionné.');
    return;
  }
  debug('trip received:', trip.slug, '| full:', trip.isFull, '| sections:', trip.sections.map((section) => section.key).join(', '));

  // The top of the page.
  if (trip.image) {
    attempt('main photo', () => {
      $w('#image103').src = trip.image;
      $w('#image103').alt = trip.title;
    });
  }
  attempt('photos', () => {
    const gallery = $w(PHOTOS_ELEMENT);
    const isWixGallery = /gallery/i.test(String(gallery.type || ''));
    if (!trip.photos.length) {
      debug('this trip has no photo');
      if (isWixGallery) {
        gallery.hide();
      }
    } else if (isWixGallery) {
      gallery.items = trip.photos.map((photo) => ({ type: 'image', src: photo.original, alt: photo.alt }));
      gallery.show();
      $w('#image103').hide();
      debug('Wix gallery filled | photos:', trip.photos.length);
    } else if (typeof gallery.setAttribute === 'function') {
      gallery.setAttribute('photos', JSON.stringify(trip.photos.map(({ src, alt }) => ({ src, alt }))));
      $w('#image103').hide();
      debug('photo element filled | photos:', trip.photos.length);
    } else {
      debug('no gallery on the page (#tripPhotos): only the main photo is shown');
    }
  });
  setText('#text278', trip.title);
  setText('#text279', trip.dates);
  ['location', 'lodging', 'level', 'format', 'group'].forEach((name) => {
    if (trip[name]) {
      setText(ids[name], trip[name]);
    } else {
      attempt(`hiding ${name}`, () => $w(DETAIL_GROUPS[ids[name]]).hide());
    }
  });
  setText('#text285', trip.description);

  if (trip.guide) {
    setText(ids.guideName, `Avec ${trip.guide.name}`);
    setText(ids.guideText, trip.guide.text);
    if (trip.guide.photo) {
      attempt('guide photo', () => {
        $w('#image104').src = trip.guide.photo;
        $w('#image104').alt = trip.guide.name;
      });
    }
  } else {
    attempt('hiding the guide', () => $w('#box2').collapse());
  }

  // The booking card. A price of four figures is wider than its box: spaces that do not break keep the next text away.
  setText('#text272', trip.dates);
  setText(ids.price, trip.price);
  setText(ids.priceNote, `${trip.price.length > 6 ? '\u00a0'.repeat(6) : ''}${trip.priceNote}`);
  setText(ids.places, trip.places);
  setLabel('#button20', trip.isFull ? "Rejoindre la liste d'attente" : 'Réserver');
  setText('#text277', trip.help);

  setText(ids.startWhen, trip.start.when);
  setText(ids.startPlace, trip.start.place);
  setText(ids.endWhen, trip.end.when);
  setText(ids.endPlace, trip.end.place);

  setText(ids.closingTitle, trip.isFull ? 'Ce séjour est complet' : 'Envie de partir ?');
  setText(ids.closingText, trip.isFull ? 'Laissez vos coordonnées, nous vous prévenons si une place se libère.' : `${trip.dates}, ${trip.priceText.replace(/^À/, 'à')}`);
  setLabel('#button22', trip.isFull ? "Liste d'attente" : 'Réserver');

  // The booking page offers the waiting list by itself when the trip is full.
  ['#button20', '#button22'].forEach((id) => onClick(id, () => goTo(bookingPath(trip.slug))));

  setUpSections($w, trip.sections);
  setUpSharing($w, trip, { setLabel, onClick });
  setUpOthers($w, trip.others);
}

// The trip of the address: /sejour/<slug>, or ?trip=<slug> as on the booking page. Only a dynamic page has a prefix
// ("sejour"); its path is then the slug. In the Preview of the editor without a trip, the first one is shown.
async function chosenSlug() {
  const path = wixLocation.path || [];
  const slug = String(wixLocation.query.trip || (wixLocation.prefix && path[path.length - 1]) || '');
  if (slug || wixWindow.viewMode !== 'Preview') {
    return slug;
  }
  try {
    const [first] = await getTrips();
    return first ? first.slug : '';
  } catch (error) {
    return '';
  }
}

function showNoTrip($w, message) {
  attempt('message', () => {
    $w('#text278').text = message;
    $w('#text279').text = 'Retrouvez tous nos séjours sur la page d\'accueil.';
  });
  TRIP_PARTS.forEach((id) => attempt(`hiding ${id}`, () => $w(id).collapse()));
  attempt('hiding the other trips', () => $w('#section1').collapse());
}

// ---------- Informations utiles ----------

function setUpSections($w, sections) {
  const element = $w(INFO_ELEMENT);
  if (!element || typeof element.setAttribute !== 'function') {
    console.error('[debug detail] ERROR: no custom element has the ID', INFO_ELEMENT);
    return;
  }
  let allOpen = false;
  attempt('open all', () => {
    $w(OPEN_ALL).label = 'Tout ouvrir';
    $w(OPEN_ALL).onClick(() => element.setAttribute('open-all', `${allOpen ? 'no' : 'yes'} ${Date.now()}`));
  });
  element.on('openChange', (event) => {
    allOpen = Boolean(event.detail && event.detail.allOpen);
    attempt('open all', () => { $w(OPEN_ALL).label = allOpen ? 'Tout fermer' : 'Tout ouvrir'; });
  });
  // Wix re-measures a custom element after an attribute is set, so the page follows its height.
  element.on('contentResize', () => element.setAttribute('ping', String(Date.now())));
  element.setAttribute('sections', JSON.stringify(sections));
}

// ---------- share ----------

function setUpSharing($w, trip, { setLabel, onClick }) {
  const address = `https://www.lilika.fr${detailPath(trip.slug)}`;
  const shareLinks = {
    '#button23': `https://wa.me/?text=${encodeURIComponent(`${trip.title}, ${trip.dates} : ${address}`)}`,
    '#button24': `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(address)}`
  };
  Object.entries(shareLinks).forEach(([id, link]) => attempt(`link of ${id}`, () => {
    $w(id).link = link;
    $w(id).target = '_blank';
  }));
  onClick('#button25', async () => {
    try {
      await wixWindow.copyToClipboard(address);
      setLabel('#button25', 'Lien copié');
      setTimeout(() => setLabel('#button25', 'Copier le lien'), 2500);
    } catch (error) {
      debug('the link could not be copied', error && error.message);
    }
  });

  // What Google, WhatsApp and Facebook read. Every trip has the same page, so each needs its own address here.
  attempt('page title and preview', () => {
    wixSeo.setTitle(`${trip.title} | Lilika`);
    wixSeo.setLinks([{ rel: 'canonical', href: address }]);
    const tags = [
      { name: 'description', content: trip.description.slice(0, 300) },
      { property: 'og:title', content: trip.title },
      { property: 'og:description', content: `${trip.dates}. ${trip.description}`.slice(0, 300) },
      { property: 'og:url', content: address }
    ];
    if (trip.imageUrl) {
      tags.push({ property: 'og:image', content: `${trip.imageUrl}/v1/fill/w_1200,h_630,al_c,q_85/lilika.jpg` });
    }
    wixSeo.setMetaTags(tags);
  });
}

// ---------- other trips ----------

function setUpOthers($w, others) {
  attempt('other trips', () => {
    if (!others.length) {
      $w('#section1').collapse();
      return;
    }
    let ids = null;
    $w('#repeater1').onItemReady(($item, trip) => {
      // Every card has the same sample texts: they are recognised once, on the first card.
      ids = ids || matchTexts($item, OTHER_TEXTS);
      const values = { title: trip.title, dates: trip.dates, price: trip.price };
      Object.keys(values).forEach((name) => attempt(`card ${name}`, () => { $item(ids[name]).text = values[name]; }));
      attempt('card photo', () => {
        if (trip.image) {
          $item('#image105').src = trip.image;
        }
        $item('#image105').alt = trip.title;
      });
      ['#image105', ids.title].forEach((id) => attempt(`click on ${id}`, () => $item(id).onClick(() => goTo(detailPath(trip.slug)))));
    });
    $w('#repeater1').data = others;
  });
}
