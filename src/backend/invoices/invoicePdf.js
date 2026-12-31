// Draws one invoice (the `content` saved in the collection Invoices) as a PDF. The content is never worked out again
// from the booking: an invoice that was sent must stay the same for ever.
import { PAGE_WIDTH, buildPdf, newPage, wrapText } from 'backend/invoices/pdf';

const ORANGE = '#B85C0B';
const GREY = '#666666';
const LEFT = 48;
const RIGHT = PAGE_WIDTH - 48;
const COLUMNS = { quantity: 372, unit: 462, total: RIGHT };

// 1234.5 -> "1 234,50 €": always two decimals on an invoice.
export function euros(amount) {
  const [whole, cents] = Math.abs(Number(amount) || 0).toFixed(2).split('.');
  return `${Number(amount) < 0 ? '- ' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${cents} €`;
}

export function invoicePdf(content) {
  const page = newPage();
  const paragraph = (text, x, y, width, options = {}) => {
    const size = options.size || 10;
    wrapText(text, width, size, options.bold).forEach((line, index) => page.text(line, x, y + index * size * 1.4, options));
    return y + wrapText(text, width, size, options.bold).length * size * 1.4;
  };

  page.box(0, 0, PAGE_WIDTH, 6, ORANGE);
  page.text('LILIKA', LEFT, 62, { size: 24, bold: true, color: ORANGE });
  page.text(content.title, RIGHT, 56, { size: 17, bold: true, align: 'right' });
  page.text(`N° ${content.number}`, RIGHT, 74, { size: 11, align: 'right' });
  page.text(`Date : ${content.issuedText}`, RIGHT, 89, { size: 10, color: GREY, align: 'right' });
  if (content.isTest) {
    page.text('FACTURE DE TEST, SANS VALEUR', RIGHT, 106, { size: 10, bold: true, color: '#C00000', align: 'right' });
  }

  // Who sells, who buys.
  let sellerEnd = 96;
  content.seller.forEach((line, index) => {
    sellerEnd = paragraph(line, LEFT, sellerEnd, 235, { size: 9.5, bold: index === 0, color: index === 0 ? '#222222' : GREY });
  });
  page.text('Facturé à', 330, 140, { size: 9.5, color: GREY });
  let customerEnd = 155;
  content.customer.forEach((line, index) => {
    customerEnd = paragraph(line, 330, customerEnd, RIGHT - 330, { size: 10.5, bold: index === 0 });
  });

  let y = Math.max(sellerEnd, customerEnd, 190) + 22;
  page.text(`Réservation ${content.reference}`, LEFT, y, { size: 11, bold: true });
  y += 18;

  page.box(LEFT, y, RIGHT - LEFT, 22, '#FDF1E6');
  page.text('Désignation', LEFT + 8, y + 15, { size: 9.5, bold: true });
  page.text('Quantité', COLUMNS.quantity, y + 15, { size: 9.5, bold: true, align: 'right' });
  page.text('Prix unitaire', COLUMNS.unit, y + 15, { size: 9.5, bold: true, align: 'right' });
  page.text('Total', COLUMNS.total - 8, y + 15, { size: 9.5, bold: true, align: 'right' });
  y += 40;
  content.lines.forEach((line) => {
    page.text(String(line.quantity), COLUMNS.quantity, y, { align: 'right' });
    page.text(euros(line.unitPrice), COLUMNS.unit, y, { align: 'right' });
    page.text(euros(line.total), COLUMNS.total - 8, y, { align: 'right' });
    let end = paragraph(line.label, LEFT + 8, y, 255, { bold: true });
    if (line.detail) {
      end = paragraph(line.detail, LEFT + 8, end, 255, { size: 9, color: GREY });
    }
    page.line(LEFT, end, RIGHT, end);
    y = end + 18;
  });

  const amountLine = (label, amount, options = {}) => {
    page.text(label, COLUMNS.unit, y, { ...options, align: 'right' });
    page.text(amount, COLUMNS.total - 8, y, { ...options, align: 'right' });
    y += 17;
  };
  y += 4;
  amountLine('Total de la réservation', euros(content.total), { bold: true });
  content.earlier.forEach((one) => amountLine(one.label, euros(-one.amount), { color: GREY }));
  y += 6;
  page.box(LEFT, y - 2, RIGHT - LEFT, 30, '#FDF1E6');
  page.text('Montant de cette facture', LEFT + 8, y + 17, { size: 12, bold: true, color: ORANGE });
  page.text(euros(content.amount), COLUMNS.total - 8, y + 17, { size: 13, bold: true, color: ORANGE, align: 'right' });
  y += 48;
  page.text(content.paidText, LEFT, y);
  y += 16;
  if (content.leftText) {
    page.text(content.leftText, LEFT, y);
    y += 16;
  }
  y = paragraph(content.vatMention, LEFT, y + 8, RIGHT - LEFT, { bold: true });
  paragraph('Escompte pour paiement anticipé : néant.', LEFT, y + 2, RIGHT - LEFT, { size: 9, color: GREY });

  page.line(LEFT, 792, RIGHT, 792);
  page.text(`Facture ${content.number}`, LEFT, 808, { size: 8.5, color: GREY });
  page.text('Page 1/1', RIGHT, 808, { size: 8.5, color: GREY, align: 'right' });
  return buildPdf([page], { title: `Facture ${content.number}` });
}
