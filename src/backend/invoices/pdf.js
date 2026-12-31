// A very small PDF writer: text and lines on A4 pages, with the two standard fonts every PDF reader has.
// No library, so nothing to install or to update in Wix. Positions are in points, from the TOP left corner.
export const PAGE_WIDTH = 595;
export const PAGE_HEIGHT = 842;

// Letter widths of Helvetica and Helvetica-Bold (Adobe metrics), characters 32 to 126.
const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584
];
// Characters that are not in Latin-1 but exist in the fonts (code in the PDF, width).
const SPECIAL = {
  '€': [0x80, 556], '…': [0x85, 1000], 'Œ': [0x8c, 1000], '‘': [0x91, 222], '’': [0x92, 222], '“': [0x93, 333], '”': [0x94, 333],
  '•': [0x95, 350], '–': [0x96, 556], '—': [0x97, 1000], 'œ': [0x9c, 944]
};
const LATIN = { '·': 278, '°': 400, '«': 556, '»': 556, 'æ': 889, 'Æ': 1000, 'ß': 611 };

// Special spaces become plain ones; a letter the fonts do not have loses its accent, or becomes "?".
function readable(text) {
  return [...String(text === undefined || text === null ? '' : text).normalize('NFC').replace(/[\s\u00a0\u202f\u2009]+/g, ' ')]
    .map((char) => {
      if (SPECIAL[char] || (char >= ' ' && char <= '~') || (char >= '\u00a1' && char <= '\u00ff')) {
        return char;
      }
      const base = char.normalize('NFD').charAt(0);
      return base >= ' ' && base <= '~' ? base : '?';
    })
    .join('');
}

function charWidth(char, bold) {
  if (SPECIAL[char]) {
    return SPECIAL[char][1];
  }
  if (LATIN[char]) {
    return LATIN[char];
  }
  const base = char.normalize('NFD').charCodeAt(0);
  return (bold ? BOLD : REGULAR)[base - 32] || 556;
}

export function textWidth(text, size, bold = false) {
  return ([...readable(text)].reduce((sum, char) => sum + charWidth(char, bold), 0) * size) / 1000;
}

/** Cuts a text into lines that fit the width. A word longer than the line is cut too. */
export function wrapText(text, width, size, bold = false) {
  const lines = [];
  String(text || '').split('\n').forEach((paragraph) => {
    let line = '';
    readable(paragraph).split(' ').filter(Boolean).forEach((word) => {
      let rest = word;
      if (line && textWidth(`${line} ${rest}`, size, bold) <= width) {
        line = `${line} ${rest}`;
        return;
      }
      if (line) {
        lines.push(line);
      }
      while (textWidth(rest, size, bold) > width && rest.length > 1) {
        let end = rest.length - 1;
        while (end > 1 && textWidth(rest.slice(0, end), size, bold) > width) {
          end -= 1;
        }
        lines.push(rest.slice(0, end));
        rest = rest.slice(end);
      }
      line = rest;
    });
    lines.push(line);
  });
  return lines;
}

const number = (value) => String(Math.round(value * 100) / 100);
const rgb = (hex) => [1, 3, 5].map((at) => number(parseInt(hex.slice(at, at + 2), 16) / 255)).join(' ');
const literal = (text) =>
  [...readable(text)].map((char) => (SPECIAL[char] ? String.fromCharCode(SPECIAL[char][0]) : '()\\'.includes(char) ? `\\${char}` : char)).join('');

/** One page to draw on. */
export function newPage() {
  const commands = [];
  return {
    commands,
    text(value, x, y, { size = 10, bold = false, color = '#222222', align = 'left' } = {}) {
      const left = align === 'right' ? x - textWidth(value, size, bold) : x;
      commands.push(`BT /${bold ? 'F2' : 'F1'} ${number(size)} Tf ${rgb(color)} rg ${number(left)} ${number(PAGE_HEIGHT - y)} Td (${literal(value)}) Tj ET`);
    },
    line(x1, y1, x2, y2, { color = '#DDDDDD', width = 0.8 } = {}) {
      commands.push(`${rgb(color)} RG ${number(width)} w ${number(x1)} ${number(PAGE_HEIGHT - y1)} m ${number(x2)} ${number(PAGE_HEIGHT - y2)} l S`);
    },
    box(x, y, width, height, color) {
      commands.push(`${rgb(color)} rg ${number(x)} ${number(PAGE_HEIGHT - y - height)} ${number(width)} ${number(height)} re f`);
    }
  };
}

/** The file, as a Buffer. */
export function buildPdf(pages, { title = '' } = {}) {
  const objects = [];
  const add = (body) => objects.push(body);
  const kids = pages.map((page, index) => `${6 + index * 2} 0 R`).join(' ');
  add('<< /Type /Catalog /Pages 2 0 R /Lang (fr-FR) >>');
  add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  add(`<< /Title (${literal(title)}) /Producer (Lilika) >>`);
  pages.forEach((page, index) => {
    const stream = page.commands.join('\n');
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + index * 2} 0 R >>`);
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  // Every character is one byte (latin1), so a length in characters is a length in bytes.
  let file = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const offsets = objects.map((body, index) => {
    const at = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}
