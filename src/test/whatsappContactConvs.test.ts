import { describe, it, expect } from "vitest";
import { conversationsForContact } from "@/lib/whatsappStore";
const c = (id: string, contactId: string, at: string) => ({ id, contactId, name: "", phone: "", unread: 0, messages: [{ id: "m", dir: "in" as const, text: "", at }] });
describe("conversationsForContact", () => {
  it("filters by contact and sorts newest first", () => {
    const r = conversationsForContact([c("a", "c1", "2026-01-01"), c("b", "c2", "2026-03-01"), c("d", "c1", "2026-02-01")], "c1");
    expect(r.map((x) => x.id)).toEqual(["d", "a"]);
  });
});
