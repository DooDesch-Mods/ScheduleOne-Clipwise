/* What both pages use: this folder's and Assets/record's. */

const $ = (id) => document.getElementById(id);

/** The text in the player's language, from Localization/<code>.json in this bundle. The English text is the key. */
const say = (text, ...values) => t(text, ...values);

/** How many letters wide a text is. The widths below are estimated per letter, and a Chinese or Japanese sign is
    about twice as wide as a Latin one. */
function letters(text) {
  let n = 0;
  for (const c of String(text || '')) n += c.charCodeAt(0) >= 0x2e80 ? 1.9 : 1;
  return n;
}

function cap(text) {
  const s = String(text || '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function el(kind, cls, text) {
  const node = document.createElement(kind);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function img(cls, src) {
  const node = document.createElement('img');
  node.className = cls;
  node.src = src;
  return node;
}

function dchipWidth(label) {
  return Math.round(letters(label) * 7.8) + 23;
}

function money(n) {
  const v = Number(n) || 0;
  if (v <= 0) return '';
  return '$' + (Math.round(v * 100) / 100);
}

function hours(n) {
  const v = Number(n) || 0;
  return v > 0 && v < 2000000000 ? v + ' h' : '';
}

/*
  THE INITIALS OF A NAME, for a seed whose picture has not arrived.

  Two letters, because one is not a name and three do not fit a tile. Words first - "Purple Kush" is PK - and
  the first two letters of a single word otherwise. Upper case: this stands in for a picture, not for the name
  written out, and the name is on the facing sheet anyway.
*/
function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter((w) => w);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].substring(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();
}
