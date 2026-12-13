// Uncontracted (Grade 1) UEB fallback. Real plates carry liblouis output in their data;
// this table is only used to draw cells when the data does not include a Braille string.
const LETTERS: Record<string, number[]> = {
  a: [1], b: [1, 2], c: [1, 4], d: [1, 4, 5], e: [1, 5], f: [1, 2, 4], g: [1, 2, 4, 5],
  h: [1, 2, 5], i: [2, 4], j: [2, 4, 5], k: [1, 3], l: [1, 2, 3], m: [1, 3, 4],
  n: [1, 3, 4, 5], o: [1, 3, 5], p: [1, 2, 3, 4], q: [1, 2, 3, 4, 5], r: [1, 2, 3, 5],
  s: [2, 3, 4], t: [2, 3, 4, 5], u: [1, 3, 6], v: [1, 2, 3, 6], w: [2, 4, 5, 6],
  x: [1, 3, 4, 6], y: [1, 3, 4, 5, 6], z: [1, 3, 5, 6],
};
const DIGITS = "jabcdefghi";
const PUNCT: Record<string, number[][]> = {
  " ": [[]],
  ".": [[2, 5, 6]],
  ",": [[2]],
  "-": [[3, 6]],
  "−": [[5], [3, 6]],
  "=": [[5], [2, 3, 5, 6]],
  "+": [[5], [2, 3, 5]],
  "(": [[5], [1, 2, 6]],
  ")": [[5], [3, 4, 5]],
  "/": [[4, 5, 6], [3, 4]],
  "^": [[4], [2, 6]],
  "'": [[3]],
  ":": [[2, 5]],
};

const cell = (dots: number[]) => String.fromCharCode(0x2800 + dots.reduce((m, d) => m | (1 << (d - 1)), 0));

export function toBraille(text: string): string {
  let out = "";
  let inNumber = false;
  for (const ch of text) {
    const lower = ch.toLowerCase();
    if (/[0-9]/.test(ch)) {
      if (!inNumber) out += cell([3, 4, 5, 6]);
      inNumber = true;
      out += cell(LETTERS[DIGITS[Number(ch)]]);
      continue;
    }
    if (LETTERS[lower]) {
      if (inNumber && "abcdefghij".includes(lower)) out += cell([5, 6]);
      inNumber = false;
      if (ch !== lower) out += cell([6]);
      out += cell(LETTERS[lower]);
      continue;
    }
    if (ch !== "." && ch !== ",") inNumber = false;
    const p = PUNCT[ch];
    if (p) out += p.map(cell).join("");
  }
  return out;
}

/** dots (1..6) raised in a Unicode Braille cell */
export function cellDots(ch: string): boolean[] {
  const code = ch.charCodeAt(0) - 0x2800;
  if (code < 0 || code > 0xff) return [false, false, false, false, false, false];
  return [0, 1, 2, 3, 4, 5].map((i) => (code & (1 << i)) !== 0);
}

export const isBraille = (s: string) => /^[⠀-⣿\s]+$/.test(s);
