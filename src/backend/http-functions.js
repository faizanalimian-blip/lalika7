// Web addresses of this site that other services call (https://www.lilika.fr/_functions/<name>).
// - the server notification (IPN) of Systempay, address /_functions/systempayIpn.
// - the PDF of an invoice, opened by the customer from the e-mail: /_functions/facture?k=<secret key>.
// In the Systempay Back Office (Paramétrage > Règles de notifications > "URL de notification à la fin du paiement")
// put https://www.lilika.fr/_functions/systempayIpn, once for TEST and once for PRODUCTION.
// Each payment can also carry its own address: see SYSTEMPAY_IPN_URL in backend/payments/systempayConfig.js.
import { response } from 'wix-http-functions';
import { parseForm, processIpn } from 'backend/payments/systempay';
import { findInvoiceFile } from 'backend/invoices/invoices';

/** POST /_functions/systempayIpn: Systempay tells the site that a payment is finished. */
export async function post_systempayIpn(request) {
  let fields = {};
  try {
    const text = await request.body.text();
    fields = String(text).trim().startsWith('{') ? JSON.parse(text) : parseForm(text);
  } catch (error) {
    fields = {};
  }
  const { status, text } = await processIpn(fields);
  return response({ status, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text });
}

/** GET /_functions/facture?k=...: the PDF of one invoice. Without the right key it says nothing about what exists. */
export async function get_facture(request) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  let file = null;
  try {
    file = await findInvoiceFile(request.query && request.query.k);
  } catch (error) {
    console.error('[invoices] the PDF could not be made:', (error && error.message) || error);
  }
  if (!file) {
    return response({ status: 404, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }, body: "Cette facture n'est pas disponible. Merci de contacter Lilika." });
  }
  return response({
    status: 200,
    headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${file.filename}"` },
    body: file.pdf
  });
}
