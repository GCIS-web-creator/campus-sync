# 2026-12-02 — Okinawa CSAI intent routing and Flex replies

## Changes
- Move schedule, date, time, and class-specific itinerary intent matching ahead of generic hotel, meal, and etiquette categories.
- Add a four-day itinerary overview for the 2026-12-04 through 2026-12-07 school trip.
- Return the exact 7組 / 8組 Day 1 peace-learning order, hotel arrival times, dinner slots, and room-meeting / roll-call / lights-out times from the shared itinerary.
- Limit Day 2 vehicle-course answers to the requested vehicle number.
- Return only the outbound flight segment for 2026-12-04 and the return segment for 2026-12-07 when a date is specified.
- Send Okinawa CSAI replies as a branded LINE Flex Message, with the user's question, readable answer blocks, Quick Reply actions, and the standard CampusSync footer.
- Let explicit CSAI feature commands pass through the assignment contribution handler instead of being intercepted by an old assignment input session.

## Verification
- Okinawa CSAI regression suite: passed.
- Existing repository test suites: passed.
- Next.js production build: passed.
- Cloudflare Worker build: passed.
- Wrangler deploy dry-run: passed.
- Okinawa ST LIFF local Worker smoke test: passed.
- Planet Civilization local Worker browser E2E: passed.

## Messaging
- This release does not trigger the one-time Okinawa sample broadcast.
- No scheduled LINE messages or group broadcasts are initiated by this release.
- Replies continue to use the incoming LINE reply token and the active BOT credential selected by the existing webhook configuration.
