// Everything the page of one trip shows (/sejour/<slug>). Plain backend module: getTripDetail in
// trips.web.js is what the page calls. Nothing here is typed in the code when Caroline can change it:
//   Trips            the trip, its technical sheet, meeting point, programme, what is included
//   TripOptions      the prices
//   Guides           the guide (found by Trips.guideName)
//   InfoSections     the title, text and PDF of each "Informations utiles" section, for all trips or only some
//   Insurances, Settings, CancellationTiers   the amounts shown inside those sections
import wixData from 'wix-data';
import {
  addDays,
  dayNumber,
  formatDateRange,
  formatLongDate,
  formatMoney,
  formatWeekday,
  toStaticFileUrl,
  toStaticImageUrl,
  toWebUrl
} from 'backend/shared/format';
import { getPlacesLeft } from 'backend/bookings/places';
import { insuranceCost } from 'backend/bookings/pricing';
import { allowedMethods } from 'backend/bookings/bookingCreate';
import { METHOD_LABELS } from 'backend/payments/paymentMethods';
import { getSettings, insurancesForTrip, settingsForTrip } from 'backend/shared/settings';
import { loadUpcomingTrips, toTripCard } from 'backend/trips/tripList';

const NOT_AVAILABLE = "Ce séjour n'est plus disponible.";
const OTHER_TRIPS = 3;

// Where the two sections that come from the trip itself go, between the rows of InfoSections.
const PROGRAMME_ORDER = 12;
const INCLUDED_ORDER = 14;

const idOf = (value) => (value && typeof value === 'object' ? value._id : value);
const percent = (value) => `${String(value).replace('.', ',')} %`;

// A part that cannot be read must not take the whole page away.
async function readRows(label, query) {
  try {
    return (await query.find({ suppressAuth: true })).items;
  } catch (error) {
    console.error(`[trip detail] could not read ${label}`, (error && error.message) || error);
    return [];
  }
}

// A rich text field can hold tags around nothing.
const hasText = (html) => String(html || '').replace(/<[^>]*>|&nbsp;/g, '').trim() !== '';

function fileOf(value, label) {
  const url = toStaticFileUrl(value);
  return url ? { label, url } : null;
}

// ---------- the parts of the sections (drawn by public/custom-elements/lilika-trip-info.js) ----------

const html = (value) => (hasText(value) ? { type: 'html', html: value } : null);
const title = (text) => ({ type: 'title', text });
const list = (items) => ({ type: 'list', items });
const rows = (lines) => ({ type: 'rows', rows: lines });
const files = (wanted) => (wanted.some(Boolean) ? { type: 'files', files: wanted.filter(Boolean) } : null);

function insuranceParts(insurances, options) {
  const lowest = options[0];
  if (!insurances.length || !lowest) {
    return [];
  }
  const price = Number(lowest.price);
  return [
    title(options.length > 1 ? `Prix par personne, pour la formule à ${formatMoney(price)}` : 'Prix par personne'),
    rows(
      insurances.map((insurance) => ({
        label: insurance.name,
        note: insurance.description || '',
        value: formatMoney(insuranceCost(insurance, price, 1))
      }))
    )
  ];
}

function paymentParts(money, methods) {
  const when = money.payAllNow
    ? ["À l'inscription : la totalité du séjour"]
    : [`À l'inscription : ${money.deposit}`, `Avant le ${money.balanceDate} : le solde`];
  return [list(when), title('Moyens de règlement acceptés'), list(methods.map((method) => METHOD_LABELS[method]))];
}

