import { saveBlob, toCsv } from "./chart-export";
import raw from "./credits.json?raw";
import notes from "./notices.txt?raw";
import { COMPONENT, DATA_COMMIT, RELEASE, REVISION } from "./release";

type Study = { source: string; dataset_id: string };
type Entry = Study & Record<string, string>;
const register: Record<string, Entry> = JSON.parse(raw);

export { notes };
export const scopeLabel = Object.values(register)[0].ciat_licence_scope;
export const caution = Object.values(register)[0].scientific_caution;
export const weather = Object.values(register)[0].weather_credit;
export const hasStudy = (key: string) => Object.hasOwn(register, key);
export function credit(s: Study) {
  const key = s.source + ":" + s.dataset_id;
  if (!hasStudy(key))
    throw new Error("No credit for this study in the selected subset");
  const { source, dataset_id, observations, version, ...fields } =
    register[key];
  if (
    version !== RELEASE
    || fields.credit_key !== key
    || fields.credit_register_sha256
      !== "4ecde133b5e1686d75962d79d575c4420b1c5418dfcd3ad5188687ee0e7b30b5"
    || fields.provider_notice_sha256
      !== "46b7fc77ed5a8a02ca6567e5713b8125f7e8ba69e431a7769828fae4479e813a"
    || fields.credit_revision !== "2026-12-19-ciat-r5"
    || (source === "era"
      && fields.era_institutional_contributor
        !== "Centro Internacional de Agricultura Tropical (CIAT)")
  )
    throw new Error("Source register mismatch");
  return {
    compilation:
      "ERA–Carob agronomy and daily site weather (SF-001) · 2026-12-21-r7",
    compilation_doi: "https://doi.org/10.57967/hf/12670",
    compilation_authors:
      "Cedric Ngakou, Namita Joshi, Oscar Vicente Bautista-Cespedes, Peter Steward",
    component: COMPONENT,
    licensing_guide:
      "https://huggingface.co/datasets/CGIAR-SFP/era-carob-agronomy/blob/30b0f350cae52774a069e26564fc2c9cf4fe343f/LICENSING.md",
    data_commit: DATA_COMMIT,
    data_release: version,
    data_revision: REVISION,
    credit_source: source,
    credit_dataset_id: dataset_id,
    source_observations: observations,
    ...fields,
    provider_notices: RELEASE + "-NOTICES.md",
  } as Record<string, string>;
}
export function citation(s: Study) {
  const c = credit(s);
  return [
    c.credit_key,
    c.ciat_licence_scope,
    c.ciat_licence_url,
    c.source_terms,
    c.label_reference,
    c.institutional_credit,
    c.original_source_label
      ? "Original label " + c.original_source_label
      : "Blank source label",
    c.citation,
    c.provider_citation,
    c.adaptation_notice,
    c.field_caution,
    c.carob_contributor && "Carob contributor " + c.carob_contributor,
    c.associated_publication,
    c.locator_review,
    c.locator,
    c.terms_evidence,
    c.remaining_check,
    c.source_notice,
    c.modifications,
    c.scientific_caution,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function allCredits() {
  return Object.values(register).map(credit);
}
export function selected(rows: Study[]) {
  return [
    ...new Map(rows.map((r) => [r.source + ":" + r.dataset_id, r])).values(),
  ].map(credit);
}
export function terms(rows: Study[]) {
  const totals = new Map<string, number>();
  for (const c of selected(rows)) {
    const label =
      c.source_terms
      + (c.credit_source === "era" ? " · " + c.institutional_credit : "");
    totals.set(label, (totals.get(label) ?? 0) + 1);
  }
  return (
    scopeLabel + " · " + [...totals].map(([k, n]) => n + " × " + k).join(" · ")
    || "No studies selected"
  );
}
export function downloadCredits(rows: Study[]) {
  if (rows.length)
    saveBlob(
      new Blob([toCsv(selected(rows))], { type: "text/csv" }),
      RELEASE + "-selection.csv",
    );
}
export function bindNotices() {
  document
    .getElementById("core-notices")
    ?.addEventListener("click", () =>
      saveBlob(
        new Blob([notes], { type: "text/markdown" }),
        RELEASE + "-NOTICES.md",
      ),
    );
}
