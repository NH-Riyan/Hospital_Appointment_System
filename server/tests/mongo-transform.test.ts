import { describe, expect, it } from "vitest";
import {
  legacyNote,
  parseVisitingHours,
  parseWorkingDays,
  toApptType,
  toAppointmentStatus,
  toDoctorRow,
  toLabTests,
} from "../scripts/mongo-transform";
import { cloudinaryStorage, encodeKey } from "../src/storage/storage";

describe("parseWorkingDays", () => {
  it("expands a range, wrapping past Saturday", () => {
    expect(parseWorkingDays("sat-thu")).toEqual([6, 0, 1, 2, 3, 4]);
    expect(parseWorkingDays("Sat - Thu")).toEqual([6, 0, 1, 2, 3, 4]);
    expect(parseWorkingDays("Saturday to Monday")).toEqual([6, 0, 1]);
  });
  it("parses lists and single days", () => {
    expect(parseWorkingDays("sun,tue")).toEqual([0, 2]);
    expect(parseWorkingDays("Mon, Wed & Fri")).toEqual([1, 3, 5]);
    expect(parseWorkingDays("fri")).toEqual([5]);
  });
  it("returns [] when unparseable", () => {
    expect(parseWorkingDays("")).toEqual([]);
    expect(parseWorkingDays("whenever")).toEqual([]);
    expect(parseWorkingDays("sat-xyz")).toEqual([]);
  });
});

describe("parseVisitingHours", () => {
  it("parses am/pm ranges", () => {
    expect(parseVisitingHours("5pm - 9pm")).toEqual({ start: "17:00", end: "21:00" });
    expect(parseVisitingHours("10:30am-1pm")).toEqual({ start: "10:30", end: "13:00" });
    expect(parseVisitingHours("12am - 12pm")).toEqual({ start: "00:00", end: "12:00" });
  });
  it("lets the start inherit the end meridiem", () => {
    expect(parseVisitingHours("5-9pm")).toEqual({ start: "17:00", end: "21:00" });
  });
  it("accepts 24-hour times", () => {
    expect(parseVisitingHours("17:00 to 21:00")).toEqual({ start: "17:00", end: "21:00" });
  });
  it("returns null when unparseable", () => {
    expect(parseVisitingHours("")).toBeNull();
    expect(parseVisitingHours("evening")).toBeNull();
    expect(parseVisitingHours("25pm - 9pm")).toBeNull();
  });
});

describe("toDoctorRow", () => {
  const base = {
    _id: "64a000000000000000000001",
    name: "Dr. Rahim",
    email: " Rahim@Example.com ",
    phone: "01700000000",
    specialty: "Cardiology",
    experience: "12",
    fee: "800",
    workingDays: "sat-thu",
    visitingHours: "5pm - 9pm",
    bio: "Hello",
    availability: "yes",
  };

  it("maps fields, forces pending, builds schedules", () => {
    const { doctor, schedules, problems } = toDoctorRow(base);
    expect(doctor).toMatchObject({
      email: "rahim@example.com",
      name: "Dr. Rahim",
      phone: "01700000000",
      specialty: "Cardiology",
      experienceYears: 12,
      consultationFee: 800,
      bio: "Hello",
      status: "pending",
    });
    expect(schedules).toHaveLength(6);
    expect(schedules[0]).toEqual({ weekday: 6, startTime: "17:00", endTime: "21:00", maxPatients: 30, avgMinutes: 10 });
    expect(problems).toEqual([]);
  });

  it("falls back to fullName and yields no schedules for unparseable visitingHours", () => {
    const { doctor, schedules, problems } = toDoctorRow({ ...base, name: undefined, fullName: "Dr. Karim", visitingHours: "evening" });
    expect(doctor.name).toBe("Dr. Karim");
    expect(schedules).toEqual([]);
    expect(problems.join("\n")).toMatch(/visitingHours/);
  });

  it("reports an unparseable workingDays", () => {
    const { schedules, problems } = toDoctorRow({ ...base, workingDays: "???" });
    expect(schedules).toEqual([]);
    expect(problems.join("\n")).toMatch(/workingDays/);
  });

  it("reports hours that end before they start", () => {
    const { schedules, problems } = toDoctorRow({ ...base, visitingHours: "9pm - 5pm" });
    expect(schedules).toEqual([]);
    expect(problems.join("\n")).toMatch(/visitingHours/);
  });

  it("nulls a non-numeric fee and reports it", () => {
    const { doctor, problems } = toDoctorRow({ ...base, fee: "free" });
    expect(doctor.consultationFee).toBeNull();
    expect(problems.join("\n")).toMatch(/fee/);
  });
});

