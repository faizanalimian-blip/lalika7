// Automatic invoices: one for each payment received, card or not. Each one is a row of the collection "Invoices"
// (admins only) that keeps everything printed on it, and the PDF is drawn from that row when somebody opens it.
//
// OFF until the two fields of the dashboard are filled in (Paramètres > Factures): Settings.invoiceSeller (who sells,
// SIRET, address) and Settings.invoiceVatMention (the sentence about VAT, which only Caroline or her accountant knows).
//
// Numbers follow each other without a gap (F-2027-0001, F-2027-0002...): the number is also the _id of the row, and
// two rows cannot have the same _id. Test card payments have their own numbers (TEST-2027-0001).
import wixData from 'wix-data';
import { BOOKINGS, PARTICIPANTS, PAYMENTS, TRIPS, getLead, getRow } from 'backend/bookings/bookingData';
import { round2 } from 'backend/bookings/pricing';
import { secureToken } from 'backend/payments/balance';
import { METHOD_IN_SENTENCE } from 'backend/payments/paymentMethods';
import { formatDateRange, formatLongDate } from 'backend/shared/format';
import { getSettings } from 'backend/shared/settings';
import { SITE_URL, sendInvoiceEmail } from 'backend/emails/emails';
import { euros, invoicePdf } from 'backend/invoices/invoicePdf';

export const INVOICES = 'Invoices';
const CENT = 0.005;
const KEY_PATTERN = /^[A-Za-z0-9_-]{20,100}$/;
// Written by backend/payments/payments.js in the note of a payment.
const TO_REFUND = /à rembourser/i;
const FROM_TEST = /Systempay TEST/;

const idOf = (value) => (value && typeof value === 'object' ? value._id : value);
const lines = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);

export const invoicesReady = (settings) => Boolean(lines(settings.invoiceSeller).length && String(settings.invoiceVatMention || '').trim());

/** The day in France, "2027-01-05". */
export function dayInFrance(date = new Date()) {
  const parts = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date)
    .forEach((part) => {
      parts[part.type] = part.value;
    });
  return `${parts.year}-${parts.month}-${parts.day}`;
}

async function customerLines(booking) {
  const lead = await getLead(booking);
  const { items } = await wixData.query(PARTICIPANTS).eq('booking', booking._id).eq('isLead', true).limit(1).find({ suppressAuth: true });
  const person = items[0] || {};
  const name = `${lead.firstName} ${lead.lastName}`.trim() || booking.leadName || '';
  // The address is only asked with an insurance.
  return [name, person.address, `${person.postalCode || ''} ${person.city || ''}`].map((line) => String(line || '').trim()).filter(Boolean);
}

/** Everything printed on the invoice, except its number. */
export function invoiceContent({ booking, trip, payment, before, customer, settings, isTest, day }) {
  const people = Number(booking.participantsCount) || 1;
  const tripTotal = Number(booking.tripTotal) || 0;
  const discount = Number(booking.discountAmount) || 0;
  const insurance = Number(booking.insuranceAmount) || 0;
  const total = Number(booking.total) || 0;
  const amount = Number(payment.amount) || 0;
  const paidBefore = round2(before.reduce((sum, one) => sum + (Number(one.amount) || 0), 0));
  const left = round2(Math.max(0, total - paidBefore - amount));
  const option = String(booking.optionLabel || '').trim();
  const rows = [
    {
      label: trip.title || 'Séjour',
      detail: [formatDateRange(trip.startDate, trip.endDate || trip.startDate), /^standard$/i.test(option) ? '' : option].filter(Boolean).join(', '),
      quantity: people,
      unitPrice: round2(tripTotal / people),
      total: tripTotal
    }
  ];
  if (discount > 0) {
    rows.push({ label: 'Remise', detail: booking.discountCode ? `Code ${booking.discountCode}` : '', quantity: 1, unitPrice: -discount, total: -discount });
  }
  if (insurance > 0) {
    rows.push({ label: booking.insuranceName || 'Assurance', detail: /^assurance/i.test(booking.insuranceName || 'Assurance') ? '' : 'Assurance', quantity: 1, unitPrice: insurance, total: insurance });
  }
  let kind = 'deposit';
  if (left <= CENT) {
    kind = paidBefore > 0 ? 'balance' : 'full';
  }
  const due = booking.balanceDueDate ? ` avant le ${formatLongDate(booking.balanceDueDate)}` : '';
  return {
    kind,
    title: { deposit: "Facture d'acompte", balance: 'Facture de solde', full: 'Facture' }[kind],
    issuedText: formatLongDate(day),
    isTest,
    seller: lines(settings.invoiceSeller),
    customer,
    reference: booking.reference,
    lines: rows,
    total,
    earlier: before.map((one) => ({ label: `Déjà réglé le ${formatLongDate(dayInFrance(new Date(one.paidAt)))}`, amount: Number(one.amount) || 0 })),
    amount,
    paidText: `Réglé le ${formatLongDate(dayInFrance(new Date(payment.paidAt)))} ${METHOD_IN_SENTENCE[payment.method] || ''}`.trim() + '.',
    leftText: left > CENT ? `Reste à régler : ${euros(left)}${due}.` : '',
    vatMention: String(settings.invoiceVatMention).trim()
  };
}

