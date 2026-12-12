const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_calendar",
    description:
      "The campaign's calendar (FG's Calendar, with Kraken Calendar Notes): which calendar (each game's own by default: gregorian, greyhawk (2E, 3.5E, C&C), harptos (5E), golarion (Pathfinder), imperial (Traveller: 045-1105), waning (Descending Darkness), astra (Apeira Astra)), today's date and the time, and notes on days. action view (default): the date (year; day: the day of the year, 0 the first), the time, today in words, the notes (each: year, day, by: \"\" the GM's or a player's name, colour, text, shown: a GM note the players see / a player's note the whole table sees); set (calendar, year, month (1-based, a festival counts as a month as FG lists it), day (1-based in the month), hour, minute); advance (days, hours, minutes; negative goes back; midnight turns the day); note-add (text, and year, month, day: today if left out; shown false: the GM's alone); note-update (id, text, shown); note-remove (id); holiday-add (FG's holidays: name, month (1-based, as set counts them), day (1-based), days (how long; 1 default): the GM's own, shown on its days, in today's words and said with the date; the calendar's own holidays come with it); holiday-remove (id); say (today's date and time in chat, with today's holidays). view gives holidays (each: name, month 0-based, day, days, builtin: the calendar's own); and moons (today's, the calendar's own: name, phase: new, waxing crescent, first quarter, waxing gibbous, full, waning gibbous, last quarter or waning crescent, dayOfCycle: 1 the new moon, cycle in days; the Moon 29.53 (gregorian), Luna 28 and Celene 91 (greyhawk), Selûne 30.4375 (harptos), Matera 28 (mystara), Somal 29.5 (golarion); none on the others).",
    inputSchema: object({
      action: { type: "string", enum: ["view", "set", "advance", "note-add", "note-update", "note-remove", "holiday-add", "holiday-remove", "say"] },
      name: string("holiday-add: its name"),
      calendar: string("A calendar id"),
      year: number("Year"),
      month: number("Month, 1-based"),
      day: number("Day of the month, 1-based"),
      hour: number("0-23"),
      minute: number("0-59"),
      days: number("advance: days; holiday-add: how many days it lasts"),
      hours: number("advance: hours"),
      minutes: number("advance: minutes"),
      text: string("A note's words"),
      shown: { type: "boolean", description: "A GM note: the players see it (default true)" },
      id: string("A note's id"),
    }),
    run(args, ctx) {
      const table = needTable(ctx);
      const cal = table.calendar();
      const seat = table.seat;
      const lib = require("../../shared/calendars.mjs");
      const now = cal.view(seat);
      // A month and day (1-based) as the day of the year, in the calendar named or the one in use.
      // A day of the year from a month and day; the half not given is today's (a day alone is in this month).
      const dayOf = (calendarId, year) => {
        if (args.month === undefined && args.day === undefined) return undefined;
        const cal = lib.calendarOf(calendarId);
        const today = calendarId === now.id && year === now.year ? lib.monthDay(cal, year, now.day) : { month: 0, day: 1 };
        return lib.dayOfYear(cal, year, args.month !== undefined ? args.month - 1 : today.month, args.day ?? (args.month !== undefined ? 1 : today.day));
      };
      const action = args.action ?? "view";
      if (action === "set") {
        const id = args.calendar ?? now.id;
        const year = args.year ?? (args.calendar ? lib.calendarOf(id).year : now.year);
        return out(cal.set({ ...(args.calendar ? { id } : {}), ...(args.year !== undefined ? { year } : {}), ...(dayOf(id, year) !== undefined ? { day: dayOf(id, year) } : {}), hour: args.hour, minute: args.minute }, seat));
      }
      if (action === "advance") return out(cal.advance({ days: args.days, hours: args.hours, minutes: args.minutes }, seat));
      if (action === "note-add") {
        const year = args.year ?? now.year;
        return out(cal.addNote({ year, day: dayOf(now.id, year) ?? now.day, text: args.text, shown: args.shown }, seat));
      }
      if (action === "holiday-add") return out(cal.addHoliday({ name: args.name, month: (Number(args.month) || 1) - 1, day: args.day, days: args.days }, seat));
      if (action === "holiday-remove") {
        cal.removeHoliday(String(args.id ?? ""), seat);
        return out({ removed: args.id });
      }
      if (action === "note-update") return out(cal.updateNote(String(args.id ?? ""), { ...(args.text !== undefined ? { text: args.text } : {}), ...(args.shown !== undefined ? { shown: args.shown } : {}) }, seat));
      if (action === "note-remove") {
        cal.removeNote(String(args.id ?? ""), seat);
        return out({ removed: args.id });
      }
      if (action === "say") {
        table.say(`[DATE] ${now.today}`, "Calendar");
        return out({ said: now.today });
      }
      return out(now);
    },
  },
  {
    name: "kraken_read_aloud",
    description: "FG's read-aloud: read boxed text to the table (an adventure's <frame> text, or any words): it goes to chat as read-aloud and shows over the map for everyone as a speech bubble. text; title (the page or story it is from, optional).",
    inputSchema: object({ text: string("The words to read"), title: string("Where they are from") }, ["text"]),
    run(args, ctx) {
      return out(needTable(ctx).readAloud(args.text, args.title));
    },
  },
];

module.exports = { TOOLS };
