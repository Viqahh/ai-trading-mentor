// Bounded status refresh for PENDING turns. The server reports an expired lease (45 s) as FAILED,
// so 30 polls × 2 s covers the whole attempt; after that the UI stops and asks for a manual reload.
export const POLL_MS = 2000;
export const MAX_POLLS = 30;

export function shouldPoll(turns: { status: string }[], polls: number): boolean {
  return polls < MAX_POLLS && turns.some((t) => t.status === "PENDING");
}
