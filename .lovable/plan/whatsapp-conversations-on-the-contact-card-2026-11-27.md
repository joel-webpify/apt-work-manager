# WhatsApp conversations on the contact card

## What you'll see
In the WhatsApp section of a contact card (under the consent dropdown), a list of every WhatsApp conversation with that customer, folded by default.

- Each folded row shows: last message preview, date, number of messages, unread count, and linked job if any.
- Click a row to unfold it and read the full chat: customer messages on the left, yours on the right, templates labelled with the template name, times shown.
- Campaign/automation template sends to this customer are listed as their own folded "Sent messages" group with delivery status (sent, delivered, read, failed, skipped).
- "Open in WhatsApp inbox" link on each conversation.
- If there are none: "No WhatsApp conversations yet."

Read-only on the card; replying stays in the WhatsApp inbox. Demo data only, nothing is sent.

## Technical details
- Update `src/components/contacts/ContactWhatsApp.tsx`: read `conversations` and `messages` from `useWhatsApp()`, filter by `contactId`, render with shadcn `Collapsible` (or Accordion type="multiple"), newest first.
- Link to `/whatsapp?conv=<id>`; have the WhatsApp Inbox select that conversation from the query param if not already supported.
- Small pure helper `conversationsForContact(contactId)` in `whatsappStore.ts` with a test (sorting by latest message, filtering by contact).
