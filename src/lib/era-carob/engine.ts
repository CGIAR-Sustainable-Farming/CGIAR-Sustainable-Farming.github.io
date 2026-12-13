import * as duckdb from "@duckdb/duckdb-wasm";
import workerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import wasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import { REVISION, readCache, writeCache } from "./cache";
import type { Status } from "./loading";

const SHA = "065c91e42f3aaf5dcd3606f674f31914f3568776076ca2664130372659f09501";
const URL = `https://huggingface.co/datasets/CGIAR-SFP/era-carob/resolve/${REVISION}/era-carob-climate.parquet`;
let db: duckdb.AsyncDuckDB | undefined;
let connection: duckdb.AsyncDuckDBConnection | undefined;
let loading: Promise<duckdb.AsyncDuckDBConnection> | undefined;
export async function engine(status: Status) {
  loading ??= (async () => {
    status("Starting query engine…");
    db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
    await db.instantiate(wasmUrl);
    await db.open({
      maximumThreads: 1,
      filesystem: {
        allowFullHTTPReads: false,
        forceFullHTTPReads: false,
        reliableHeadRequests: true,
      },
    });
    connection = await db.connect();
    let bytes = await readCache<ArrayBuffer>(`file:${SHA}`);
    if (!bytes) {
      status("Downloading observations once (9.72 MB)…");
      const response = await fetch(URL, {
        credentials: "omit",
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok)
        throw new Error(`Observations download failed (${response.status}).`);
      bytes = await readWithProgress(response, 9724112, (f) =>
        status("Downloading observations once (9.72 MB)…", f),
      );
      if (bytes.byteLength !== 9724112)
        throw new Error("Unexpected observations size. Cache was not updated.");
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (b) => b.toString(16).padStart(2, "0"),
      ).join("");
      if (hash !== SHA)
        throw new Error("Checksum verification failed. Cache was not updated.");
      await writeCache(`file:${SHA}`, bytes, bytes.byteLength);
    }
    status("Querying verified observations…");
    await db.registerFileBuffer("observations.parquet", new Uint8Array(bytes));
    return connection;
  })();
  try {
    return await loading;
  } catch (error) {
    await dispose();
    throw error;
  }
}
export async function dispose() {
  try {
    await connection?.close();
  } catch {
    /* Worker may already be stopped. */
  }
  try {
    await db?.terminate();
  } catch {
    /* Safe after a failed initialization. */
  }
  connection = undefined;
  db = undefined;
  loading = undefined;
}
export async function cancel() {
  if (connection && db) await connection.cancelSent();
}

// Streams a response body so the loading bar can show download progress.
async function readWithProgress(
  response: Response,
  size: number,
  progress: (fraction: number) => void,
): Promise<ArrayBuffer> {
  if (!response.body) return response.arrayBuffer();
  const out = new Uint8Array(size);
  const reader = response.body.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.byteLength > size) {
      await reader.cancel();
      throw new Error("Unexpected observations size. Cache was not updated.");
    }
    out.set(value, at);
    at += value.byteLength;
    progress(at / size);
  }
  return out.buffer.slice(0, at);
}
