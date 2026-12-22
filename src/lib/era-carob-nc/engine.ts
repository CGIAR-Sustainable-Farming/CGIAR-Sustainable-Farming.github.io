const wasmPin =
  "3abdec74989dcc54d2f2ea5621f611f3c45db1e7dff2f408476014d82beb2029";

import * as duckdb from "@duckdb/duckdb-wasm";
import workerUrl from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import wasmUrl from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import type { Status } from "./loading";
import { verifiedFile } from "./range";

import { FILES } from "./release";

let db: duckdb.AsyncDuckDB | undefined;
let connection: duckdb.AsyncDuckDBConnection | undefined;
let loading: Promise<duckdb.AsyncDuckDBConnection> | undefined;
export async function engine(status: Status) {
  loading ??= (async () => {
    status("Starting query engine…");
    db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));

    const key = wasmUrl + "?v=" + wasmPin;
    const cache = await globalThis.caches
      ?.open("sfp-era-carob-nc-runtime-v1")
      .catch(() => undefined);
    const saved = await cache?.match(key).catch(() => undefined);
    const valid = async (blob: Blob) => {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        await blob.arrayBuffer(),
      );
      return (
        Array.from(new Uint8Array(bytes), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("") === wasmPin
      );
    };
    let module = await saved?.blob().catch(() => undefined);
    if (!module || !(await valid(module))) {
      const wasm = await fetch(key, { cache: "reload" });
      if (!wasm.ok) throw new Error("Could not load the query engine");
      module = await wasm.blob();
      if (!(await valid(module)))
        throw new Error("Query engine checksum mismatch");
      await cache
        ?.put(
          key,
          new Response(module, {
            headers: { "Content-Type": "application/wasm" },
          }),
        )
        .catch(() => undefined);
    }
    const runtime = globalThis.URL.createObjectURL(module);
    try {
      await db.instantiate(runtime);
    } finally {
      globalThis.URL.revokeObjectURL(runtime);
    }
    await db.open({
      maximumThreads: 1,
      filesystem: {
        allowFullHTTPReads: false,
        forceFullHTTPReads: false,
        reliableHeadRequests: true,
      },
    });
    connection = await db.connect();
    status("Downloading verified subset…");
    const bytes = await verifiedFile(FILES.observations, (f) =>
      status("Downloading verified subset…", f),
    );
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
