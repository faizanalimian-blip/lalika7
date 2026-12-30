// The programme and the "included" lists are rich texts in the CMS. In the dashboard Caroline types them as plain
// text, so they are turned into one another here:
//   a list        one line for each item
//   a programme   an empty line between two days, and the first line of each day is its title (in bold)

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plain(html) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

const linesOf = (text) => text.split(/\r?\n/).map((line) => line.trim());

// The paragraphs, titles and list items of a rich text, in order.
function blocksOf(html) {
  return String(html || '')
    .split(/<\/(?:p|li|h[1-6]|div)>/i)
    .map((block) => ({ text: plain(block), bold: /^(?:\s|<(?!strong|b>|b |h[1-6])[^>]*>)*<(?:strong|b|h[1-6])\b[^>]*>(?:(?!<\/(?:strong|b)>)[\s\S])*(?:<\/(?:strong|b)>)?(?:\s|<[^>]*>)*$/i.test(block) }))
    .filter((block) => block.text);
}

export const htmlToList = (html) => blocksOf(html).map((block) => block.text.replace(/\n+/g, ' ')).join('\n');

export function listToHtml(text) {
  const items = linesOf(text).map((line) => line.replace(/^[-•*]\s+/, '')).filter(Boolean);
  return items.length ? `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>` : '';
}

export function htmlToProgramme(html) {
  return blocksOf(html).map((block, index) => `${block.bold && index ? '\n' : ''}${block.text}`).join('\n');
}

export function programmeToHtml(text) {
  const days = linesOf(text).join('\n').split(/\n{2,}/).map((day) => day.split('\n').filter(Boolean)).filter((day) => day.length);
  return days
    .map((day) => day.map((line, index) => (index === 0 && day.length > 1 ? `<p><strong>${escape(line)}</strong></p>` : `<p>${escape(line)}</p>`)).join(''))
    .join('');
}

/** What was typed, as rich text. A text that was not touched keeps what the CMS holds, with its own formatting. */
export function toRichText(typed, previousHtml, toText, toHtml) {
  const same = linesOf(typed).join('\n').trim() === linesOf(toText(previousHtml)).join('\n').trim();
  return same ? previousHtml || '' : toHtml(typed);
}
