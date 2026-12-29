/** Sets chemistry written flat, as in SO4^2-, the way it is written on paper: SO₄²⁻. */
const LOW = '₀₁₂₃₄₅₆₇₈₉';
const high = (s: string) => [...s].map((c) => (c === '+' ? '⁺' : c === '-' || c === '−' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('');

export function formula(text: string): string {
  return text
    .replace(/\^\{?(\d*[+\-−])\}?/g, (_, charge: string) => high(charge))
    // A bare sign at the end of a formula is its charge: Na+, OH-.
    .replace(/(?<=[A-Za-z)\]₀-₉])[+\-](?=$|[\s,;.)])/g, high)
    // A number after an element or a bracket counts atoms. One in front counts molecules and stays.
    .replace(/(?<=[A-Za-z)\]])\d+/g, (n) => [...n].map((d) => LOW[Number(d)]).join(''));
}

/** The formulas among ordinary words, such as the reagents on an arrow. */
export const formulas = (words: string) => words.replace(/\S*[A-Z]\S*/g, formula);