// The row with 31 means "31 days or more before the trip", the next one goes from its own number up to 30, and so on.
function cancellationParts(tiers) {
  const sorted = [...tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  if (!sorted.length) {
    return [];
  }
  return [
    title('Montant conservé par Lilika si vous annulez'),
    rows(
      sorted.map((tier, index) => {
        const last = index === sorted.length - 1;
        const from = index ? sorted[index - 1].minDaysBefore - 1 : 0;
        let label = `De ${from} à ${tier.minDaysBefore} jours avant le départ`;
        if (index === 0) {
          label = `${tier.minDaysBefore} jours ou plus avant le départ`;
        } else if (last) {
          label = `${from} jours ou moins avant le départ`;
        }
        return { label, note: '', value: percent(tier.feePercent) };
      })
    )
  ];
}

function guideParts(guide) {
  if (!guide) {
    return [];
  }
  const website = toWebUrl(guide.website);
  const links = [
    website && { label: website.replace(/^https?:\/\/(www\.)?|\/$/g, ''), url: website },
    guide.email && { label: guide.email, url: `mailto:${guide.email}` },
    guide.phone && { label: guide.phone, url: `tel:${String(guide.phone).replace(/[^+\d]/g, '')}` }
  ].filter(Boolean);
  return [html(guide.bio), links.length ? { type: 'links', links } : null];
}

function buildSections({ trip, rowsOfCms, guide, insurances, tiers, options, money, methods }) {
  const isFor = (row) => {
    const only = (row.onlyTrips || []).map(idOf);
    const except = (row.exceptTrips || []).map(idOf);
    return (!only.length || only.includes(trip._id)) && !except.includes(trip._id);
  };
  const sections = rowsOfCms.filter(isFor).map((row) => {
    const pdf = fileOf(row.pdf, row.pdfLabel || row.title);
    const parts = {
      documents: () => [files([fileOf(trip.techSheetPdf, 'Fiche technique du séjour'), pdf])],
      guide: () => [...guideParts(guide), files([pdf])],
      insurances: () => [...insuranceParts(insurances, options), files([pdf])],
      payment: () => [...paymentParts(money, methods), files([pdf])],
      cancellation: () => [...cancellationParts(tiers), files([pdf])]
    }[row.sectionKey] || (() => [files([pdf])]);
    return { key: row.sectionKey || 'other', order: Number(row.sortOrder) || 0, title: row.title || '', parts: [html(row.text), ...parts()] };
  });

  sections.push({ key: 'programme', order: PROGRAMME_ORDER, title: 'Programme jour par jour', parts: [html(trip.programme)] });
  const columns = [
    { title: 'Le prix comprend', html: trip.included },
    { title: 'Le prix ne comprend pas', html: trip.notIncluded }
  ].filter((column) => hasText(column.html));
  sections.push({ key: 'included', order: INCLUDED_ORDER, title: 'Ce qui est compris', parts: [columns.length ? { type: 'columns', columns } : null] });

  return sections
    .map((section) => ({ ...section, parts: section.parts.filter(Boolean) }))
    .filter((section) => section.title && section.parts.length)
    .sort((a, b) => a.order - b.order)
    .map(({ key, title: heading, parts }) => ({ key, title: heading, parts }));
}

// ---------- the rest of the page ----------

// When and how much is paid: the same rules as calculateQuote (backend/bookings/pricing.js), in words.
function describeMoney(trip, options, settings) {
  const balanceDate = addDays(trip.startDate, -Number(settings.balanceDaysBefore));
  const fixed = options.filter((option) => Number(option.depositAmount) > 0);
  let deposit = `un acompte de ${percent(settings.depositPercent)}`;
  if (options.length === 1 && fixed.length) {
    deposit = `un acompte de ${formatMoney(Number(fixed[0].depositAmount))} par personne`;
  } else if (fixed.length) {
    const each = options.map((option) => {
      const amount = Number(option.depositAmount) > 0 ? formatMoney(Number(option.depositAmount)) : percent(settings.depositPercent);
      return `${amount} (${option.label})`;
    });
    deposit = `un acompte par personne de ${each.join(' ou ')}`;
  }
  return { payAllNow: dayNumber(new Date()) >= dayNumber(balanceDate), balanceDate: formatLongDate(balanceDate), deposit };
}

function cardHelp({ isFull, options, money }) {
  if (isFull) {
    return 'Nous vous écrivons si une place se libère.';
  }
  if (options.length > 1) {
    return options.map((option) => `${option.label} : ${formatMoney(Number(option.price))}`).join(', ');
  }
  return money.payAllNow ? "La totalité est à régler à l'inscription." : `${money.deposit.replace(/^un a/, 'A')} à l'inscription.`;
}

// "Ce séjour est encadré par Caroline Aphessetche, accompagnatrice diplômée (...)." -> "Accompagnatrice diplômée (...)."
function shortBio(guide) {
  const text = String(guide.bio || '').replace(/<\/p>/g, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const sentence = (/^.*?\.(?=\s|$)/.exec(text) || [text])[0];
  const after = sentence.split(`${guide.fullName}, `)[1] || sentence;
  return after.charAt(0).toUpperCase() + after.slice(1);
}

const meeting = (day, time, place) => ({ when: [formatWeekday(day), time].filter(Boolean).join(', '), place: place || '' });

// The main photo, then the others (Trips.photos, a gallery): `src` is cut to the size of the frame by Wix,
// `original` is the media address that a Wix gallery needs.
function photosOf(trip) {
  const others = (Array.isArray(trip.photos) ? trip.photos : []).map((item) => (typeof item === 'string' ? item : (item && item.type !== 'video' && item.src) || ''));
  const originals = new Map();
  [trip.image, ...others].forEach((original) => {
    const address = toStaticImageUrl(original);
    if (address && !originals.has(address)) {
      originals.set(address, original);
    }
  });
  return [...originals].map(([address, original]) => ({
    src: `${address}/v1/fill/w_1366,h_846,al_c,q_85/lilika.jpg`,
    original,
    alt: trip.title || ''
  }));
}

/** The whole page of one trip. Throws our own sentence when the trip is hidden, over or unknown. */
export async function loadTripDetail(slug) {
  const { trips, optionsOf } = await loadUpcomingTrips();
  const trip = trips.find((one) => one.slug === String(slug || ''));
  if (!trip) {
    throw new Error(NOT_AVAILABLE);
  }

  const [general, rowsOfCms, guides, allInsurances, tiers] = await Promise.all([
    getSettings(),
    readRows('InfoSections', wixData.query('InfoSections').eq('active', true).include('onlyTrips', 'exceptTrips').limit(50)),
    readRows('Guides', wixData.query('Guides').eq('name', trip.guideName || '').limit(1)),
    readRows('Insurances', wixData.query('Insurances').eq('active', true).ascending('sortOrder').limit(20)),
    readRows('CancellationTiers', wixData.query('CancellationTiers').limit(20))
  ]);
  const settings = settingsForTrip(general, trip);
  const insurances = insurancesForTrip(allInsurances, trip);
  const methods = await allowedMethods(settings);

  // The cheapest price first: it is the one shown in big.
  const options = optionsOf(trip).filter((option) => Number(option.price) > 0).sort((a, b) => a.price - b.price);
  const guide = guides[0] || null;
  const card = toTripCard(trip, options);
  const money = describeMoney(trip, options, settings);
  const total = Number(trip.totalPlaces) || 0;
  const end = trip.endDate || trip.startDate;

  // Trips with free places first, in date order.
  const others = trips.filter((one) => one._id !== trip._id);
  const shown = [...others.filter((one) => getPlacesLeft(one) > 0), ...others.filter((one) => getPlacesLeft(one) === 0)].slice(0, OTHER_TRIPS);

  console.log(`[debug trips] getTripDetail: ${trip.slug}, ${rowsOfCms.length} info sections, guide ${guide ? 'found' : 'NOT FOUND'}, ${options.length} prices`);

  return {
    slug: trip.slug,
    title: trip.title || '',
    image: trip.image || '',
    imageUrl: toStaticImageUrl(trip.image),
    photos: photosOf(trip),
    dates: formatDateRange(trip.startDate, end),
    location: card.location,
    lodging: card.lodging,
    level: trip.level || '',
    format: trip.format || '',
    group: total ? `${total} ${total > 9 ? 'pers.' : 'personnes'} max` : '',
    description: String(trip.description || '').trim(),
    guide: guide ? { name: guide.fullName || guide.name, text: shortBio(guide), photo: guide.photo || trip.guidePhoto || '' } : null,
    isFull: card.isFull,
    places: card.isFull ? 'Complet' : `${card.placesLeft} sur ${total}`,
    price: options.length ? formatMoney(Number(options[0].price)) : '',
    priceNote: options.length > 1 ? `par pers. (${options[0].label})` : 'par personne',
    priceText: card.priceText,
    help: cardHelp({ isFull: card.isFull, options, money }),
    start: meeting(trip.startDate, trip.startTime, trip.startPlace || trip.location),
    end: meeting(end, trip.endTime, trip.endPlace || trip.startPlace || trip.location),
    sections: buildSections({ trip, rowsOfCms, guide, insurances, tiers, options, money, methods }),
    others: shown.map((one) => {
      const other = toTripCard(one, optionsOf(one));
      return { _id: other._id, slug: other.slug, title: other.title, image: other.image, dates: other.dates, price: other.priceText.replace(' par personne', '') };
    })
  };
}
