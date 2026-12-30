import { describe, expect, it } from "vitest";
import { typedDate } from "./typedDate";

// A Wednesday.
const now = new Date(2026, 11, 30, 15, 0);
const read = (text: string) => {
  const t = typedDate(text, now);
  return t && [t.title, t.due];
};

describe("typedDate", () => {
  it("reads near days in English and German", () => {
    expect(read("dentist tomorrow")).toEqual(["dentist", "2026-12-31"]);
    expect(read("Zahnarzt morgen")).toEqual(["Zahnarzt", "2026-12-31"]);
    expect(read("call Anna Today ")).toEqual(["call Anna", "2026-12-30"]);
    expect(read("pack, the day after tomorrow")).toEqual(["pack", "2027-01-01"]);
    expect(read("packen übermorgen")).toEqual(["packen", "2027-01-01"]);
  });

  it("takes a weekday as the next one, and 'next' as next week's", () => {
    expect(read("gym friday")).toEqual(["gym", "2027-01-01"]);
    expect(read("gym on Wednesday")).toEqual(["gym", "2027-01-06"]);
    expect(read("gym next friday")).toEqual(["gym", "2027-01-08"]);
    expect(read("Abgabe am Montag")).toEqual(["Abgabe", "2027-01-04"]);
    expect(read("plan next week")).toEqual(["plan", "2027-01-04"]);
    expect(typedDate("gym next sunday", new Date(2027, 0, 3))?.due).toBe("2027-01-10");
  });

  it("counts days and weeks ahead", () => {
    expect(read("renew in 3 days")).toEqual(["renew", "2027-01-02"]);
    expect(read("renew in two weeks")).toEqual(["renew", "2027-01-13"]);
    expect(read("Service in einer Woche")).toEqual(["Service", "2027-01-06"]);
  });

  it("reads dates, moving past ones to next year", () => {
    expect(read("Miete 1.2.")).toEqual(["Miete", "2027-02-01"]);
    expect(read("Miete 31.12.")).toEqual(["Miete", "2026-12-31"]);
    expect(read("Miete 1.2.2028")).toEqual(["Miete", "2028-02-01"]);
    expect(read("rent 5 jan")).toEqual(["rent", "2027-01-05"]);
    expect(read("rent on March 3rd")).toEqual(["rent", "2027-03-03"]);
    expect(read("Prüfung 14. März 2027")).toEqual(["Prüfung", "2027-03-14"]);
  });

  it("leaves everything else alone", () => {
    for (const text of [
      "",
      "tomorrow",
      "tomorrow's agenda",
      "read about today in history",
      "update to version 1.2",
      "pay 31.2.",
      "talk to Simon",
      "ask if we may",
    ]) {
      expect(read(text)).toBeNull();
    }
  });
});
