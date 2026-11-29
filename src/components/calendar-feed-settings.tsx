import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Link, Loader2, RefreshCw, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getCalendarFeedStatus, createCalendarFeed, revokeCalendarFeed } from "@/lib/calendar-feed.functions";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";

export function CalendarFeedSettings() {
  const status = useServerFn(getCalendarFeedStatus);
  const create = useServerFn(createCalendarFeed);
  const revoke = useServerFn(revokeCalendarFeed);
  const [active, setActive] = useState<boolean | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    try { setFailed(false); setActive((await status()).active); }
    catch { setFailed(true); }
  };
  useEffect(() => { void load(); }, []);

  async function generate() {
    setBusy(true);
    try {
      const { token } = await create();
      setUrl(`https://unified-flow-time.lovable.app/api/public/calendar.ics?key=${token}`);
      setActive(true);
      toast.success("Privat kalenderlänk skapad.");
    } catch { toast.error("Kunde inte skapa kalenderlänken."); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); toast.success("Kalenderlänken kopierad."); }
    catch { toast.error("Kopiering misslyckades. Tillåt urklipp i webbläsaren och försök igen."); }
  }
  async function disable() {
    setBusy(true);
    try { await revoke(); setActive(false); setUrl(null); toast.success("Kalenderlänken återkallad."); }
    catch { toast.error("Kunde inte återkalla kalenderlänken."); }
    finally { setBusy(false); }
  }
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Privat kalenderadress (ICS)</h2>
      <p className="text-sm text-muted-foreground">Endast upptagna tider från dina aktiva kalendrar — inga namn, platser eller anteckningar. 30 dagar bakåt och ett år framåt.</p>
      <p className="text-sm text-muted-foreground">Alla med länken kan läsa tiderna, men inte ändra din kalender. Mottagarens kalenderapp bestämmer hur ofta den uppdateras.</p>
      <div className="flex flex-wrap items-center gap-2">
        {failed ? <Button variant="outline" onClick={load}><RefreshCw className="h-4 w-4" />Försök igen</Button>
          : active === null ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Läser kalenderlänk" />
          : <>
            {!active && <Button disabled={busy} onClick={generate}><Link className="h-4 w-4" />Skapa privat länk</Button>}
            {url && <Button disabled={busy} onClick={copy}><Copy className="h-4 w-4" />Kopiera länk</Button>}
            {active && <>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" disabled={busy}><RefreshCw className="h-4 w-4" />Skapa ny länk</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>Ersätt kalenderlänken?</AlertDialogTitle><AlertDialogDescription>Den gamla länken slutar fungera. Kalenderappar som använder den behöver den nya länken.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Avbryt</AlertDialogCancel><AlertDialogAction onClick={generate}>Skapa ny länk</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" disabled={busy}><ShieldOff className="h-4 w-4" />Återkalla länk</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader><AlertDialogTitle>Återkalla kalenderlänken?</AlertDialogTitle><AlertDialogDescription>Inga fler tider kan hämtas med länken. Tider som redan kopierats till en annan app kan finnas kvar där.</AlertDialogDescription></AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Avbryt</AlertDialogCancel><AlertDialogAction onClick={disable}>Återkalla</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>}
          </>}
      </div>
      {active && !url && <p className="text-xs text-muted-foreground">Din länk är aktiv. Av säkerhetsskäl sparas inte originaladressen; skapa en ny om du behöver kopiera den igen.</p>}
    </section>
  );
}