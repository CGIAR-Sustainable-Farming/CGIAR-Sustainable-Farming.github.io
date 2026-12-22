/**
 * Drives the floating loading indicator (src/components/EraCarobLoading.astro).
 * `busy(message, fraction?)` shows it with a message; with a fraction (0–1)
 * the bar fills, otherwise it slides. Elapsed seconds tick so a long wait
 * still looks alive. `idle()` hides it.
 */
export type Status = (message: string, fraction?: number) => void;

export function loader(id: string) {
  const root = document.getElementById(id);
  if (!root) throw new Error(`Missing loading indicator #${id}`);
  // The layout's <main> has a transform, which would make `position: fixed`
  // relative to <main> instead of the viewport.
  document.body.append(root);
  const msg = root.querySelector<HTMLElement>(".msg");
  const meta = root.querySelector<HTMLElement>(".meta");
  let since = performance.now();
  let fraction: number | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  const tick = () => {
    if (!meta) return;
    const s = Math.round((performance.now() - since) / 1000);
    const parts = [
      fraction == null ? "" : `${Math.round(fraction * 100)}%`,
      s >= 2 ? `${s} s` : "",
    ].filter(Boolean);
    meta.textContent = parts.join(" · ");
  };

  const busy: Status = (message, f) => {
    if (root.dataset.state !== "busy") since = performance.now();
    root.dataset.state = "busy";
    if (msg && msg.textContent !== message) msg.textContent = message;
    fraction = f == null ? undefined : Math.min(1, Math.max(0, f));
    if (fraction == null) root.removeAttribute("data-determinate");
    else {
      root.dataset.determinate = "";
      root.style.setProperty("--p", String(fraction));
    }
    tick();
    timer ??= setInterval(tick, 1000);
  };

  const idle = () => {
    root.dataset.state = "idle";
    fraction = undefined;
    clearInterval(timer);
    timer = undefined;
  };

  // The page starts busy (before this script ran); count from page load.
  since = 0;
  timer = setInterval(tick, 1000);
  return { busy, idle };
}
