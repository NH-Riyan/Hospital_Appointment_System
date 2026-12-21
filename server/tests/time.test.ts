import { describe, it, expect } from "vitest";
import {
  dhakaToday,
  dhakaNowTime,
  addDays,
  weekdayOf,
  bookingWindow,
  estimatedTime,
  isDateString,
} from "../src/lib/time";

describe("dhakaToday", () => {
  it("uses the Dhaka date, not the UTC date", () => {
    expect(dhakaToday(new Date("2026-12-18T18:30:00Z"))).toBe("2026-12-19");
  });

  it("stays on the same Dhaka date just before Dhaka midnight", () => {
    expect(dhakaToday(new Date("2026-12-18T17:59:00Z"))).toBe("2026-12-18");
  });
});

describe("dhakaNowTime", () => {
  it("returns HH:MM in Dhaka time", () => {
    expect(dhakaNowTime(new Date("2026-12-18T12:05:00Z"))).toBe("18:05");
  });

  it("zero-pads hours and minutes", () => {
    expect(dhakaNowTime(new Date("2026-12-18T18:30:00Z"))).toBe("00:30");
  });
});

describe("addDays", () => {
  it("rolls over the year end", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("subtracts days", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("weekdayOf", () => {
  it("returns 5 for Friday 2026-12-18 (0 = Sunday)", () => {
    expect(weekdayOf("2026-12-18")).toBe(5);
  });
});

describe("bookingWindow", () => {
  it("returns today through today + 6 in Dhaka time", () => {
    expect(bookingWindow(new Date("2026-12-18T06:00:00Z"))).toEqual([
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
    ]);
  });

  it("uses the Dhaka date for a 00:30 Dhaka booking (18:30 UTC the day before)", () => {
    const window = bookingWindow(new Date("2026-12-18T18:30:00Z"));
    expect(window[0]).toBe("2026-12-19");
    expect(window).toHaveLength(7);
    expect(window[6]).toBe("2026-12-25");
  });
});

describe("estimatedTime", () => {
  it("adds before * avgMinutes to the start time", () => {
    expect(estimatedTime("18:00", 14, 10)).toBe("20:20");
  });

  it("wraps past midnight", () => {
    expect(estimatedTime("23:50", 1, 15)).toBe("00:05");
  });

  it("returns the start time when nobody is ahead", () => {
    expect(estimatedTime("09:00", 0, 10)).toBe("09:00");
  });
});

describe("isDateString", () => {
  it("accepts a valid YYYY-MM-DD date", () => {
    expect(isDateString("2026-12-18")).toBe(true);
    expect(isDateString("2028-02-29")).toBe(true);
  });

  it("rejects impossible dates", () => {
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("2026-02-29")).toBe(false);
    expect(isDateString("2026-13-01")).toBe(false);
    expect(isDateString("2026-00-10")).toBe(false);
  });

  it("rejects wrong formats", () => {
    expect(isDateString("2026-1-5")).toBe(false);
    expect(isDateString("18-12-2026")).toBe(false);
    expect(isDateString("2026/12/18")).toBe(false);
    expect(isDateString("2026-12-18T00:00:00Z")).toBe(false);
    expect(isDateString("")).toBe(false);
  });
});
