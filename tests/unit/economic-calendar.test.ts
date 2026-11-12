import { describe, expect, it, vi } from "vitest";
import { answerEconomicCalendar, routeEconomicCalendar, tradingEconomicsCalendar } from "../../src/mentor/economic-calendar";
import { INITIAL_STATE } from "../../src/mentor/contracts/turn";

const now = Date.parse("2026-11-09T01:00:00Z");
const env = { MENTOR_ECONOMIC_CALENDAR_ENABLED: "on", TRADING_ECONOMICS_API_KEY: "mock-key" };
const row = { Date: "2026-11-08T17:00:00", Event: "Fixture release", Country: "United States", Currency: "USD",
  Importance: 3, DateSpan: "0", Actual: "0%", Forecast: "1%", Previous: "2%" };

describe("economic calendar", () => {
  it("routes a standalone calendar question and preserves article/candle questions", () => {
    expect(routeEconomicCalendar("ASK", "High impact news hari ini apa?")).toEqual({ usOnly: false });
    expect(routeEconomicCalendar("ASK", "Kalender ekonomi buat gold hari ini?")).toEqual({ usOnly: true });
    expect(routeEconomicCalendar("ASK", "Berita terbaru silver hari ini?")).toBeNull();
    expect(routeEconomicCalendar("ASK", "Kenapa candle turun? Ada high impact hari ini?")).toBeNull();
    expect(routeEconomicCalendar("PRACTICE", "High impact hari ini apa?")).toBeNull();
  });

  it("uses both UTC dates for a WIB day, filters the endpoints and scope, and hides unreleased actuals", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([
      { ...row, Date: "2026-11-09T17:00:00", Event: "Next day" },
      row,
      { ...row, Date: "2026-11-08T16:59:59", Event: "Previous day" },
      { ...row, Date: "2026-11-09T08:30:00", Event: "Upcoming release" },
      { ...row, Country: "Japan", Currency: "JPY", Event: "Japan fixture" },
      { ...row, Importance: 2, Event: "Medium impact" },
    ]));
    const result = await tradingEconomicsCalendar(env, fetcher)!(now, { usOnly: true });
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://api.tradingeconomics.com/calendar/country/All/2026-11-08/2026-11-09?importance=3&f=json",
      expect.objectContaining({ headers: { Authorization: "mock-key" }, redirect: "error" }),
    );
    expect(result.events).toEqual([
      "00:00 WIB · Fixture release (United States / USD) · Sudah rilis\nAktual 0% · Perkiraan 1% · Sebelumnya 2%",
      "15:30 WIB · Upcoming release (United States / USD) · Belum rilis\nAktual — · Perkiraan 1% · Sebelumnya 2%",
    ]);
  });

  it("separates a verified empty calendar from disabled and malformed data without making extra requests", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json([{ ...row, Date: "bad" }]));
    const answer = async (calendar: ReturnType<typeof tradingEconomicsCalendar>) =>
      (await answerEconomicCalendar(INITIAL_STATE, now, { usOnly: false }, calendar)).content.sections[0].text;
    expect(await answer(tradingEconomicsCalendar({}, fetcher))).toContain("belum bisa diverifikasi");
    expect(fetcher).not.toHaveBeenCalled();
    const calendar = tradingEconomicsCalendar(env, fetcher);
    expect(await answer(calendar)).toContain("Tidak ada event high impact");
    expect(await answer(calendar)).toContain("belum bisa diverifikasi");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
