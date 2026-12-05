// A stable colour for a person, from their identifier.
const COLORS = ['#2a6df4', '#c0662b', '#2e8b57', '#8e44ad', '#c0392b', '#16808f', '#b8860b', '#5c6bc0'];
export const colorFor = id => COLORS[[...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS.length];
