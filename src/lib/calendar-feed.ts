import ICAL from "ical.js";
import * as rrulePkg from "rrule";

const RRule = rrulePkg.RRule ?? (rrulePkg as unknown as { default: typeof rrulePkg }).default.RRule;

export type FeedEvent = {
  id: string; start_at: string; end_at: string; rrule: string | null;
};
export type FeedOverride = {
  event_id: string; occurrence_date: string; status: string;
  start_at: string | null; end_at: string | null;
};
export type BusyInterval = { start: Date; end: Date };

export function feedWindow(now: Date) {
  return {
    from: new Date(now.getTime() - 30 * 86400_000),
    to: new Date(now.getTime() + 365 * 86400_000),
  };
}

/** Expand recurring entries and exceptions, then merge busy periods to hide event identities. */
export function busyIntervals(events: FeedEvent[], overrides: FeedOverride[], from: Date, to: Date): BusyInterval[] {
  const edits = new Map(overrides.map((o) => [`${o.event_id}|${o.occurrence_date}`, o]));
  const dateKey = (d: Date) => new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
  const intervals: BusyInterval[] = [];
  for (const event of events) {
    const start = new Date(event.start_at);
    const duration = new Date(event.end_at).getTime() - start.getTime();
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(duration) || duration <= 0) continue;
    let occurrences = [start];
    if (event.rrule) {
      const dtstart = start.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
      const rule = RRule.fromString(event.rrule.startsWith("DTSTART")
        ? event.rrule : `DTSTART:${dtstart}\nRRULE:${event.rrule.replace(/^RRULE:/, "")}`);
      occurrences = rule.between(new Date(from.getTime() - duration), to, true, (_date, index) => {
        if (index >= 10000) throw new Error("Too many recurring occurrences");
        return true;
      });
    }
    const seen = new Set<string>();
    const add = (occurrence: Date, edit?: FeedOverride) => {
      if (edit?.status === "skipped" || edit?.status === "cancelled") return;
      const s = edit?.start_at ? new Date(edit.start_at) : occurrence;
      const e = edit?.end_at ? new Date(edit.end_at) : new Date(s.getTime() + duration);
      if (Number.isFinite(s.getTime()) && Number.isFinite(e.getTime()) && e > s && e > from && s < to) {
        if (intervals.length >= 20000) throw new Error("Too many busy intervals");
        intervals.push({ start: s, end: e });
      }
    };
    for (const occurrence of occurrences) {
      const key = `${event.id}|${dateKey(occurrence)}`;
      seen.add(key);
      add(occurrence, edits.get(key));
    }
    // An occurrence originally outside the window may have been moved inside it.
    for (const edit of overrides) {
      if (edit.event_id === event.id && edit.start_at && !seen.has(`${event.id}|${edit.occurrence_date}`)) {
        add(new Date(edit.start_at), edit);
      }
    }
  }
  intervals.sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: BusyInterval[] = [];
  for (const interval of intervals) {
    const last = merged.at(-1);
    if (last && interval.start <= last.end) {
      if (interval.end > last.end) last.end = interval.end;
    } else merged.push({ ...interval });
  }
  return merged;
}

/** Standard VEVENTs work with subscription clients that do not support VFREEBUSY. */
export function serializeBusyCalendar(intervals: BusyInterval[], now: Date): string {
  const calendar = new ICAL.Component("vcalendar");
  calendar.addPropertyWithValue("version", "2.0");
  calendar.addPropertyWithValue("prodid", "-//One//Private availability//SV");
  calendar.addPropertyWithValue("calscale", "GREGORIAN");
  calendar.addPropertyWithValue("x-wr-calname", "One — upptagen");
  for (const interval of intervals) {
    const component = new ICAL.Component("vevent");
    component.addPropertyWithValue("uid", `${interval.start.getTime()}-${interval.end.getTime()}@one-calendar`);
    component.addPropertyWithValue("dtstamp", ICAL.Time.fromJSDate(now, true));
    component.addPropertyWithValue("dtstart", ICAL.Time.fromJSDate(interval.start, true));
    component.addPropertyWithValue("dtend", ICAL.Time.fromJSDate(interval.end, true));
    component.addPropertyWithValue("summary", "Upptagen");
    component.addPropertyWithValue("class", "PRIVATE");
    component.addPropertyWithValue("transp", "OPAQUE");
    calendar.addSubcomponent(component);
  }
  return calendar.toString() + "\r\n";
}

export async function hashFeedToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}