// Takes the next free number. If another payment takes it at the same moment, the insert is refused: try the next one.
async function insertNumbered(prefix, row, content) {
  const { items } = await wixData.query(INVOICES).startsWith('number', prefix).descending('number').limit(1).find({ suppressAuth: true });
  let next = items[0] ? Number(items[0].number.slice(prefix.length)) + 1 : 1;
  for (let tries = 0; tries < 30; tries += 1, next += 1) {
    const number = `${prefix}${String(next).padStart(4, '0')}`;
    try {
      return await wixData.insert(INVOICES, { ...row, _id: number, number, content: { ...content, number } }, { suppressAuth: true });
    } catch (error) {
      if (!(await getRow(INVOICES, number))) {
        throw error;
      }
    }
  }
  throw new Error("Impossible de donner un numéro à la facture. Merci de réessayer.");
}

export async function invoiceOfPayment(paymentId) {
  const { items } = await wixData.query(INVOICES).eq('payment', paymentId).limit(1).find({ suppressAuth: true });
  return items[0] || null;
}

/** Why this payment cannot have an invoice, in words for Caroline, or ''. */
export function invoiceProblem({ booking, payment, settings }) {
  if (!invoicesReady(settings)) {
    return 'Remplissez d\'abord la partie « Factures » des paramètres.';
  }
  if (booking.status === 'cancelled' || TO_REFUND.test(payment.note || '')) {
    return 'Ce règlement est à rembourser ou la réservation est annulée : pas de facture automatique.';
  }
  return '';
}

/** Makes the invoice of a payment (once) and sends it. Throws a French sentence when it cannot be made. */
export async function createInvoice(paymentId, { sendEmail = true } = {}) {
  const payment = await getRow(PAYMENTS, paymentId);
  const booking = payment && (await getRow(BOOKINGS, idOf(payment.booking)));
  const trip = booking && (await getRow(TRIPS, idOf(booking.trip)));
  if (!trip) {
    throw new Error('Règlement introuvable.');
  }
  const existing = await invoiceOfPayment(paymentId);
  if (existing) {
    return { invoice: existing, created: false, emailed: false };
  }
  const settings = await getSettings();
  const problem = invoiceProblem({ booking, payment, settings });
  if (problem) {
    throw new Error(problem);
  }
  const all = await wixData.query(PAYMENTS).eq('booking', booking._id).ascending('paidAt').limit(100).find({ suppressAuth: true });
  const before = all.items.filter((one) => one._id !== payment._id && new Date(one.paidAt) < new Date(payment.paidAt) && !TO_REFUND.test(one.note || ''));
  const isTest = FROM_TEST.test(payment.note || '');
  const day = dayInFrance();
  const content = invoiceContent({ booking, trip, payment, before, customer: await customerLines(booking), settings, isTest, day });
  const invoice = await insertNumbered(
    `${isTest ? 'TEST' : 'F'}-${day.slice(0, 4)}-`,
    { booking: booking._id, payment: payment._id, kind: content.kind, customerName: content.customer[0] || '', reference: booking.reference, amount: content.amount, issuedAt: new Date(), isTest, accessKey: secureToken() },
    content
  );
  const emailed = sendEmail ? await sendInvoiceEmail({ booking, trip, lead: await getLead(booking), invoice, invoiceUrl: invoiceUrl(invoice) }) : false;
  return { invoice, created: true, emailed };
}

