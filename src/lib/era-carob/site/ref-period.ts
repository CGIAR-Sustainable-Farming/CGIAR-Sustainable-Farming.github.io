/**
 * Reference period for the site guide's normals and matched windows.
 * 1991–2020 is the current WMO standard normal period; 1981–2010 is the
 * previous one and the earliest full 30 years of CHIRPS rainfall (from 1981).
 * The SQL, the labels and the printed code all read the period from here.
 */
export const REF_PERIODS = {
  "1991-2020": [1991, 2020],
  "1981-2010": [1981, 2010],
} as const;
export type RefKey = keyof typeof REF_PERIODS;

let current: RefKey = "1991-2020";

export const isRefKey = (k: string | null): k is RefKey =>
  k != null && k in REF_PERIODS;

export function setRef(k: RefKey) {
  current = k;
}

/** The chosen period: first and last year, "1991–2020" text, length. */
export function ref() {
  const [from, to] = REF_PERIODS[current];
  return {
    key: current,
    from,
    to,
    text: `${from}–${to}`,
    years: to - from + 1,
  };
}
