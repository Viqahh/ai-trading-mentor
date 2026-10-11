// Bounded status refresh for PENDING turns. The server reports an expired lease (45 s) as FAILED,
// so 30 polls × 2 s covers the whole attempt. Failed fetches count against the same limit.
export const POLL_MS = 2000;
export const MAX_POLLS = 30;
// TA3 image attempts: 60 s deadline, 75 s lease → 40 × 2 s = 80 s.
export const IMAGE_MAX_POLLS = 40;

type Turns = { status: string }[];

/**
 * Polls `load` until no turn is PENDING. Transient load errors keep polling (same budget).
 * After MAX_POLLS calls `onGiveUp` ("ERROR" if the last attempt failed, else "LIMIT").
 * Returns `stop` for unmount; no call happens after stop.
 */
export function startPolling(
  load: () => Promise<Turns>,
  onGiveUp: (reason: "ERROR" | "LIMIT") => void,
  delayMs = POLL_MS,
  max = MAX_POLLS,
  waiting: (turns: Turns) => boolean = (turns) => turns.some((t) => t.status === "PENDING"),
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let polls = 0;
  const tick = async () => {
    if (stopped) return;
    polls++;
    let failed = false;
    try {
      if (!waiting(await load())) return;
    } catch {
      failed = true;
    }
    if (stopped) return;
    if (polls >= max) return onGiveUp(failed ? "ERROR" : "LIMIT");
    timer = setTimeout(tick, delayMs);
  };
  timer = setTimeout(tick, delayMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
