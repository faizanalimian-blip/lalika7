import { Permissions, webMethod } from 'wix-web-module';
import wixData from 'wix-data';
import { answer } from 'backend/shared/answer';
import { isFromToday, toDate } from 'backend/shared/format';
import { loadUpcomingTrips, toTripCard } from 'backend/trips/tripList';
import { loadTripDetail } from 'backend/trips/tripDetail';

const TRIPS = 'Trips';
const TRIP_OPTIONS = 'TripOptions';

/**
 * Published trips that have not started yet, shaped for the listing repeater.
 * Filtering by level, activity and month is done on the page from this one list.
 */
export const getTrips = webMethod(Permissions.Anyone, async () => {
  const { trips, optionsOf, guidePhotoOf } = await loadUpcomingTrips();
  return trips.map((trip) => ({ ...toTripCard(trip, optionsOf(trip)), guidePhoto: guidePhotoOf(trip) }));
});

/** Everything the page "Detail" (/sejour/<slug>) shows for one trip. */
export const getTripDetail = webMethod(Permissions.Anyone, async (slug) => answer(() => loadTripDetail(slug)));

/**
 * TEMPORARY, for debugging the home page: how many rows each step of getTrips sees.
 * Remove it together with the "[debug home]" logs of the page "Séjours 2027".
 */
export const getTripsDebug = webMethod(Permissions.Anyone, async () => {
  try {
    const [trips, publishedResult, options] = await Promise.all([
      wixData.query(TRIPS).count(),
      wixData.query(TRIPS).eq('published', true).limit(100).find(),
      wixData.query(TRIP_OPTIONS).count()
    ]);
    const result = {
      today: new Date().toISOString().slice(0, 10),
      trips,
      published: publishedResult.items.length,
      upcoming: publishedResult.items.filter((trip) => isFromToday(trip.startDate)).length,
      options,
      sample: publishedResult.items.slice(0, 3).map((trip) => ({
        title: trip.title,
        startDate: String(trip.startDate),
        startDateType: trip.startDate instanceof Date ? 'Date' : typeof trip.startDate,
        readAs: toDate(trip.startDate).toISOString()
      }))
    };
    console.log('[debug trips] getTripsDebug:', JSON.stringify(result));
    return result;
  } catch (error) {
    console.error('[debug trips] getTripsDebug failed', error);
    return { error: String((error && error.message) || error) };
  }
});
