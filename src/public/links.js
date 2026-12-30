// The addresses of our own pages, in one place.
import wixLocation from 'wix-location-frontend';

export const DETAIL_PATH = '/detail';
export const BOOKING_PATH = '/reservation';

export const detailPath = (slug) => `${DETAIL_PATH}?trip=${encodeURIComponent(slug)}`;
export const bookingPath = (slug) => `${BOOKING_PATH}?trip=${encodeURIComponent(slug)}`;

/** Opens a page of the site. On the test site (?rc=test-site) the next page is opened on the test site too. */
export function goTo(path) {
  const onTestSite = wixLocation.query.rc === 'test-site';
  wixLocation.to(onTestSite ? `${path}${path.includes('?') ? '&' : '?'}rc=test-site` : path);
}
