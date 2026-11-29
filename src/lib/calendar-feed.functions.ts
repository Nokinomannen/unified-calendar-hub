import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashFeedToken } from "./calendar-feed";

export const getCalendarFeedStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("calendar_feeds")
      .select("created_at").eq("user_id", context.userId).maybeSingle();
    if (error) throw new Error("Kunde inte läsa kalenderlänkens status.");
    return { active: !!data };
  });

export const createCalendarFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Application-issued capability, returned once to its owner; only its hash is persisted.
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),
      (b) => b.toString(16).padStart(2, "0")).join("");
    const { error } = await context.supabase.from("calendar_feeds").upsert({
      user_id: context.userId, token_hash: await hashFeedToken(token), created_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) throw new Error("Kunde inte skapa kalenderlänken.");
    return { token };
  });

export const revokeCalendarFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { error } = await context.supabase.from("calendar_feeds").delete().eq("user_id", context.userId);
    if (error) throw new Error("Kunde inte återkalla kalenderlänken.");
    return { active: false };
  });