import { toISODate } from "./date";

/**
 * A due date typed at the end of a task: "dentist tomorrow", "Miete 1.2.".
 * English and German. Only the last words count, so "tomorrow's agenda" stays
 * a title; the date shows before the task is saved, and choosing one by hand
 * (or clearing it) wins.
 */
export interface TypedDate {
  /** What was typed, without the date. */
  title: string;
  /** `YYYY-MM-DD`. */
  due: string;
}

/** From Sunday, as `Date.getDay` counts. */
const DAYS = [
  "sunday|sonntag",
  "monday|mon|montag",
  "tuesday|tues?|dienstag",
  "wednesday|wed|mittwoch",
  "thursday|thurs?|donnerstag",
  "friday|fri|freitag",
  "saturday|samstag",
];
const MONTHS = [
  "january|jan|januar",
  "february|feb|februar",
  "march|mar|märz",
  "april|apr",
  "may|mai",
  "june|jun|juni",
  "july|jul|juli",
  "august|aug",
  "september|sept?",
  "october|oct|oktober|okt",
  "november|nov",
  "december|dec|dezember|dez",
];
const NUMBERS: Record<string, number> = {
  a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7,
};

const day = DAYS.join("|");
const month = MONTHS.join("|");
const indexIn = (names: string[], word: string) =>
  names.findIndex((n) => new RegExp(`^(?:${n})$`, "i").test(word));

const plus = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/** That day this year, or next year once it is over. Null for 31 February. */
function onDay(now: Date, d: number, m: number, year?: string): Date | null {
  const y = year ? (year.length === 2 ? 2000 + Number(year) : Number(year)) : now.getFullYear();
  const date = new Date(y, m, d);
  if (date.getMonth() !== m || date.getDate() !== d) {
    // 29 February, typed in a year without one.
    return year || y >= now.getFullYear() + 1 ? null : onDay(now, d, m, String(y + 1));
  }
  return !year && date < plus(now, 0) ? onDay(now, d, m, String(y + 1)) : date;
}

const RULES: [RegExp, (m: RegExpMatchArray, now: Date) => Date | null][] = [
  [/(?:the )?day after tomorrow|übermorgen/, (_, now) => plus(now, 2)],
  [/today|heute/, (_, now) => plus(now, 0)],
  [/tomorrow|morgen/, (_, now) => plus(now, 1)],
  [
    /next week|nächste woche/,
    (_, now) => plus(now, ((8 - now.getDay()) % 7) || 7),
  ],
  [
    new RegExp(`(?:on |by |am |bis )?(next |nächsten )?(${day})`),
    (m, now) => {
      const wanted = indexIn(DAYS, m[2]);
      const monday = ((8 - now.getDay()) % 7) || 7;
      // "next friday": the one in the coming week, which starts on Monday.
      if (m[1]) return plus(now, monday + ((wanted + 6) % 7));
      return plus(now, ((wanted - now.getDay() + 7) % 7) || 7);
    },
  ],
  [
    new RegExp(`in (\\d{1,3}|${Object.keys(NUMBERS).join("|")}) (days?|weeks?|tag(?:en)?|wochen?)`),
    (m, now) => {
      const n = NUMBERS[m[1].toLowerCase()] ?? Number(m[1]);
      return plus(now, /^w/i.test(m[2]) ? n * 7 : n);
    },
  ],
  [
    // The dot or the year has to be there: "version 1.2" is no date.
    /(?:on |by |am |bis )?(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?/,
    (m, now) => onDay(now, Number(m[1]), Number(m[2]) - 1, m[3]),
  ],
  [
    new RegExp(`(?:on |by |am |bis )?(\\d{1,2})(?:\\.|st|nd|rd|th)? (${month})(?: (\\d{4}))?`),
    (m, now) => onDay(now, Number(m[1]), indexIn(MONTHS, m[2]), m[3]),
  ],
  [
    new RegExp(`(?:on |by )?(${month}) (\\d{1,2})(?:st|nd|rd|th)?`),
    (m, now) => onDay(now, Number(m[2]), indexIn(MONTHS, m[1])),
  ],
];

const ENDINGS = RULES.map(
  ([rule, read]) => [new RegExp(`^(.*?\\S)[\\s,]+(?:${rule.source})$`, "i"), read] as const,
);

export function typedDate(text: string, now: Date = new Date()): TypedDate | null {
  const typed = text.trim().replace(/\s+/g, " ");
  for (const [ending, read] of ENDINGS) {
    const found = typed.match(ending);
    if (!found) continue;
    const title = found[1].replace(/[\s,]+$/, "");
    // The rule counts its own groups from 1.
    const date = read(found.slice(1) as RegExpMatchArray, now);
    if (date && title) return { title, due: toISODate(date) };
  }
  return null;
}
