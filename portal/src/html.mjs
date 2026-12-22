class Safe {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function render(value) {
  if (value === undefined || value === null || value === false) return '';
  if (value instanceof Safe) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** A piece of a page. Everything put into it is escaped, except other pieces. */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((page, text, i) => page + render(values[i - 1]) + text));
