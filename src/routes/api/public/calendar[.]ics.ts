import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/calendar.ics")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { calendarFeedResponse } = await import("@/lib/calendar-feed.server");
        // Privileged client is used solely to authenticate a hashed capability and read
        // its owner's time-only projection, never for anonymous calendar browsing.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        return calendarFeedResponse(request, supabaseAdmin);
      },
      HEAD: async ({ request }) => {
        const { calendarFeedResponse } = await import("@/lib/calendar-feed.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        return calendarFeedResponse(request, supabaseAdmin);
      },
    },
  },
});