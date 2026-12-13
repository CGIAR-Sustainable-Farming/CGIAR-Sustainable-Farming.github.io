/**
 * Suggested base temperatures (°C) for growing degree days, by crop.
 * Pending expert review: values are model defaults read from their parameter
 * files, not a consensus. AquaCrop's Tbase is defined for GDD; WOFOST's is the
 * temperature below which its phenology temperature sum stops (development).
 *
 * - AquaCrop: FAO default crop parameters as shipped with AquaCrop-OSPy
 *   (crop_params.py, 31 May 2024). Kelly TD & Foster (2021) Agric. Water Manag.
 *   254:106976, doi:10.1016/j.agwat.2021.106976 (CC BY).
 * - WOFOST 7.2: Wageningen crop parameter files (DTSMTB). de Wit et al. (2019)
 *   Agric. Syst. 168:154–167, doi:10.1016/j.agsy.2018.06.018 (CC BY).
 * - Cassava range: Moreno-Cadena et al. (2021) Field Crops Res. 267:108140,
 *   doi:10.1016/j.fcr.2021.108140, section 2.1.5.
 * - Banana: Jayasinghe et al. (2022) J. Agric. Sci. 160:152–167,
 *   doi:10.1017/S0021859622000259, citing the SIMBA model (Tixier 2008).
 * - Sorghum range: Tirfessa et al. (2020) Crop Sci. 60:977–990,
 *   doi:10.1002/csc2.20128 (pre-anthesis development base 0–9.8 °C across
 *   19 Ethiopian genotypes).
 * Crossref-checked 13 Dec 2026.
 */
import type { Hint } from "./variables";

const AQUACROP = {
  label: "AquaCrop defaults (Kelly TD & Foster 2021)",
  href: "https://doi.org/10.1016/j.agwat.2021.106976",
};
const WOFOST = {
  label: "WOFOST 7.2 (de Wit et al. 2019)",
  href: "https://doi.org/10.1016/j.agsy.2018.06.018",
};

type Entry = {
  value: number;
  from: "AquaCrop" | "WOFOST 7.2" | "SIMBA";
  other?: string;
  source: { label: string; href: string };
};

const BASE: Record<string, Entry> = {
  maize: {
    value: 8,
    from: "AquaCrop",
    other: "WOFOST 7.2: 6–8 °C",
    source: AQUACROP,
  },
  rice: {
    value: 8,
    from: "AquaCrop",
    other: "WOFOST 7.2: 8–11 °C",
    source: AQUACROP,
  },
  wheat: {
    value: 0,
    from: "AquaCrop",
    other: "WOFOST 7.2: 0 °C",
    source: AQUACROP,
  },
  barley: {
    value: 0,
    from: "AquaCrop",
    other: "WOFOST 7.2: 0 °C",
    source: AQUACROP,
  },
  sorghum: {
    value: 8,
    from: "AquaCrop",
    other:
      "WOFOST 7.2: 10 °C; Ethiopian genotypes 0–9.8 °C before flowering (Tirfessa et al. 2020)",
    source: AQUACROP,
  },
  "pearl millet": {
    value: 10,
    from: "WOFOST 7.2",
    other: "listed as millet",
    source: WOFOST,
  },
  teff: { value: 10, from: "AquaCrop", source: AQUACROP },
  cassava: {
    value: 10,
    from: "AquaCrop",
    other: "cassava models use 10–16 °C (Moreno-Cadena et al. 2021)",
    source: AQUACROP,
  },
  banana: {
    value: 14,
    from: "SIMBA",
    other: "banana model, reviewed by Jayasinghe et al. 2022",
    source: {
      label: "Jayasinghe et al. 2022",
      href: "https://doi.org/10.1017/S0021859622000259",
    },
  },
  "common bean": {
    value: 9,
    from: "AquaCrop",
    other: "listed as dry bean",
    source: AQUACROP,
  },
  soybean: {
    value: 5,
    from: "AquaCrop",
    other: "WOFOST 7.2: 7 °C",
    source: AQUACROP,
  },
  groundnut: { value: 10, from: "WOFOST 7.2", source: WOFOST },
  cowpea: { value: 8, from: "WOFOST 7.2", source: WOFOST },
  chickpea: { value: 7, from: "WOFOST 7.2", source: WOFOST },
  "pigeon pea": { value: 11, from: "WOFOST 7.2", source: WOFOST },
  potato: {
    value: 2,
    from: "AquaCrop",
    other: "WOFOST 7.2: 2 °C",
    source: AQUACROP,
  },
  "sweet potato": { value: 10, from: "WOFOST 7.2", source: WOFOST },
  cotton: {
    value: 12,
    from: "AquaCrop",
    other: "WOFOST 7.2: 10 °C",
    source: AQUACROP,
  },
  sunflower: {
    value: 4,
    from: "AquaCrop",
    other: "WOFOST 7.2: 2 °C",
    source: AQUACROP,
  },
};

