import { attributedPng } from "./files";

/**
 * PNG and CSV downloads for the explorer's Observable Plot charts.
 *
 * Pages mark each chart with `<ChartExport for="figure-id" />` and record what
 * the chart draws with the setter `chartExports()` returns. The PNG redraws
 * the figure's SVGs on a canvas (2x) under a title and the HTML legend, with a
 * source line below; the CSV holds the numbers the chart plots.
 */
type Row = Record<string, unknown>;

export type ChartExport = {
  /** File name without extension. */
  file: string;
  /** Title printed above the chart in the PNG. */
  title: string;
  rows: Row[];
  /** Column order; defaults to the keys of the first row. */
  columns?: string[];
  /** HTML legend: each child is one entry, a swatch with an inline
   *  `background` plus its label text. */
  legend?: HTMLElement | null;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** One CSV cell: dates as YYYY-MM-DD, quotes doubled where needed. */
export function csvCell(v: unknown) {
  const s =
    v instanceof Date
      ? iso(v)
      : v == null || (typeof v === "number" && !Number.isFinite(v))
        ? ""
        : typeof v === "object"
          ? JSON.stringify(v)
          : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Row[], columns?: string[]) {
  const cols = columns ?? Object.keys(rows[0] ?? {});
  return [
    cols.map(csvCell).join(","),
    ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(",")),
  ].join("\n");
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Load one live chart SVG as an image, without its hover tip. */
function svgImage(svg: SVGSVGElement, color: string, font: string) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  for (const tip of clone.querySelectorAll('[aria-label="tip"]')) tip.remove();
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.style.color = color;
  clone.style.fontFamily = font;
  const img = new Image();
  const done = new Promise<HTMLImageElement>((ok, fail) => {
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error("Could not draw the chart"));
  });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  return done;
}

/** Break `text` into lines no wider than `width` at the context's font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
    while (line.length > 1 && ctx.measureText(line).width > width) {
      let n = 1;
      while (
        n < line.length
        && ctx.measureText(line.slice(0, n + 1)).width <= width
      )
        n++;
      lines.push(line.slice(0, n));
      line = line.slice(n);
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function savePng(
  figure: HTMLElement,
  e: ChartExport,
  source: string,
  metadata: unknown,
) {
  const box = figure.getBoundingClientRect();
  const svgs = [...figure.querySelectorAll<SVGSVGElement>("svg")].filter(
    (s) => !s.parentElement?.closest("svg"),
  );
  if (!svgs.length || !box.width) return;
  const font = getComputedStyle(figure).fontFamily || "system-ui, sans-serif";
  const text = token("--text") || "#222";
  const soft = token("--text-soft") || text;
  const bg = token("--surface") || "#fff";
  const pad = 16;
  const width = Math.ceil(box.width) + 2 * pad;
  const inner = width - 2 * pad;

  const scale = 2;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  // Measure the title, legend and source before sizing the canvas.
  const fonts = {
    title: `600 15px ${font}`,
    legend: `12px ${font}`,
    source: `11px ${font}`,
  };
  ctx.font = fonts.title;
  const titleLines = wrap(ctx, e.title, inner);
  ctx.font = fonts.legend;
  // Each legend entry: a swatch element with an inline background, and text.
  const items = [...(e.legend?.children ?? [])].map((item) => ({
    color:
      item.querySelector<HTMLElement>("[style*='background']")?.style.background
      || "",
    label: item.textContent?.trim() ?? "",
  }));
  const rows: { x: number; color: string; label: string }[][] = [];
  let x = 0;
  for (const it of items) {
    const w = 16 + ctx.measureText(it.label).width + 16;
    if (!rows.length || (x + w > inner && x > 0)) {
      rows.push([]);
      x = 0;
    }
    rows[rows.length - 1].push({ x, ...it });
    x += w;
  }
  ctx.font = fonts.source;
  const sourceLines = wrap(ctx, source, inner);
  const chartTop = pad + titleLines.length * 20 + 6 + rows.length * 18 + 8;
  const chartH = Math.ceil(
    Math.max(...svgs.map((s) => s.getBoundingClientRect().bottom)) - box.top,
  );
  const height = chartTop + chartH + 10 + sourceLines.length * 15 + pad;

  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.scale(scale, scale);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = "top";
  ctx.fillStyle = text;
  ctx.font = fonts.title;
  titleLines.forEach((l, i) => {
    ctx.fillText(l, pad, pad + i * 20);
  });
  ctx.font = fonts.legend;
  let y = pad + titleLines.length * 20 + 6;
  for (const row of rows) {
    for (const it of row) {
      ctx.beginPath();
      ctx.arc(pad + it.x + 5, y + 7, 4.5, 0, 2 * Math.PI);
      if (it.color) {
        ctx.fillStyle = it.color;
        ctx.fill();
      } else {
        // No fill colour: a hollow swatch, as for "arms also differ".
        ctx.strokeStyle = text;
        ctx.stroke();
      }
      ctx.fillStyle = text;
      ctx.fillText(it.label, pad + it.x + 16, y);
    }
    y += 18;
  }
  for (const svg of svgs) {
    const r = svg.getBoundingClientRect();
    const img = await svgImage(svg, text, font);
    ctx.drawImage(
      img,
      pad + r.left - box.left,
      chartTop + r.top - box.top,
      r.width,
      r.height,
    );
  }
  ctx.fillStyle = soft;
  ctx.font = fonts.source;
  sourceLines.forEach((l, i) => {
    ctx.fillText(l, pad, chartTop + chartH + 10 + i * 15);
  });
  const blob = await new Promise<Blob | null>((ok) =>
    canvas.toBlob(ok, "image/png"),
  );
  if (blob) saveBlob(attributedPng(blob, metadata), `${e.file}.png`);
}

/**
 * Wire every `[data-export-for]` button group on the page. Returns a setter:
 * pass the chart's export to enable its buttons, or null to disable them.
 * `source` gives the line printed under each PNG.
 */
export function chartExports(
  source: () => string,
  credit: (() => Row) | undefined,
  metadata: () => unknown,
) {
  const store = new Map<
    string,
    ChartExport & { caption: string; metadata: unknown; fields?: Row }
  >();
  document.addEventListener("click", (ev) => {
    const b = (ev.target as Element | null)?.closest<HTMLButtonElement>(
      "[data-export-for] button[data-fmt]",
    );
    const id = b?.parentElement?.dataset.exportFor;
    const e = id ? store.get(id) : undefined;
    if (!b || !id || !e) return;
    if (b.dataset.fmt === "csv")
      saveBlob(
        new Blob(
          [
            toCsv(
              e.fields ? e.rows.map((r) => ({ ...r, ...e.fields })) : e.rows,
              e.fields && e.columns
                ? [...e.columns, ...Object.keys(e.fields)]
                : e.columns,
            ),
          ],
          { type: "text/csv" },
        ),
        `${e.file}.csv`,
      );
    else {
      const fig = document.getElementById(id);
      if (fig) void savePng(fig, e, e.caption, e.metadata);
    }
  });
  return (id: string, e: ChartExport | null) => {
    if (e)
      store.set(id, {
        ...e,
        caption: source(),
        metadata: metadata(),
        fields: credit?.(),
      });
    else store.delete(id);
    for (const b of document.querySelectorAll<HTMLButtonElement>(
      `[data-export-for="${id}"] button`,
    ))
      b.disabled = !e;
  };
}
