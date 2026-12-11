// Calendars (FG's Calendar): each game's own, the GM's to choose. A calendar
// is its months in order (a festival is a month of a few days, as FG lists
// Needfest beside Fireseek), its days of the week, its era, and its leap
// years. A date is a year and a day of that year (0 is its first day), plus
// an hour and a minute. Shared by the table server (which keeps the date and
// the notes) and the Calendar window (which draws the year).
import { rulesetNamed } from "./rulesets/registry.mjs";

const GREYHAWK_WEEK = ["Starday", "Sunday", "Moonday", "Godsday", "Waterday", "Earthday", "Freeday"];
const month = (name, days, extra = {}) => ({ name, days, ...extra });

export const CALENDARS = [
  {
    id: "gregorian",
    name: "Gregorian",
    era: "AD",
    year: 1250,
    week: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    months: [month("January", 31), month("February", 28, { leap: 1 }), month("March", 31), month("April", 30), month("May", 31), month("June", 30), month("July", 31), month("August", 31), month("September", 30), month("October", 31), month("November", 30), month("December", 31)],
    leap: (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0,
    // The real week: 1 January of year 0 (proleptic) was a Saturday, so 1 January 2026 is a Thursday.
    weekOffset: 6,
    // The Moon: a mean synodic month of 29.530589 days, new on 6 January 2000 at 18:14 UTC.
    moons: [{ name: "The Moon", cycle: 29.530589, newMoon: [2000, 0, 6, 0.76] }],
    // Holidays on days (FG's: month 0-based, day 1-based, days long).
    holidays: [
      { name: "New Year's Day", month: 0, day: 1 },
      { name: "Midsummer's Eve", month: 5, day: 23 },
      { name: "All Hallows' Eve", month: 9, day: 31 },
      { name: "Christmas Day", month: 11, day: 25 },
      { name: "New Year's Eve", month: 11, day: 31 },
    ],
  },
  {
    id: "greyhawk",
    name: "Greyhawk (Common Year)",
    era: "CY",
    year: 576,
    week: GREYHAWK_WEEK,
    // Each month and festival begins on Starday (28- and 7-day blocks).
    weekRestarts: true,
    // Luna's 28 days and Celene's 91 both fit the 364-day year: Luna full on 11 Fireseek,
    // Celene on the fourth day of each festival (Needfest, Growfest, Richfest, Brewfest).
    moons: [
      { name: "Luna", cycle: 28, fullMoon: [576, 1, 11] },
      { name: "Celene", cycle: 91, fullMoon: [576, 0, 4] },
    ],
    months: [
      month("Needfest", 7, { festival: true }),
      month("Fireseek", 28),
      month("Readying", 28),
      month("Coldeven", 28),
      month("Growfest", 7, { festival: true }),
      month("Planting", 28),
      month("Flocktime", 28),
      month("Wealsun", 28),
      month("Richfest", 7, { festival: true }),
      month("Reaping", 28),
      month("Goodmonth", 28),
      month("Harvester", 28),
      month("Brewfest", 7, { festival: true }),
      month("Patchwall", 28),
      month("Ready'reat", 28),
      month("Sunsebb", 28),
    ],
  },
  {
    id: "harptos",
    name: "Harptos (Forgotten Realms)",
    era: "DR",
    year: 1492,
    // Tendays: the days are named by their place in the tenday.
    week: ["First-day", "Second-day", "Third-day", "Fourth-day", "Fifth-day", "Sixth-day", "Seventh-day", "Eighth-day", "Ninth-day", "Tenth-day"],
    weekRestarts: true,
    // Selûne: 30 days 10.5 hours (48 cycles in the four years to Shieldmeet), full on 1 Hammer 1372 DR.
    moons: [{ name: "Selûne", cycle: 30.4375, fullMoon: [1372, 0, 1] }],
    months: [
      month("Hammer", 30),
      month("Midwinter", 1, { festival: true }),
      month("Alturiak", 30),
      month("Ches", 30),
      month("Tarsakh", 30),
      month("Greengrass", 1, { festival: true }),
      month("Mirtul", 30),
      month("Kythorn", 30),
      month("Flamerule", 30),
      month("Midsummer", 1, { festival: true }),
      month("Shieldmeet", 0, { festival: true, leap: 1 }),
      month("Eleasis", 30),
      month("Eleint", 30),
      month("Highharvestide", 1, { festival: true }),
      month("Marpenoth", 30),
      month("Uktar", 30),
      month("Feast of the Moon", 1, { festival: true }),
      month("Nightal", 30),
    ],
    leap: (year) => year % 4 === 0,
  },
  {
    id: "mystara",
    name: "Thyatian (Mystara)",
    era: "AC",
    year: 1000,
    // Twelve months of four weeks, each beginning on Lunadain; no leap days.
    week: ["Lunadain", "Gromdain", "Tserdain", "Moldain", "Nytdain", "Loshdain", "Soladain"],
    weekRestarts: true,
    // Matera: 28 days, full on the 15th of every month (Patera is unseen from the ground).
    moons: [{ name: "Matera", cycle: 28, fullMoon: [1000, 0, 15] }],
    months: ["Nuwmont", "Vatermont", "Thaumont", "Flaurmont", "Yarthmont", "Klarmont", "Felmont", "Fyrmont", "Ambyrmont", "Sviftmont", "Eirmont", "Kaldmont"].map((name) => month(name, 28)),
  },
  {
    id: "golarion",
    name: "Golarion (Absalom Reckoning)",
    era: "AR",
    year: 4710,
    // Somal: 29.5 days, new on 1 Abadius 4700 AR.
    moons: [{ name: "Somal", cycle: 29.5, newMoon: [4700, 0, 1] }],
    week: ["Moonday", "Toilday", "Wealday", "Oathday", "Fireday", "Starday", "Sunday"],
    months: [month("Abadius", 31), month("Calistril", 28, { leap: 1 }), month("Pharast", 31), month("Gozran", 30), month("Desnus", 31), month("Sarenith", 30), month("Erastus", 31), month("Arodus", 31), month("Rova", 30), month("Lamashan", 31), month("Neth", 30), month("Kuthona", 31)],
    leap: (year) => year % 8 === 0,
  },
  {
    id: "imperial",
    name: "Imperial (Traveller)",
    era: "",
    year: 1105,
    // Day 001 is Holiday; the rest are 52 weeks of seven days (written 045-1105).
    week: ["Wonday", "Tuday", "Thirday", "Forday", "Fiday", "Sixday", "Senday"],
    weekRestarts: true,
    imperial: true,
    months: [month("Holiday", 1, { festival: true }), ...Array.from({ length: 13 }, (_, index) => month(`Month ${index + 1}`, 28))],
  },
  {
    id: "waning",
    name: "The Waning Count (Descending Darkness)",
    era: "WC",
    year: 313,
    week: ["Ashday", "Lampday", "Graveday", "Wardday", "Hollowday", "Restday"],
    months: [
      month("Deepdark", 30),
      month("Frostmourn", 30),
      month("Thaw", 30),
      month("Lanternfast", 3, { festival: true }),
      month("Seedwake", 30),
      month("Bloomtide", 30),
      month("Highsun", 30),
      month("Emberwane", 30),
      month("Harvest", 30),
      month("Duskmoot", 30),
      month("Leaffall", 30),
      month("Gloaming", 30),
      month("Longest Night", 2, { festival: true }),
    ],
  },
  {
    id: "astra",
    name: "Standard Cycle (Apeira Astra)",
    era: "SC",
    year: 3127,
    // Ten-day spans, numbered; five null days between the years.
    week: ["Span 1", "Span 2", "Span 3", "Span 4", "Span 5", "Span 6", "Span 7", "Span 8", "Span 9", "Span 10"],
    weekRestarts: true,
    months: [...Array.from({ length: 12 }, (_, index) => month(`Cycle-month ${String(index + 1).padStart(2, "0")}`, 30)), month("Null days", 5, { festival: true })],
  },
  {
    id: "eberron",
    name: "Galifar (Eberron)",
    era: "YK",
    year: 998,
    // Twelve 28-day months of four 7-day weeks (336 days), each month tied to one of the twelve moons.
    week: ["Sul", "Mol", "Zol", "Wir", "Zor", "Far", "Sar"],
    weekRestarts: true,
    moons: [
      { name: "Zarantyr", cycle: 28, fullMoon: [998, 0, 14] },
      { name: "Olarune", cycle: 36, fullMoon: [998, 1, 10] },
      { name: "Barrakas", cycle: 40, fullMoon: [998, 7, 20] },
    ],
    months: ["Zarantyr", "Olarune", "Therendor", "Eyre", "Dravago", "Nymm", "Lharvion", "Barrakas", "Rhaan", "Sypheros", "Aryth", "Vult"].map((name) => month(name, 28)),
    holidays: [
      { name: "Sun's Blessing", month: 2, day: 15 },
      { name: "Aureon's Crown", month: 4, day: 26 },
      { name: "Brightblade", month: 5, day: 12 },
      { name: "The Hunt", month: 7, day: 4 },
      { name: "Ascension", month: 9, day: 1 },
      { name: "Long Shadows", month: 11, day: 26, days: 3 },
    ],
  },
  {
    id: "krynn",
    name: "Solamnic (Dragonlance / Krynn)",
    era: "AC",
    year: 351,
    week: ["Gileadai", "Luindai", "Nuindai", "Soldai", "Manthus", "Shinarai", "Boreadai"],
    weekRestarts: true,
    // The three moons of magic: Solinari (36d), Lunitari (28d), Nuitari (8d); aligned on the Night of the Eye.
    moons: [
      { name: "Solinari", cycle: 36, fullMoon: [351, 0, 1] },
      { name: "Lunitari", cycle: 28, fullMoon: [351, 0, 1] },
      { name: "Nuitari", cycle: 8, fullMoon: [351, 0, 1] },
    ],
    months: ["Newkolt", "Deepkolt", "Brookgreen", "Yurthgreen", "Fleurgreen", "Holmswelt", "Fierswelt", "Paleswelt", "Reapember", "Gildember", "Darkember", "Frostkolt"].map((name) => month(name, 28)),
  },
  {
    id: "exandria",
    name: "Exandrian (Exandria)",
    era: "PD",
    year: 835,
    week: ["Miresen", "Grissen", "Whelsen", "Conthsen", "Folsen", "Yulisen", "Da'leysen"],
    moons: [
      { name: "Catha", cycle: 33, fullMoon: [835, 0, 15] },
      { name: "Ruidus", cycle: 328, fullMoon: [835, 6, 1] },
    ],
    months: [
      month("Horisal", 29),
      month("Misuthar", 30),
      month("Dualahei", 30),
      month("Thunsheer", 31),
      month("Unndilar", 28),
      month("Brussendar", 31),
      month("Sydenstar", 32),
      month("Fessuran", 29),
      month("Quen'pillar", 27),
      month("Cuersaar", 29),
      month("Duscar", 32),
    ],
    holidays: [
      { name: "New Dawn", month: 0, day: 1 },
      { name: "Winter's Crest", month: 10, day: 20 },
    ],
  },
  {
    id: "aihrde",
    name: "Aihrde (Castles & Crusades)",
    era: "AK",
    year: 1350,
    week: ["Firstday", "Secondday", "Thirdday", "Fourthday", "Fifthday", "Sixthday", "Seventhday"],
    moons: [{ name: "Lun", cycle: 28, fullMoon: [1350, 0, 14] }],
    months: [
      month("Erstdain", 30),
      month("Regnerisch", 30),
      month("Lothian", 30),
      month("Uthdain", 30),
      month("Feast of the Unmaking", 7, { festival: true }),
      month("Falkhyn", 30),
      month("Trocken", 30),
      month("Frostig", 30),
      month("Erstfhroe", 30),
      month("Lexlicht", 30),
      month("Nochturn", 30),
      month("Winterdark", 30),
      month("Arist", 30),
    ],
    holidays: [
      { name: "Coronation Day", month: 8, day: 11 },
      { name: "BirthRight", month: 9, day: 11 },
    ],
  },
  {
    id: "warhammer",
    name: "Imperial (The Old World / Warhammer)",
    era: "IC",
    year: 2512,
    week: ["Wellentag", "Aubentag", "Marktag", "Backertag", "Bezahltag", "Konigstag", "Angestag", "Festag"],
    moons: [
      { name: "Mannslieb", cycle: 25, fullMoon: [2512, 0, 1] },
      { name: "Morrslieb", cycle: 40, fullMoon: [2512, 0, 1] },
    ],
    months: [
      month("Hexenstag", 1, { festival: true }),
      month("Nachexen", 32),
      month("Jahrdrung", 33),
      month("Mitterfruhl", 1, { festival: true }),
      month("Pflugzeit", 33),
      month("Sigmarzeit", 33),
      month("Sommerzeit", 33),
      month("Sonnstill", 1, { festival: true }),
      month("Vorgeheim", 33),
      month("Geheimnistag", 1, { festival: true }),
      month("Nachgeheim", 32),
      month("Erntezeit", 33),
      month("Mittherbst", 1, { festival: true }),
      month("Brauzeit", 33),
      month("Kaldezeit", 33),
      month("Ulriczeit", 33),
      month("Mondstille", 1, { festival: true }),
      month("Vorhexen", 33),
    ],
  },
  {
    id: "shire",
    name: "Shire Reckoning (Middle-earth)",
    era: "SR",
    year: 1418,
    week: ["Sterday", "Sunday", "Monday", "Trewsday", "Hevensday", "Mersday", "Highday"],
    // Shire Reform: Mid-year's Day and Overlithe stand outside the week, so the remaining 364 days
    // (52 exact 7-day weeks) run continuously without skipping weekdays and repeat every year.
    skipWeekdays: ["Mid-year's Day", "Overlithe"],
    moons: [{ name: "Isil", cycle: 29.530589, newMoon: [1418, 0, 1] }],
    months: [
      month("2 Yule", 1, { festival: true }),
      month("Afteryule", 30),
      month("Solmath", 30),
      month("Rethe", 30),
      month("Astron", 30),
      month("Thrimidge", 30),
      month("Forelithe", 30),
      month("1 Lithe", 1, { festival: true }),
      month("Mid-year's Day", 1, { festival: true }),
      month("Overlithe", 0, { festival: true, leap: 1 }),
      month("2 Lithe", 1, { festival: true }),
      month("Afterlithe", 30),
      month("Wedmath", 30),
      month("Halimath", 30),
      month("Winterfilth", 30),
      month("Blotmath", 30),
      month("Foreyule", 30),
      month("1 Yule", 1, { festival: true }),
    ],
    leap: (year) => year % 4 === 0 && year % 100 !== 0,
  },
  {
    id: "barovia",
    name: "Barovian (Ravenloft)",
    era: "BC",
    year: 735,
    week: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    weekRestarts: true,
    moons: [{ name: "The Pale Moon", cycle: 28, fullMoon: [735, 0, 14] }],
    months: ["Wolf Moon", "Snow Moon", "Storm Moon", "Rain Moon", "Flower Moon", "Sun Moon", "Buck Moon", "Harvest Moon", "Hunter's Moon", "Blood Moon", "Frost Moon", "Long Night Moon"].map((name) => month(name, 28)),
  },
  {
    id: "athas",
    name: "King's Age (Dark Sun / Athas)",
    era: "FY",
    year: 1,
    week: ["Firstday", "Secondday", "Thirdday", "Fourthday", "Fifthday", "Sixthday"],
    weekRestarts: true,
    moons: [
      { name: "Ral", cycle: 33, fullMoon: [1, 0, 1] },
      { name: "Guthay", cycle: 125, fullMoon: [1, 0, 1] },
    ],
    months: [
      month("Morrow", 30),
      month("Breeze", 30),
      month("Mist", 30),
      month("Bloom", 30),
      month("Highest Sun", 5, { festival: true }),
      month("Searing", 30),
      month("Scorch", 30),
      month("Blaze", 30),
      month("Silt", 30),
      month("Cooling", 5, { festival: true }),
      month("Wane", 30),
      month("Dusk", 30),
      month("Gale", 30),
      month("Chill", 30),
      month("Soaring Sun", 5, { festival: true }),
    ],
  },
  {
    id: "fantasy12",
    name: "Generic Fantasy (12 × 30 days)",
    era: "AE",
    year: 1000,
    week: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    moons: [{ name: "Moon", cycle: 30, fullMoon: [1000, 0, 15] }],
    months: ["Deepwinter", "Snowmelt", "Firstseed", "Rainfall", "Blossom", "Highsun", "Sunfade", "Harvest", "Leaffall", "Frostfall", "Darktide", "Midwinter"].map((name) => month(name, 30)),
  },
  {
    id: "lunar13",
    name: "Lunar Calendar (13 × 28 days)",
    era: "Year",
    year: 1,
    week: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    weekRestarts: true,
    moons: [{ name: "Moon", cycle: 28, fullMoon: [1, 0, 14] }],
    months: [...Array.from({ length: 13 }, (_, index) => month(`Month ${index + 1}`, 28)), month("Year Day", 1, { festival: true })],
  },
];

// Each game's own calendar (its manifest's calendar; the GM may choose any).
// Games with no manifest yet keep theirs here.
const WITHOUT_MANIFEST = { "Pathfinder 1E": "golarion", "Pathfinder 2E": "golarion" };
export const calendarFor = (ruleset = "") => rulesetNamed(ruleset)?.calendar ?? WITHOUT_MANIFEST[ruleset] ?? "gregorian";
export const calendarOf = (id) => CALENDARS.find((item) => item.id === id) ?? CALENDARS[0];

// A setting book's calendar: the one its pack names (manifest calendar), else
// known by the world it is about. Made active, the book sets the campaign's.
const SETTINGS = [
  ["mystara", /mystara|known world|karameikos|thyatis|glantri|\bgaz\s?\d/i],
  ["greyhawk", /greyhawk|flanaess|\boerth\b/i],
  ["harptos", /forgotten realms|faer[uû]n|sword coast|waterdeep|\bthe realms\b/i],
  ["golarion", /golarion|inner sea|absalom/i],
  ["eberron", /eberron|khorvaire|sharn|galifar/i],
  ["krynn", /dragonlance|\bkrynn\b|ansalon|solamnia/i],
  ["exandria", /exandria|wildemount|tal'dorei/i],
  ["aihrde", /aihrde|aufstrag|codex of aihrde/i],
  ["warhammer", /warhammer|reikland|altdorf|old world/i],
  ["shire", /middle-?earth|\bshire\b|eriador|gondor/i],
  ["barovia", /ravenloft|barovia|strahd/i],
  ["athas", /dark sun|\bathas\b|\btyr\b/i],
];
export function settingCalendar(book = {}) {
  if (CALENDARS.some((item) => item.id === book.calendar)) return book.calendar;
  const words = `${book.title ?? ""} ${book.name ?? ""} ${book.category ?? ""}`;
  return SETTINGS.find(([, test]) => test.test(words))?.[0] ?? null;
}

// The months of a year (a leap year's extra days added), cached per calendar for normal vs leap years.
const monthCache = new WeakMap();
function cachedMonths(calendar, leap) {
  let entry = monthCache.get(calendar);
  if (!entry) {
    const build = (isLeap) => {
      const list = calendar.months.map((item) => ({ ...item, days: item.days + (isLeap && item.leap ? item.leap : 0) })).filter((item) => item.days > 0);
      const days = list.reduce((sum, item) => sum + item.days, 0);
      return { list, days };
    };
    entry = { normal: build(false), leap: null };
    monthCache.set(calendar, entry);
  }
  if (!leap) return entry.normal;
  if (!entry.leap) {
    const list = calendar.months.map((item) => ({ ...item, days: item.days + (item.leap ? item.leap : 0) })).filter((item) => item.days > 0);
    const days = list.reduce((sum, item) => sum + item.days, 0);
    entry.leap = { list, days };
  }
  return entry.leap;
}
export function monthsOf(calendar, year) {
  const leap = calendar.leap ? Boolean(calendar.leap(year)) : false;
  return cachedMonths(calendar, leap).list;
}
export const daysIn = (calendar, year) => cachedMonths(calendar, calendar.leap ? Boolean(calendar.leap(year)) : false).days;

// A day of the year as a month and its day (1-based), and back.
export function monthDay(calendar, year, dayOfYear) {
  let left = dayOfYear;
  const months = monthsOf(calendar, year);
  for (let index = 0; index < months.length; index++) {
    if (left < months[index].days) return { month: index, day: left + 1, name: months[index].name, festival: Boolean(months[index].festival) };
    left -= months[index].days;
  }
  const last = months.length - 1;
  return { month: last, day: months[last].days, name: months[last].name, festival: Boolean(months[last].festival) };
}
export function dayOfYear(calendar, year, monthIndex, day) {
  const months = monthsOf(calendar, year);
  const index = Math.max(0, Math.min(months.length - 1, monthIndex));
  let offset = 0;
  for (let i = 0; i < index; i++) offset += months[i].days;
  return offset + Math.max(1, Math.min(months[index].days, day)) - 1;
}

// The days of the years before a year, from year 0 (less than nothing before it).
// Every leap rule here repeats in 400 years, so whole runs of 400 are counted at once and cached per year.
const daysOf400 = new WeakMap();
const daysBeforeCache = new WeakMap();
function daysBefore(calendar, year) {
  if (!calendar.leap) return year * daysIn(calendar, 0);
  let byYear = daysBeforeCache.get(calendar);
  if (!byYear) {
    byYear = new Map();
    daysBeforeCache.set(calendar, byYear);
  }
  const cached = byYear.get(year);
  if (cached !== undefined) return cached;
  if (!daysOf400.has(calendar)) {
    let sum = 0;
    for (let y = 0; y < 400; y++) sum += daysIn(calendar, y);
    daysOf400.set(calendar, sum);
  }
  const runs = Math.floor(year / 400);
  let total = runs * daysOf400.get(calendar);
  for (let y = runs * 400; y < year; y++) total += daysIn(calendar, y);
  byYear.set(year, total);
  if (byYear.size > 64) byYear.delete(byYear.keys().next().value);
  return total;
}

// The day of the week a day falls on (an index into calendar.week).
export function weekday(calendar, year, day) {
  if (calendar.imperial) return day === 0 ? -1 : (day - 1) % 7;
  if (calendar.skipWeekdays?.length) {
    const months = monthsOf(calendar, year);
    let left = day;
    let counted = 0;
    for (const m of months) {
      const skipped = calendar.skipWeekdays.includes(m.name);
      if (left < m.days) return skipped ? -1 : (counted + left) % calendar.week.length;
      left -= m.days;
      if (!skipped) counted += m.days;
    }
    return -1;
  }
  if (calendar.weekRestarts) return (monthDay(calendar, year, day).day - 1) % calendar.week.length;
  // Days counted from year 0, so the week runs on across the years.
  const total = day + (calendar.weekOffset ?? 0) + daysBefore(calendar, year);
  const length = calendar.week.length;
  return ((total % length) + length) % length;
}

// Moving a date on (or back) by days, keeping it a real day of a real year.
export function addDays(calendar, year, day, by) {
  const MAX_YEAR = 1000000;
  let y = Math.max(-MAX_YEAR, Math.min(MAX_YEAR, Math.trunc(Number(year) || 0)));
  let d = Math.trunc(Number(day) || 0) + Math.trunc(Number(by) || 0);
  // Jump whole 400-year cycles in O(1) so huge deltas never stall the host.
  const per400 = calendar.leap
    ? (() => {
        if (!daysOf400.has(calendar)) {
          let sum = 0;
          for (let i = 0; i < 400; i++) sum += daysIn(calendar, i);
          daysOf400.set(calendar, sum);
        }
        return daysOf400.get(calendar);
      })()
    : daysIn(calendar, 0) * 400;
  if (per400 > 0 && Math.abs(d) >= per400) {
    const chunks = Math.trunc(d / per400);
    y += chunks * 400;
    d -= chunks * per400;
    if (y > MAX_YEAR) return { year: MAX_YEAR, day: daysIn(calendar, MAX_YEAR) - 1 };
    if (y < -MAX_YEAR) return { year: -MAX_YEAR, day: 0 };
  }
  while (d < 0) {
    if (y <= -MAX_YEAR) return { year: -MAX_YEAR, day: 0 };
    y -= 1;
    d += daysIn(calendar, y);
  }
  while (d >= daysIn(calendar, y)) {
    if (y >= MAX_YEAR) return { year: MAX_YEAR, day: daysIn(calendar, MAX_YEAR) - 1 };
    d -= daysIn(calendar, y);
    y += 1;
  }
  return { year: y, day: d };
}

const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
// A date as words: "Waterday, 12th Fireseek, 576 CY"; Traveller's "045-1105".
export function dateWords(calendar, year, day, { weekdayName = true } = {}) {
  if (calendar.imperial) return `${String(day + 1).padStart(3, "0")}-${year}${day === 0 ? " (Holiday)" : ""}`;
  const at = monthDay(calendar, year, day);
  const named = at.festival && monthsOf(calendar, year)[at.month].days === 1 ? at.name : `${ordinal(at.day)} ${at.name}`;
  const week = weekday(calendar, year, day);
  return `${weekdayName && week >= 0 ? `${calendar.week[week]}, ` : ""}${named}, ${year}${calendar.era ? ` ${calendar.era}` : ""}`;
}
export const timeWords = (hour, minute) => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

// FG's holidays (a calendar's period holidays): a name on a day of a month, for one day or more (FG's duration),
// the calendar's own and the GM's (kept with the campaign). The names on a day of the year, in order.
// Whether a holiday covers a day (monthDay's): by its month's name when it has one, so a leap month
// (Harptos's Shieldmeet) coming and going does not move the holidays after it.
/** @param {{ month: number; name: string; day: number }} at @param {{ month: number; monthName?: string; day: number; days?: number }} holiday */
export function holidayCovers(at, holiday) {
  const month = holiday.monthName ? holiday.monthName === at.name : Number(holiday.month) === at.month;
  return month && at.day >= Number(holiday.day) && at.day <= Number(holiday.day) + Math.max(1, Number(holiday.days) || 1) - 1;
}
function holidayStartDay(calendar, year, holiday) {
  const months = monthsOf(calendar, year);
  const monthIndex = holiday.monthName ? months.findIndex((m) => m.name === holiday.monthName) : Number(holiday.month);
  if (monthIndex < 0 || monthIndex >= months.length) return null;
  const startInMonth = Number(holiday.day);
  if (!Number.isFinite(startInMonth) || startInMonth < 1 || startInMonth > months[monthIndex].days) return null;
  return dayNumber(calendar, year, dayOfYear(calendar, year, monthIndex, startInMonth));
}
export function holidayCoversDay(calendar, year, dayOfYearIndex, holiday) {
  const today = dayNumber(calendar, year, dayOfYearIndex);
  const dur = Math.max(1, Number(holiday.days) || 1);
  const startThis = holidayStartDay(calendar, year, holiday);
  if (startThis !== null && today >= startThis && today < startThis + dur) return true;
  if (dur > 1 && dayOfYearIndex < dur) {
    const startPrev = holidayStartDay(calendar, year - 1, holiday);
    if (startPrev !== null && today >= startPrev && today < startPrev + dur) return true;
  }
  return false;
}
/** @param {{ name: string; month: number; monthName?: string; day: number; days?: number }[]} list */
export function holidaysOn(calendar, year, dayOfYearIndex, list = calendar.holidays ?? []) {
  if (!list.length) return [];
  const out = [];
  for (const holiday of list) {
    if (holidayCoversDay(calendar, year, dayOfYearIndex, holiday)) out.push(String(holiday.name));
  }
  return out;
}

// A day counted from the first day of year 0 (less than nothing before it), so
// the days run on across the years.
export const dayNumber = (calendar, year, day) => daysBefore(calendar, year) + day;

// The moons over a day (a calendar's moons: name, cycle in days, and a new or
// full moon on a [year, month 0-based, day 1-based, part of the day] it is
// counted from). Each: its name, phase (one of MOON_PHASES), dayOfCycle (1 the
// new moon), cycle, and fraction (0 new, 0.5 full) for drawing it, at midday.
export const MOON_PHASES = ["new", "waxing crescent", "first quarter", "waxing gibbous", "full", "waning gibbous", "last quarter", "waning crescent"];
const moonEpochs = new WeakMap();
function moonEpoch(calendar, moon) {
  if (!moonEpochs.has(moon)) {
    const [year, monthIndex, day, part = 0.5] = moon.newMoon ?? moon.fullMoon;
    const at = dayNumber(calendar, year, dayOfYear(calendar, year, monthIndex, day)) + part;
    moonEpochs.set(moon, moon.newMoon ? at : at - moon.cycle / 2);
  }
  return moonEpochs.get(moon);
}
export function moonsOn(calendar, year, day) {
  const now = dayNumber(calendar, year, day) + 0.5;
  return (calendar.moons ?? []).map((moon) => {
    const age = (((now - moonEpoch(calendar, moon)) % moon.cycle) + moon.cycle) % moon.cycle;
    const fraction = age / moon.cycle;
    return { name: moon.name, phase: MOON_PHASES[Math.floor(fraction * 8 + 0.5) % 8], dayOfCycle: Math.floor(age + 1e-9) + 1, cycle: moon.cycle, fraction };
  });
}
