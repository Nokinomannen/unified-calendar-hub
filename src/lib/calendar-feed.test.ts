import { describe, expect, it } from "vitest";
import ICAL from "ical.js";
import { busyIntervals, feedWindow, serializeBusyCalendar, type FeedEvent } from "./calendar-feed";

const from = new Date("2026-11-29T00:00:00Z");
const to = new Date("2026-12-06T00:00:00Z");
const event: FeedEvent = { id: "fixture", start_at: "2026-11-30T09:00:00Z", end_at: "2026-11-30T10:00:00Z", rrule: null };

describe("private calendar availability", () => {
  it("exports only busy intervals, not event identities or private details", () => {
    const privateEvent = { ...event, title: "Private appointment", location: "Home", description: "Confidential", user_id: "owner" };
    const text = serializeBusyCalendar(busyIntervals([privateEvent], [], from, to), from);
    const calendar = new ICAL.Component(ICAL.parse(text));
    const components = calendar.getAllSubcomponents("vevent");
    expect(components).toHaveLength(1);
    const item = components[0];
    if (!item) throw new Error("Missing event");
    expect(item.getFirstPropertyValue("summary")).toBe("Upptagen");
    expect(item.getFirstPropertyValue("transp")).toBe("OPAQUE");
    expect(String(item.getFirstPropertyValue("dtstart"))).toBe("2026-11-30T09:00:00Z");
    for (const secretDetail of ["Private appointment", "Home", "Confidential", "owner", "fixture"]) {
      expect(text).not.toContain(secretDetail);
    }
  });
  it("expands recurring events and excludes a cancelled instance", () => {
    const intervals = busyIntervals([{ ...event, rrule: "FREQ=DAILY;COUNT=3" }], [{
      event_id: "fixture", occurrence_date: "2026-12-01", status: "skipped", start_at: null, end_at: null,
    }], from, to);
    expect(intervals.map((v) => v.start.toISOString())).toEqual(["2026-11-30T09:00:00.000Z", "2026-12-02T09:00:00.000Z"]);
  });
  it("uses the modified times for a single recurring instance", () => {
    const intervals = busyIntervals([{ ...event, rrule: "FREQ=DAILY;COUNT=2" }], [{
      event_id: "fixture", occurrence_date: "2026-12-01", status: "modified",
      start_at: "2026-12-01T13:00:00Z", end_at: "2026-12-01T14:30:00Z",
    }], from, to);
    expect(intervals.map((v) => [v.start.toISOString(), v.end.toISOString()])).toEqual([
      ["2026-11-30T09:00:00.000Z", "2026-11-30T10:00:00.000Z"],
      ["2026-12-01T13:00:00.000Z", "2026-12-01T14:30:00.000Z"],
    ]);
  });
  it("merges overlapping entries so duplicated sources do not expose extra events", () => {
    const intervals = busyIntervals([event, { ...event, id: "other", start_at: "2026-11-30T09:30:00Z", end_at: "2026-11-30T11:00:00Z" }], [], from, to);
    expect(intervals).toEqual([{ start: new Date(event.start_at), end: new Date("2026-11-30T11:00:00Z") }]);
  });
  it("preserves UTC midnight spans for all-day availability", () => {
    const intervals = busyIntervals([{ ...event, start_at: "2026-11-29T23:00:00Z", end_at: "2026-11-30T23:00:00Z" }], [], from, to);
    expect(intervals[0]?.end.getTime() - (intervals[0]?.start.getTime() ?? 0)).toBe(86400_000);
  });
  it("includes an ongoing event whose recurring start was before the window", () => {
    const intervals = busyIntervals([{ ...event, start_at: "2026-11-28T23:00:00Z", end_at: "2026-11-29T02:00:00Z", rrule: "FREQ=DAILY;COUNT=1" }], [], from, to);
    expect(intervals).toHaveLength(1);
  });
  it("uses a bounded 30-day past and 365-day future window", () => {
    const window = feedWindow(from);
    expect(from.getTime() - window.from.getTime()).toBe(30 * 86400_000);
    expect(window.to.getTime() - from.getTime()).toBe(365 * 86400_000);
  });
  it("rejects pathological recurrence rather than silently exporting partial availability", () => {
    expect(() => busyIntervals([{ ...event, rrule: "FREQ=SECONDLY" }], [], from, to)).toThrow("Too many recurring occurrences");
  });
});