/** Read one independently verified site projection. A site spans 1981–2025. */
import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { readCache, writeCache } from "../cache";
import type { Status } from "../loading";
import { rangeBytes } from "../range";
import { BASE } from "../release";
import indexData from "../routes.json";

const { routes, manifest } = indexData;

type Span = [number, number, string];
type Route = {
  name: string;
  size: number;
  footer: Span;
  sites: Record<number, [number, ...Span]>;
};
type Day = {
  date: Date;
  rain_mm: number | null;
  tmin_c: number | null;
  tmax_c: number | null;
};
const columns = [
  "latitude",
  "longitude",
  "date",
  "site_id",
  "rain_mm",
  "tmin_c",
  "tmax_c",
];

async function verified(
  url: string,
  hash: string,
  span?: [number, number, number],
) {
  const key = "cloud-v1:" + hash;
  const cached = await readCache<ArrayBuffer>(key);
  async function matches(bytes: ArrayBuffer) {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return (
      Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("") === hash
    );
  }
  if (cached instanceof ArrayBuffer && (await matches(cached))) return cached;
  async function route() {
    const response = await fetch(url, {
      credentials: "omit",
      signal: AbortSignal.timeout(30000),
    });
    if (response.status !== 200) throw new Error("Route unavailable");
    return response.arrayBuffer();
  }
  const bytes = span ? await rangeBytes(url, ...span) : await route();
  if (!(await matches(bytes))) throw new Error("History checksum mismatch");
  await writeCache(key, bytes, bytes.byteLength);
  return bytes;
}

export async function siteHistory(
  siteId: number,
  latitude: number,
  longitude: number,
  status: Status,
  years: number[],
): Promise<Day[]> {
  if (!Number.isSafeInteger(siteId) || siteId < 0)
    throw new Error("Missing history site identifier");
  const part = siteId % routes.length;
  status("Locating site weather…");
  const index = await verified(
    `/era-carob/routes/${manifest}/${part}.json`,
    routes[part],
  );
  const route: Route = JSON.parse(new TextDecoder().decode(index));
  if (!route.sites[siteId]) throw new Error("Site missing from this version");
  const [group, start, stop, digest] = route.sites[siteId];
  const [lo, hi, footerHash] = route.footer;
  const url = BASE + "/" + route.name;
  status(
    "Reading site weather ("
      + Math.ceil((stop - start + hi - lo) / 1000)
      + " kB)…",
  );
  const [tail, block] = await Promise.all([
    verified(url, footerHash, [lo, hi, route.size]),
    verified(url, digest, [start, stop, route.size]),
  ]);
  const metadata = parquetMetadata(tail);
  const offset = metadata.row_groups
    .slice(0, group)
    .reduce((n, g) => n + Number(g.num_rows), 0);
  const length = Number(metadata.row_groups[group].num_rows);
  const rows = (await parquetReadObjects({
    file: {
      byteLength: route.size,
      async slice(a: number, b = route.size) {
        if (a < start || b > stop) throw new Error("Unexpected column range");
        return block.slice(a - start, b - start);
      },
    },
    metadata,
    compressors,
    columns,
    rowStart: offset,
    rowEnd: offset + length,
  })) as (Day & { site_id: bigint; latitude: number; longitude: number })[];
  const wanted = new Set(years);
  const first = Date.UTC(1981, 0, 1);
  if (
    rows.length !== 16436
    || rows.some(
      (r, i) =>
        Number(r.site_id) !== siteId
        || r.latitude !== latitude
        || r.longitude !== longitude
        || +r.date !== first + 86400000 * i,
    )
  )
    throw new Error("Wrong site or incomplete history calendar");
  return rows.filter((r) => wanted.has(r.date.getUTCFullYear()));
}