/** Hint for the GDD base temperature given the crop(s) in view. */
export function gddHint(crops: (string | null | undefined)[]): Hint | null {
  const named = [...new Set(crops.filter((c): c is string => !!c))];
  if (!named.length) return null;
  const crop = named.find((c) => BASE[c.toLowerCase()]) ?? named[0];
  const e = BASE[crop.toLowerCase()];
  if (!e)
    return {
      text: `No sourced base temperature for ${crop} yet (pending expert review); 10 °C is only the starting value.`,
    };
  const more = named.filter((c) => c !== crop);
  return {
    text: `Suggested base for ${crop}: ${e.value} °C (${e.from}${e.other ? `; ${e.other}` : ""}). Pending expert review.${more.length ? ` Other crops here: ${more.join(", ")}.` : ""}`,
    value: e.value,
    source: e.source,
  };
}

/**
 * CC4A per-crop hot-day thresholds: daily Tmax (°C) for moderate, severe and
 * extreme heat. From the CC4A evidence tables, tables/crop_thresholds.csv
 * (columns heat_moderate_c, heat_severe_c, heat_extreme_c) at commit 887a820;
 * the rule is in docs/decisions 0001 (point 2) and 0009 (section 5, T2) of
 * the same repository. Primary source: Martin Casas N, Wagstaff P (ed.)
 * (2017) Crop Weather and Climate Vulnerability Profiles, Concern Worldwide
 * (no DOI): moderate = lowest upper end of the optimum across heat-window
 * stages, extreme = lowest lethal limit, severe = their midpoint. Sorghum and
 * pearl millet moderate were revised in decision 0009. Rice is upland rice.
 * CC4A now sets severity classes from predicted loss (decision 0014), so
 * these are hot-day thresholds, not CC4A's current severity classes.
 * Pending expert review. Values checked against the pinned file 13 Dec 2026.
 */
const HEAT_SOURCE = {
  label: "CC4A evidence tables (from Concern Worldwide 2017)",
  href: "https://github.com/CC4A-SSA/evidence/blob/887a82076a919c592dbf25ec2e8e1b3fe00b7183/tables/crop_thresholds.csv",
};

const HEAT: Record<string, [number, number, number]> = {
  maize: [30, 33, 36],
  sorghum: [32.5, 34.75, 37],
  "pearl millet": [36, 39.5, 43],
  rice: [26, 28, 30],
  groundnut: [30, 36.5, 43],
  "common bean": [26, 29.3, 32.6],
};

/** Hint for the hot-day threshold given the crop(s) in view. */
export function heatHint(crops: (string | null | undefined)[]): Hint | null {
  const named = [...new Set(crops.filter((c): c is string => !!c))];
  if (!named.length) return null;
  const crop = named.find((c) => HEAT[c.toLowerCase()]) ?? named[0];
  const tiers = HEAT[crop.toLowerCase()];
  if (!tiers)
    return {
      text: `No CC4A hot-day threshold for ${crop}; 35 °C is a generic starting value.`,
    };
  const [moderate, severe, extreme] = tiers;
  const more = named.filter((c) => c !== crop);
  return {
    text: `CC4A hot-day thresholds for ${crop}${crop.toLowerCase() === "rice" ? " (upland rice)" : ""} (daily Tmax): moderate ${moderate} °C, severe ${severe} °C, extreme ${extreme} °C. Pending expert review.${more.length ? ` Other crops here: ${more.join(", ")}.` : ""}`,
    source: HEAT_SOURCE,
    value: moderate,
  };
}
