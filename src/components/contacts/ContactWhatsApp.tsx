import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useWhatsApp, setConsent, conversationsForContact, lastAt, type WaConsent, type WaConversation, type WaMessage } from "@/lib/whatsappStore";

const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Fold({ title, meta, children }: { title: React.ReactNode; meta: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border-hairline bg-background">
    <CollapsibleTrigger className="flex w-full items-start gap-2 px-2.5 py-2 text-left">
      <ChevronRight className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      <div className="min-w-0 flex-1"><div className="truncate text-sm">{title}</div><div className="text-xs text-muted-foreground">{meta}</div></div>
    </CollapsibleTrigger>
    <CollapsibleContent className="border-t border-hairline px-2.5 py-2">{children}</CollapsibleContent>
  </Collapsible>;
}

function Conv({ c }: { c: WaConversation }) {
  const last = c.messages[c.messages.length - 1];
  const at = lastAt(c);
  return <Fold title={last?.text ?? "No messages"} meta={<>{at && when(at)} · {c.messages.length} messages{c.unread > 0 && <span className="ml-1 font-medium text-primary">· {c.unread} unread</span>}{c.jobId && <> · Job {c.jobId}</>}</>}>
    <div className="space-y-1.5">
      {c.messages.map((m) => <div key={m.id} className={`flex ${m.dir === "out" ? "justify-end" : "justify-start"}`}>
        <div className={`max-w-[85%] rounded-lg px-2.5 py-1.5 text-xs ${m.dir === "out" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
          {m.template && <div className="mb-0.5 text-[10px] opacity-70">Template: {m.template}</div>}
          <div className="whitespace-pre-wrap">{m.text}</div>
          <div className="mt-0.5 text-[10px] opacity-70">{when(m.at)}</div>
        </div>
      </div>)}
    </div>
    <Link to={`/whatsapp?tab=inbox&conv=${c.id}`} className="mt-2 inline-block text-xs text-primary hover:underline">Open in WhatsApp inbox</Link>
  </Fold>;
}

function Sent({ list }: { list: WaMessage[] }) {
  return <Fold title="Sent messages" meta={`${list.length} from campaigns and automations`}>
    <ul className="space-y-1">{list.map((m) => <li key={m.id} className="flex justify-between gap-2 text-xs"><span className="truncate">{m.template}</span><span className="shrink-0 text-muted-foreground">{m.status} · {when(m.at)}</span></li>)}</ul>
  </Fold>;
}

export function ContactWhatsApp({ contactId }: { contactId: string }) {
  const { consents, messages, conversations } = useWhatsApp();
  const convs = conversationsForContact(conversations, contactId);
  const sent = messages.filter((m) => m.contactId === contactId);
  return <section>
    <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">WhatsApp</div>
    <select aria-label="WhatsApp consent" value={consents[contactId] ?? "not_set"} onChange={(e) => setConsent(contactId, e.target.value as WaConsent)} className="h-9 w-full rounded-md border-hairline bg-background px-2.5 text-sm focus:outline-none focus:border-primary/40">
      <option value="not_set">Not set</option>
      <option value="utility">Booking updates only</option>
      <option value="all">Booking updates + marketing</option>
      <option value="opted_out">Opted out</option>
    </select>
    <div className="mt-2 space-y-1.5">
      {convs.map((c) => <Conv key={c.id} c={c} />)}
      {sent.length > 0 && <Sent list={sent} />}
      {convs.length === 0 && sent.length === 0 && <p className="text-xs text-muted-foreground">No WhatsApp conversations yet.</p>}
    </div>
  </section>;
}
