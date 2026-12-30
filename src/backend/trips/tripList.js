// The published trips that have not started yet, read once for the home page and for the page of one trip.
// Plain backend module (not callable from the browser): the web methods are in trips.web.js.
import wixData from 'wix-data';
import { formatDateRange, formatDuration, formatMoney, isFromToday } from 'backend/shared/format';
import { getPlacesLeft, withLivePlaces } from 'backend/bookings/places';

const TRIPS = 'Trips';
const TRIP_OPTIONS = 'TripOptions';

// "Plus que X places" shows at this many places left, or fewer.
const LOW_PLACES_THRESHOLD = 3;

// A "Tags" field comes back as a list, an empty one as nothing at all.
const toList = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);

function placesBadge(placesLeft) {
  if (placesLeft <= 0) {
    return 'Complet';
  }
  if (placesLeft <= LOW_PLACES_THRESHOLD) {
    return `Plus que ${placesLeft} ${placesLeft > 1 ? 'places' : 'place'}`;
  }
  return `${placesLeft} places`;
}

// "À partir de 290 €" when the trip has several options, otherwise "290 € par personne".
function formatPrice(options) {
  const prices = options.map((option) => Number(option.price)).filter((price) => price > 0);
  if (!prices.length) {
    return '';
  }
  const lowest = formatMoney(Math.min(...prices));
  return options.length > 1 ? `À partir de ${lowest}` : `${lowest} par personne`;
}

function groupOptionsByTrip(options) {
  const byTrip = new Map();
  options.forEach((option) => {
    // A reference field comes back as the referenced item's id.
    const tripId = option.trip && typeof option.trip === 'object' ? option.trip._id : option.trip;
    if (!byTrip.has(tripId)) {
      byTrip.set(tripId, []);
    }
    byTrip.get(tripId).push(option);
  });
  return byTrip;
}

/** The upcoming trips as they are in the CMS (places counted live), and the price lines of a trip. */
export async function loadUpcomingTrips() {
  const [tripsResult, optionsResult] = await Promise.all([
    wixData
      .query(TRIPS)
      .eq('published', true)
      .ascending('startDate')
      .limit(100)
      .find(),
    wixData.query(TRIP_OPTIONS).ascending('sortOrder').limit(1000).find()
  ]);

  // The date is checked here, not in the query: a "Date" field holds text, which a query cannot
  // compare with a Date (it matched nothing).
  const trips = await withLivePlaces(tripsResult.items.filter((trip) => isFromToday(trip.startDate)));

  // Debug line, read it in the Wix Logs.
  console.log(
    `[debug trips] loadUpcomingTrips: ${trips.length} upcoming of ${tripsResult.items.length} published trips, ${optionsResult.items.length} options`
  );

  const byTrip = groupOptionsByTrip(optionsResult.items);
  return { trips, optionsOf: (trip) => byTrip.get(trip._id) || [] };
}

/** A trip as the cards of the site show it. */
export function toTripCard(trip, options) {
  const start = trip.startDate;
  const end = trip.endDate || trip.startDate;
  const placesLeft = getPlacesLeft(trip);

  return {
    _id: trip._id,
    slug: trip.slug,
    title: trip.title,
    image: trip.image,
    detailPageUrl: trip.detailPageUrl,
    level: trip.level,
    activity: trip.activity,
    dates: formatDateRange(start, end),
    duration: formatDuration(start, end),
    guide: trip.guideName || '',
    location: trip.location || '',
    lodging: trip.lodging || '',
    place: [trip.location, trip.lodging].filter(Boolean).join(' · '),
    // Values of the five home page dropdowns (the guide one uses `guide` above).
    filterLevel: toList(trip.filterLevel),
    filterWhen: toList(trip.filterWhen),
    filterDuration: toList(trip.filterDuration),
    filterActivity: toList(trip.filterActivity),
    placesLeft,
    placesBadge: placesBadge(placesLeft),
    isFull: placesLeft === 0,
    priceText: formatPrice(options)
  };
}
