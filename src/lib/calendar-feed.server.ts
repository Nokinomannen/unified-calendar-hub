import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import { busyIntervals, feedWindow, hashFeedToken, serializeBusyCalendar } from "./calendar-feed";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
};

/** Capability authentication precedes every event read; this route never returns event details. */
export async function calendarFeedResponse(request: Request, sb: SupabaseClient<Database>) {
  const url = new URL(request.url);
  const parsed = tokenSchema.safeParse(url.searchParams.get("key"));
  if (!parsed.success || [...url.searchParams.keys()].some((key) => key !== "key")) {
    return new Response("Calendar link unavailable", { status: 404, headers: privateHeaders });
  }
  const { data: feed, error } = await sb.from("calendar_feeds").select("user_id")
    .eq("token_hash", await hashFeedToken(parsed.data)).maybeSingle();
  if (error) return new Response("Calendar temporarily unavailable", { status: 503, headers: privateHeaders });
  if (!feed) return new Response("Calendar link unavailable", { status: 404, headers: privateHeaders });
  const now = new Date();
  const { from, to } = feedWindow(now);
  try {
    // Paginate rather than silently omitting entries at the Data API row limit.
    const events = [];
    const overrides = [];
    for (let offset = 0; ; offset += 500) {
      if (offset >= 20000) throw new Error("Feed too large");
      const result = await sb.from("events")
        .select("id,start_at,end_at,rrule,calendars!inner(archived)")
        .eq("user_id", feed.user_id).is("deleted_at", null).eq("calendars.archived", false)
        .order("id").range(offset, offset + 499);
      if (result.error) throw new Error("Feed read failed");
      events.push(...(result.data ?? []));
      if ((result.data?.length ?? 0) < 500) break;
    }
    for (let offset = 0; ; offset += 500) {
      if (offset >= 20000) throw new Error("Feed too large");
      const result = await sb.from("event_overrides")
        .select("event_id,occurrence_date,status,start_at,end_at")
        .eq("user_id", feed.user_id).order("id").range(offset, offset + 499);
      if (result.error) throw new Error("Feed exceptions read failed");
      overrides.push(...(result.data ?? []));
      if ((result.data?.length ?? 0) < 500) break;
    }
    const body = serializeBusyCalendar(busyIntervals(events, overrides, from, to), now);
    return new Response(request.method === "HEAD" ? null : body, {
      headers: { ...privateHeaders, "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="one-availability.ics"' },
    });
  } catch {
    // Never log the capability URL, event data, or token-derived values.
    return new Response("Calendar temporarily unavailable", { status: 503, headers: privateHeaders });
  }
}