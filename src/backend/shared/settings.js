import wixData from 'wix-data';
import { toStaticFileUrl } from 'backend/shared/format';

// One row in the "Settings" collection, edited by Caroline in her dashboard.
// Anything she leaves empty falls back to these defaults, so the flow still works.
const SETTINGS = 'Settings';

export const DEFAULT_SETTINGS = {
  depositPercent: 30,
  balanceDaysBefore: 31,
  holdDays: 7,
  maxParticipantsPerBooking: 8,
  enabledMethods: ['transfer', 'cheque', 'ancv', 'eusko', 'cash'],
  // Where the e-mail about each new booking goes (typed in the dashboard). Empty: nobody is told.
  notifyEmail: '',
  // Printed on the automatic invoices (backend/invoices/invoices.js). One of the two empty: no invoice is made.
  invoiceSeller: '',
  invoiceVatMention: '',
  ribPdf: '',
  riePdf: '',
  transferInstructions: '',
  chequeInstructions: '',
  ancvInstructions: '',
  euskoInstructions: '',
  cashInstructions: ''
};

// The rules a trip may have for itself: a column of Trips with the same name. An empty one means "as in the settings".
export const TRIP_RULES = ['depositPercent', 'balanceDaysBefore', 'holdDays', 'maxParticipantsPerBooking'];

const isSet = (value) => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));

const chosen = (value) => (Array.isArray(value) ? value.filter(Boolean) : []);

/**
 * The settings as they apply to one trip. Trips.paymentMethods (card, transfer, cheque, ancv, eusko, cash) is the
 * exact list for this trip; empty means the methods of the settings, plus the card.
 */
export function settingsForTrip(settings, trip) {
  const own = {};
  TRIP_RULES.forEach((key) => {
    if (trip && isSet(trip[key])) {
      own[key] = Number(trip[key]);
    }
  });
  const methods = chosen(trip && trip.paymentMethods);
  if (methods.length) {
    own.enabledMethods = methods.filter((method) => method !== 'card');
    own.cardAllowed = methods.includes('card');
    own.generalMethods = settings.enabledMethods;
  }
  return { ...settings, ...own };
}

/** Trips.insuranceIds: the insurances offered for this trip. Empty means all of them. */
export function insurancesForTrip(insurances, trip) {
  const ids = chosen(trip && trip.insuranceIds);
  return ids.length ? insurances.filter((insurance) => ids.includes(insurance._id)) : insurances;
}

export async function getSettings() {
  const { items } = await wixData.query(SETTINGS).limit(1).find({ suppressAuth: true });
  const row = items[0] || {};
  const settings = { ...DEFAULT_SETTINGS };
  Object.keys(DEFAULT_SETTINGS).forEach((key) => {
    const value = row[key];
    if (value !== undefined && value !== null && value !== '') {
      settings[key] = value;
    }
  });
  // The RIB (bank) and the RIE (eusko) as PDFs the customer can download. Empty when none is uploaded.
  settings.ribUrl = toStaticFileUrl(settings.ribPdf);
  settings.rieUrl = toStaticFileUrl(settings.riePdf);
  return settings;
}

/** Caroline's dashboard saves her settings here: the existing row is updated, nothing else is touched. */
export async function saveSettings(changes) {
  const { items } = await wixData.query(SETTINGS).limit(1).find({ suppressAuth: true });
  if (items[0]) {
    await wixData.update(SETTINGS, { ...items[0], ...changes }, { suppressAuth: true });
  } else {
    await wixData.insert(SETTINGS, changes, { suppressAuth: true });
  }
  return getSettings();
}
