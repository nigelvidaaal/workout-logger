import { buildHistoryWeek } from "./historyWeek";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test("in the evening, today is still today and not tomorrow", () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.useFakeTimers({ now: new Date("2026-12-27T05:00:00Z") }); // Dec 26, 9 PM in LA

  const week = buildHistoryWeek([
    { day: "2026-12-26T00:00:00.000Z", set_count: 1 },
    { day: "2026-12-27T00:00:00.000Z", set_count: 0 },
  ]);
  expect(week.map((day) => day.isToday)).toEqual([true, false]);
});
