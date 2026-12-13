/**
 * Reads one site's daily weather from the published history Parquet.
 *
 * The file is ordered by quarter, then latitude, so one site's days sit in
 * about 180 row groups since 1981. DuckDB-WASM fetches those one range
 * request at a time (~0.8 s each from Hugging Face), which takes minutes.
 * Here the footer is fetched once and cached, row groups are chosen from
 * their latitude/longitude/date statistics, and fetched in parallel.
 */
import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { readCache, writeCache } from "../cache";
import type { Status } from "../loading";
import { BASE, FILES } from "./sql";

export type Day = {
  date: Date;
  rain_mm: number | null;
  tmin_c: number | null;
  tmax_c: number | null;
};

const URL = `${BASE}/${FILES.history.name}`;
const SIZE = FILES.history.bytes;
const PARALLEL = 24;

// Hugging Face redirects every request to a signed CDN URL; following the
// redirect each time serialises requests. Resolve it once per session.
let cdn: Promise<string> | undefined;
const target = () =>
  (cdn ??= fetch(URL, { credentials: "omit", method: "HEAD" })
    .then((r) => (r.ok && r.url ? r.url : URL))
    .catch(() => URL));

async function range(
  start: number,
  end: number,
  retry = true,
): Promise<ArrayBuffer> {
  const r = await fetch(await target(), {
    credentials: "omit",
    headers: { Range: `bytes=${start}-${end - 1}` },
  });
  if (r.status === 403 && retry) {
    cdn = undefined; // signed URL expired; resolve again
    return range(start, end, false);
  }
  if (r.status !== 206) throw new Error(`History read failed (${r.status}).`);
  return r.arrayBuffer();
}

let meta: ReturnType<typeof parquetMetadata> | undefined;
async function metadata(status: Status) {
  if (meta) return meta;
  let tail = await readCache<ArrayBuffer>("history-footer");
  if (!tail) {
    status("Fetching the history file's index once (5.6 MB)…");
    const last = await range(SIZE - 8, SIZE);
    const n = new DataView(last).getUint32(0, true);
    tail = await range(SIZE - 8 - n, SIZE);
    await writeCache("history-footer", tail, tail.byteLength);
  }
  meta = parquetMetadata(tail);
  return meta;
}

const file = {
  byteLength: SIZE,
  slice: (a: number, b?: number) => range(a, b ?? SIZE),
};

export async function siteHistory(
  latitude: number,
  longitude: number,
  status: Status,
  years: number[],
): Promise<Day[]> {
  const key = `history-site:${latitude},${longitude},${years.join(",")}`;
  const wanted = new Set(years);
  const cached =
    await readCache<[number, number | null, number | null, number | null][]>(
      key,
    );
  if (cached)
    return cached.map(([d, rain_mm, tmin_c, tmax_c]) => ({
      date: new Date(d),
      rain_mm,
      tmin_c,
      tmax_c,
    }));

  const md = await metadata(status);
  const groups: [number, number, number, number][] = [];
  let start = 0;
  for (const rg of md.row_groups) {
    // Byte span of the whole row group, fetched in one request below.
    const spans = rg.columns.map((c) => {
      const m = c.meta_data;
      const a = Number(m?.dictionary_page_offset ?? m?.data_page_offset ?? 0);
      return [a, a + Number(m?.total_compressed_size ?? 0)];
    });
    const lo = Math.min(...spans.map((s) => s[0]));
    const hi = Math.max(...spans.map((s) => s[1]));
    const n = Number(rg.num_rows);
    const [lat, lon, date] = rg.columns.map((c) => c.meta_data?.statistics);
    const within = (s: typeof lat, v: number | Date) =>
      s?.min_value != null
      && s?.max_value != null
      && s.min_value <= v
      && v <= s.max_value;
    if (
      within(lat, latitude)
      && within(lon, longitude)
      && (wanted.has((date?.min_value as Date)?.getUTCFullYear())
        || wanted.has((date?.max_value as Date)?.getUTCFullYear()))
    )
      groups.push([start, start + n, lo, hi]);
    start += n;
  }
  const total = groups.reduce((s, g) => s + g[3] - g[2], 0) / 1e6;
  const message = `First visit to this site: reading its daily weather (${total.toFixed(0)} MB in ${groups.length} blocks). It is saved in this browser, so next time is instant.`;
  status(message, 0);
  const out: Day[] = [];
  let done = 0;
  const queue = [...groups];
  const worker = async () => {
    for (let g = queue.shift(); g; g = queue.shift()) {
      const bytes = await range(g[2], g[3]);
      const local = {
        byteLength: SIZE,
        slice: (a: number, b?: number) =>
          a >= g[2] && (b ?? SIZE) <= g[3]
            ? Promise.resolve(bytes.slice(a - g[2], (b ?? SIZE) - g[2]))
            : file.slice(a, b),
      };
      const rows = (await parquetReadObjects({
        file: local,
        metadata: md,
        compressors,
        rowStart: g[0],
        rowEnd: g[1],
      })) as (Day & { latitude: number; longitude: number })[];
      for (const r of rows)
        if (r.latitude === latitude && r.longitude === longitude)
          out.push({
            date: r.date,
            rain_mm: r.rain_mm,
            tmin_c: r.tmin_c,
            tmax_c: r.tmax_c,
          });
      done++;
      status(message, done / groups.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  out.sort((a, b) => a.date.getTime() - b.date.getTime());
  const packed = out.map((d) => [
    d.date.getTime(),
    d.rain_mm,
    d.tmin_c,
    d.tmax_c,
  ]);
  await writeCache(key, packed, packed.length * 40);
  return out;
}
