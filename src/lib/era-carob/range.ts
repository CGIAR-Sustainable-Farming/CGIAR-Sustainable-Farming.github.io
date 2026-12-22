import { readCache, writeCache } from "./cache";
import { BASE, type FILES } from "./release";

// Retry an interrupted range once. Never retry bad data or silently fetch
// the entire remote file when an HTTP server ignores a Range header.
export async function rangeBytes(
  url: string,
  start: number,
  stop: number,
  size: number,
  retry = true,
): Promise<ArrayBuffer> {
  const signal = AbortSignal.timeout(30000);
  try {
    const res = await fetch(url, {
      credentials: "omit",
      headers: { Range: `bytes=${start}-${stop - 1}` },
      signal,
    });
    if (
      res.status !== 206
      || res.headers.get("Content-Range")
        !== `bytes ${start}-${stop - 1}/${size}`
    ) {
      await res.body?.cancel();
      throw new Error(
        "Expected the exact partial response. Check range support and CORS.",
      );
    }
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength !== stop - start) throw new Error("Incomplete range");
    return bytes;
  } catch (error) {
    if (
      retry
      && signal.aborted
      && signal.reason?.name === "TimeoutError"
      && error instanceof DOMException
      && ["TimeoutError", "AbortError"].includes(error.name)
    ) {
      return rangeBytes(url, start, stop, size, false);
    }
    throw error;
  }
}
type FileSpec = (typeof FILES)[keyof typeof FILES];
export async function verifiedFile(
  file: FileSpec,
  progress?: (f: number) => void,
) {
  const key = "file:" + file.sha;
  const valid = async (data: ArrayBuffer) =>
    data.byteLength === file.bytes
    && Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("") === file.sha;
  const saved = await readCache<ArrayBuffer>(key);
  if (saved instanceof ArrayBuffer && (await valid(saved))) return saved;
  const result = new Uint8Array(file.bytes);
  let cursor = 0,
    received = 0;
  const abort = { failed: false };
  async function worker() {
    while (!abort.failed && cursor < file.bytes) {
      const start = cursor;
      cursor = Math.min(file.bytes, start + 524288);
      try {
        const bytes = await rangeBytes(
          BASE + "/" + file.name,
          start,
          cursor,
          file.bytes,
        );
        result.set(new Uint8Array(bytes), start);
        received += bytes.byteLength;
        progress?.(received / file.bytes);
      } catch (err) {
        abort.failed = true;
        throw err;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (received !== file.bytes || !(await valid(result.buffer)))
    throw new Error("File checksum mismatch");
  await writeCache(key, result.buffer, file.bytes);
  return result.buffer;
}