/** Called after each payment. An invoice that fails never breaks a payment: the dashboard has a button to make it. */
export async function invoiceAfterPayment(paymentId) {
  try {
    if (!invoicesReady(await getSettings())) {
      console.log('[invoices] off: the part "Factures" of the settings is not filled in');
      return null;
    }
    return (await createInvoice(paymentId)).invoice;
  } catch (error) {
    console.error('[invoices] no invoice for a payment:', (error && error.message) || error);
    return null;
  }
}

// Test invoices open on the Wix test site (?rc=test-site), so their link also works before the site is published.
export const invoiceUrl = (invoice, base = '_functions') =>
  `${SITE_URL}/${base}/facture?k=${invoice.accessKey}${invoice.isTest && base === '_functions' ? '&rc=test-site' : ''}`;

export const invoiceFile = (invoice) => ({ filename: `facture-lilika-${invoice.number}.pdf`, pdf: invoicePdf(invoice.content) });

/** The PDF behind the secret link of the e-mail, or null. */
export async function findInvoiceFile(key) {
  if (!KEY_PATTERN.test(String(key || ''))) {
    return null;
  }
  const { items } = await wixData.query(INVOICES).eq('accessKey', String(key)).limit(1).find({ suppressAuth: true });
  return items[0] ? invoiceFile(items[0]) : null;
}

// ---------- backend/runTests.js, test8Invoice ----------

const TEST_PAYMENT = 'test-run';

/** An invoice that belongs to nobody, to look at the PDF. */
export const TEST_CONTENT = {
  kind: 'deposit',
  title: "Facture d'acompte",
  isTest: true,
  seller: ['Nom du vendeur, Entrepreneur individuel', 'Adresse', 'SIRET 000 000 000 00000'],
  customer: ['Test Automatique', '1 rue du Test', '64000 Pau'],
  reference: 'LLK-TEST',
  lines: [
    { label: 'TEST AUTOMATIQUE', detail: 'Du 5 au 7 février 2027, 3 jours', quantity: 2, unitPrice: 290, total: 580 },
    { label: 'Assurance annulation', detail: '', quantity: 1, unitPrice: 17.4, total: 17.4 }
  ],
  total: 597.4,
  earlier: [],
  amount: 191.4,
  paidText: 'Réglé par carte bancaire.',
  leftText: 'Reste à régler : 406,00 € avant le 5 janvier 2027.',
  vatMention: '(mention de TVA des paramètres)'
};

/** Uses the texts of the settings when they are filled in, so they can be checked on paper. */
export async function createTestInvoice() {
  const old = await wixData.query(INVOICES).eq('payment', TEST_PAYMENT).eq('isTest', true).limit(20).find({ suppressAuth: true });
  for (const row of old.items) {
    await wixData.remove(INVOICES, row._id, { suppressAuth: true });
  }
  const settings = await getSettings();
  const day = dayInFrance();
  const content = { ...TEST_CONTENT, issuedText: formatLongDate(day) };
  if (invoicesReady(settings)) {
    content.seller = lines(settings.invoiceSeller);
    content.vatMention = String(settings.invoiceVatMention).trim();
  }
  return insertNumbered(
    `TEST-${day.slice(0, 4)}-`,
    { payment: TEST_PAYMENT, kind: content.kind, customerName: content.customer[0], reference: content.reference, amount: content.amount, issuedAt: new Date(), isTest: true, accessKey: secureToken() },
    content
  );
}
