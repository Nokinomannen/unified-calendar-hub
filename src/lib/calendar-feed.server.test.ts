import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { calendarFeedResponse } from "./calendar-feed.server";

// Fixed test input, never a real feed credential.
const fixture = "a".repeat(64);
function client(owner: string | null, failure = false) {
  const calls: { table: string; column: string; value: unknown }[] = [];
  const from = vi.fn((table: string) => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn((column: string, value: unknown) => { calls.push({ table, column, value }); return chain; }),
      is: vi.fn(() => chain), order: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => ({ data: owner ? { user_id: owner } : null, error: null })),
      range: vi.fn(async () => ({ data: [], error: failure ? { message: "failed" } : null })),
    };
    return chain;
  });
  return { sb: { from } as unknown as SupabaseClient<Database>, from, calls };
}
describe("calendar feed capability access", () => {
  it("rejects a missing or malformed capability before database access", async () => {
    const mock = client("owner");
    for (const query of ["", "?key=invalid"]) {
      expect((await calendarFeedResponse(new Request(`https://example.test/calendar.ics${query}`), mock.sb)).status).toBe(404);
    }
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("revoked or unknown links cannot read events", async () => {
    const mock = client(null);
    const res = await calendarFeedResponse(new Request(`https://example.test/calendar.ics?key=${fixture}`), mock.sb);
    expect(res.status).toBe(404);
    expect(mock.from.mock.calls.map((args) => args[0])).toEqual(["calendar_feeds"]);
  });
  it("scopes every event and exception read to the verified link owner", async () => {
    const mock = client("owner");
    const res = await calendarFeedResponse(new Request(`https://example.test/calendar.ics?key=${fixture}`), mock.sb);
    expect(res.status).toBe(200);
    expect(mock.calls).toContainEqual({ table: "events", column: "user_id", value: "owner" });
    expect(mock.calls).toContainEqual({ table: "event_overrides", column: "user_id", value: "owner" });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(await res.text()).toContain("BEGIN:VCALENDAR");
  });
  it("returns an error rather than presenting a failed read as free time", async () => {
    const mock = client("owner", true);
    const res = await calendarFeedResponse(new Request(`https://example.test/calendar.ics?key=${fixture}`), mock.sb);
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("BEGIN:VCALENDAR");
  });
});