# CampusSync Okinawa ST Mode implementation

- Target cohort: 2年7組・8組 only.
- Shared information only: no individual itineraries, taxi-group paths, Kokusai-dori group paths, profile lookup, GPS, or student-identifying data. CSAI Okinawa Mode answers using shared schedules, school guidance, and public official information only.
- LIFF route: `/liff/st-mode`.
- ST preview starts on JST 2026-11-29 and is available before the trip.
- The normal `/liff` entry remains unchanged until 2026-12-03. The separate LIFF deep link `/liff/st-mode` is available as a preparation preview from 2026-11-29. During 2026-12-04–12-07, `/liff` automatically redirects to the ST portal; after 12/7 the normal LIFF portal remains the entry page.
- The one-time test resolves whichever official-account BOT is currently active through the existing server-side `getActiveLineBot()` setting; it does not hard-code BOT1/BOT2 or use the future travel BOT6/BOT7.
- Daily 06:15 JST digest and no more than two additional reminders/day remain future work. This release does not turn on recurring ST messages.
- Every ST outbound notification must be Flex. CSAI Okinawa Mode is available only after an explicit `CSAI` prefix; ordinary unprefixed messages do not receive AI replies.
- Do not store or publish individual class bus-seat mappings, taxi itineraries, Kokusai-dori routes, student-specific emergency contacts, or student identity data. Public national emergency numbers may be shown as generic safety guidance.

## Implemented UI and source data
- `lib/st-mode/okinawa-st.ts` now contains the detailed four-day schedule, 7組 A班 / 8組 B班 DAY 1 split, three DAY 2 bus-course plans, DAY 3 and DAY 4 timelines, packing rules, hotel rules, and ST link-collection reference.
- Timetable content is grounded in the 2026-11-29 student booklet: DAY 1 p.13–17, DAY 2 p.18–23, DAY 3 p.24–27, DAY 4 p.28–31; pre-departure rules p.6–10; ST link collection p.2.
- LIFF displays all four days before departure, allows day selection, and includes preparation checklist, airport and baggage rules, hotel conduct notes, and the shared Drive link collection.
- The dedicated `/liff/st-mode` preview is available before 12/4 while the existing `/liff` homepage remains unchanged until the trip begins.
- Individual taxi group paths and Kokusai-dori routes remain intentionally excluded.

## DAY 1 test broadcast
- Admin endpoint: `POST /api/admin/st-mode-test-send`.
- Sends one FlexMessage carousel containing five separately swipeable bubble cards in a single LINE broadcast request:
  1. Haneda Airport, JAL909, Naha arrival and charter bus.
  2. 7組 A班 detailed sequence and dinner slot.
  3. 8組 B班 detailed sequence and dinner slot.
  4. South-west Hotel arrival, dinner, room meeting and lights-out.
  5. Pre-departure checklist, baggage and school booklet reminders, with a button to open the dedicated Okinawa ST LIFF deep link.
- Uses only LINE `message/broadcast` for the current official account's friends. Does not call any group/room push helper or group/room API.
- Normally requires a valid CampusSync Admin session. For the explicitly marked one-time deployment sample only, `proxy.ts` bypasses only its generic Admin gate for this exact POST route; the route itself requires either a valid Admin session or a random bearer key that expires within 10 minutes. CI deletes the temporary Worker secret immediately after the call. No other Admin API accepts this key. A versioned deterministic LINE retry key prevents duplicate acceptance.
- The one-time carousel sample is triggered only by a commit containing both `[deploy-worker]` and `[send-st-mode-sample]`; recurring messages are not enabled.

## Still to complete
1. Run the Admin-authenticated five-Flex test and verify the official-account delivery (never group).
2. Confirm and populate any later-added ST link collection items.
3. Build the 06:15 JST scheduled sender for all four trip dates, with one digest per day, idempotency, delivery audit, and error recovery.
4. Handle Flex payload overflow by splitting within the agreed daily message allowance, and log every split.
5. Implement up to two additional daily collection/meeting reminders and reconcile the 400-unit budget against actual LINE billing/quota semantics.
6. Add offline cache for the common schedule and safety pages, and live weather caching if still needed.
7. Confirm BOT6/BOT7 credentials and webhook setup only when those BOTs are actually provisioned.

## Release 2 — 2026-11-29
- PR #75 merged (`d6c93d279133f42112c19bc7e90340338da48bbd`).
- Dedicated ST LIFF deep link available before departure: `/liff/st-mode`.
- Regular `/liff` remains the normal school portal until 2026-12-03; it redirects to ST Mode only on 2026-12-04 through 2026-12-07.
- Expanded four-day schedule and 7組 A班 / 8組 B班 split; expanded DAY 1 one-time LINE preview to five separate Flex bubbles.
- The revised LINE endpoint is Admin-session protected and uses only LINE official-account broadcast; no group or room send helper is called.
- Recurring 06:15 digest and reminders are still not activated. The five-Flex one-time test is not yet sent.

## 2026-11-30: Okinawa ST weather and first-day briefing

- Added `GET /api/st-mode/weather`, a dedicated Okinawa forecast endpoint using Open-Meteo at Naha coordinates. It returns daily conditions, highs/lows, precipitation probability/total, maximum wind, and selected hourly temperature/precipitation values for 2026-12-04 through 2026-12-07. Existing school weather remains at its Kodaira coordinates and is not changed.
- Added an Okinawa four-day forecast panel to the public ST LIFF page, with hourly readings and a visible update timestamp.
- Expanded the Day 1 section with one consolidated baggage restriction card. It preserves the handbook's carry-on / separately shipped table and the detailed prohibited-item notes, including the mobile-battery rule.
- Added a Day 1 Haneda / boarding information card based on handbook pages 8 and 12–13.
- Simplified the Day 2 title to `体験学習`; the Churaumi Aquarium remains in the individual vehicle-course schedules.
- The new weather forecast is an informational forecast only; school and activity staff instructions remain authoritative.


## Release 3 — CSAI Okinawa Mode

- `CSAI 沖縄` opens an overview with quick replies. `CSAI沖縄` without a space is also accepted.
- Answers cover the four-day shared itinerary, day-by-day meeting and return times, flight and baggage guidance, the three bus-course summaries, class-level DAY 1 split for 7組 and 8組, hotels and meals, weather and clothing, health and emergencies, lost property, money preparation, transport confusion, local food/culture, and peace-learning etiquette.
- The trip guide uses the published shared school schedule and the existing cached Naha-area weather API; it does not make its own Open-Meteo requests. Weather is an estimate only; JMA warnings, airline/airport operational information, teachers, guides and venue staff take precedence.
- CSAI does not infer or reveal individual taxi itineraries, Kokusai-dori routes, bus-seat/individual assignments, student location or student identity. When an answer depends on a private assignment, it points the student to their teacher-confirmed booklet.
- Emergency answers advise contacting a teacher/adult first and provide official emergency numbers (119 ambulance/fire, 110 police, 118 maritime emergencies). It does not replace on-site staff or official instructions.
- Quick replies retain the `CSAI` prefix so users can continue even though the webhook does not keep per-student travel state.
