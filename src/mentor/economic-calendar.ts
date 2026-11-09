import { z } from "zod";
import type { Action, LearningState } from "./contracts/turn";
import type { Outcome } from "./core/state";

const SOURCE = "Trading Economics";
const WIB = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const dateOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const label = z.string().trim().min(1).max(180);
const value = z.string().trim().max(40).nullish();
const rows = z.array(z.object({
  Date: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z?$/)
    .transform((date) => date.endsWith("Z") ? date : date + "Z")
    .pipe(z.iso.datetime()),
  Event: label, Country: label, Currency: value,
  DateSpan: z.union([z.literal("0"), z.literal("1"), z.literal(0), z.literal(1)]),
  Importance: z.number().int().min(1).max(3),
  Actual: value, Forecast: value, Previous: value,
})).max(1000);

type CalendarRequest = { usOnly: boolean };
export type Calendar = (now: number, request: CalendarRequest) => Promise<{ events: string[]; omitted: number }>;

export function routeEconomicCalendar(action: Action, message: string): CalendarRequest | null {
  if (action !== "ASK" && action !== "EXPLAIN_DIRECTLY") return null;
  const today = /\b(?:hari ini|today)\b/i.test(message);
  const calendar = /\b(?:kalender ekonomi|economic calendar|high[ -]impact|(?:berita|rilis|event)\s+(?:ekonomi|berdampak tinggi))\b/i.test(message);
  const candleQuestion = /\b(?:candle|kenapa|mengapa|penyebab|why)\b/i.test(message);
  if (!today || !calendar || candleQuestion) return null;
  return { usOnly: /\b(?:gold|emas|xau\/?usd|usd)\b/i.test(message) };
}

export function tradingEconomicsCalendar(env: Record<string, string | undefined>, fetcher = fetch): Calendar | null {
  const key = env.TRADING_ECONOMICS_API_KEY?.trim();
  if (env.MENTOR_ECONOMIC_CALENDAR_ENABLED !== "on" || !key) return null;
  return async (now, { usOnly }) => {
    const start = Date.parse(dateOf(now + WIB)) - WIB;
    const end = start + DAY;
    const response = await fetcher(
      `https://api.tradingeconomics.com/calendar/country/All/${dateOf(start)}/${dateOf(end - 1)}?importance=3&f=json`,
      { headers: { Authorization: key }, redirect: "error", signal: AbortSignal.timeout(5000), next: { revalidate: 300 } },
    );
    if (!response.ok) throw new Error("Kalender tidak tersedia.");
    const data = rows.parse(await response.json());
    if (data.length === 1000) throw new Error("Cakupan kalender tidak dapat diverifikasi.");
    const matches = data
      .map((row) => ({ ...row, time: Date.parse(row.Date) }))
      .filter((row) => row.Importance === 3 && row.time >= start && row.time < end
        && (!usOnly || row.Country === "United States" || row.Currency === "USD"))
      .sort((a, b) => a.time - b.time);
    const events = matches.slice(0, 5).map((row) => {
      const exactTime = String(row.DateSpan) === "0";
      const time = exactTime ? new Date(row.time + WIB).toISOString().slice(11, 16) + " WIB" : "Jam belum pasti";
      const released = row.time <= now || !exactTime ? row.Actual : null;
      const status = released ? "Sudah rilis" : exactTime && row.time > now ? "Belum rilis" : "Aktual belum tersedia";
      return `${time} · ${row.Event} (${row.Country}${row.Currency ? ` / ${row.Currency}` : ""}) · ${status}\n`
        + `Aktual ${released || "—"} · Perkiraan ${row.Forecast || "—"} · Sebelumnya ${row.Previous || "—"}`;
    });
    return { events, omitted: matches.length - events.length };
  };
}

export async function answerEconomicCalendar(state: LearningState, now: number, request: CalendarRequest, calendar: Calendar | null): Promise<Outcome> {


  const scope = request.usOnly ? " AS/USD" : "";
  const title = `Kalender ekonomi high impact${scope} · ${dateOf(now + WIB)} WIB`;
  let text: string;
  try {
    if (!calendar) throw new Error("Kalender belum aktif.");
    const { events, omitted } = await calendar(now, request);
    text = events.length
      ? [title, ...events, omitted ? `Ada ${omitted} event lain. Lihat kalender sumber untuk daftar lengkap.` : "", `Sumber data ${SOURCE}.`].filter(Boolean).join("\n\n")
      : `${title}\n\nTidak ada event high impact${scope} pada tanggal ini menurut ${SOURCE}.`;
  } catch {
    text = `${title}\n\nKalender belum bisa diverifikasi.`;
  }
  return {
    status: "COMPLETED", next: state,
    content: { mode: state.mode, assessment: null, sections: [{ kind: "SUMMARY", text, context_ids: [], evidence_refs: [] }],
      follow_up: null, evidence_refs: [], uncertainties: [] },
  };
}