describe("toAppointmentStatus", () => {
  const today = "2026-12-18";
  it("visited is completed", () => {
    expect(toAppointmentStatus({ visited: true, appointmentDate: new Date("2026-12-10T00:00:00Z") }, today)).toBe("completed");
  });
  it("past and not visited is no_show", () => {
    expect(toAppointmentStatus({ visited: false, appointmentDate: new Date("2026-12-17T00:00:00Z") }, today)).toBe("no_show");
    expect(toAppointmentStatus({ appointmentDate: "2026-12-01" }, today)).toBe("no_show");
  });
  it("today and future is booked", () => {
    expect(toAppointmentStatus({ appointmentDate: new Date("2026-12-18T00:00:00Z") }, today)).toBe("booked");
    expect(toAppointmentStatus({ appointmentDate: new Date("2026-12-20T00:00:00Z") }, today)).toBe("booked");
  });
});

describe("toApptType", () => {
  it("maps report to report_review, everything else to consultation", () => {
    expect(toApptType({ appointmentType: "Report Review" })).toBe("report_review");
    expect(toApptType({ appointmentType: "report" })).toBe("report_review");
    expect(toApptType({ appointmentType: "New Patient" })).toBe("consultation");
    expect(toApptType({})).toBe("consultation");
  });
});

describe("legacyNote", () => {
  it("appends the report link", () => {
    expect(legacyNote({ note: "Chest pain", reportLink: "https://x/y.pdf" })).toBe("Chest pain\nLegacy report link: https://x/y.pdf");
    expect(legacyNote({ reportLink: "https://x/y.pdf" })).toBe("Legacy report link: https://x/y.pdf");
  });
  it("returns the note alone, or null", () => {
    expect(legacyNote({ note: " hi " })).toBe("hi");
    expect(legacyNote({ note: "" })).toBeNull();
    expect(legacyNote({})).toBeNull();
  });
});

describe("toLabTests", () => {
  it("maps known names to catalog codes and unknown to legacy", () => {
    const { tests, problems } = toLabTests({ tests: [{ name: "lipid profile", price: 999 }, { name: "Mystery Panel", price: "250" }] });
    expect(tests[0]).toEqual({ code: "lipid-profile", name: "Lipid Profile", price: 999 });
    expect(tests[1]).toEqual({ code: "legacy", name: "Mystery Panel", price: 250 });
    expect(problems.join("\n")).toMatch(/Mystery Panel/);
  });
});

describe("legacy storage keys", () => {
  const storage = cloudinaryStorage({ cloudName: "x", apiKey: "y", apiSecret: "z" });
  it("signedUrl returns legacy URLs unchanged", () => {
    expect(storage.signedUrl("legacy:https://res.cloudinary.com/a/b.pdf", 300)).toBe("https://res.cloudinary.com/a/b.pdf");
  });
  it("remove is a no-op for legacy keys", async () => {
    await expect(storage.remove("legacy:https://res.cloudinary.com/a/b.pdf")).resolves.toBeUndefined();
  });
  it("still signs normal keys", () => {
    const url = storage.signedUrl(encodeKey({ resourceType: "image", format: "pdf", publicId: "a/b" }), 300);
    expect(url).toMatch(/^https:\/\/api\.cloudinary\.com\//);
  });
});
