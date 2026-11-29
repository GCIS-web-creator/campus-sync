# CampusSync Okinawa ST Mode implementation plan

- Target cohort: 2年7組・8組 only, which share the same LINE group.
- No individual itinerary records, taxi-group route records, Kokusai-dori group route records, LIFF identity verification, or CSAI changes.
- Common group-access LIFF route: `/liff/st-mode`.
- Active dates: JST 2026-12-04 through 2026-12-07. Normal LIFF mode resumes after the end date.
- Bot slots: 6 and 7. Do not change BOT1-5 rotation or normal digest behavior.
- Main scheduled digest: 06:15 JST once/day, one Flex payload containing both class 7 and 8 class-specific sections together where relevant, and the common travel details.
- All outbound ST-mode LINE notifications must use Flex messages.
- Reminder limit: max two additional reminder sends per day. Budget reserve: 240 messaging units for reminder sends and digest overflow. A reminder-budget unit may be allocated to overflow when the 06:15 Flex is too large. Record the split/overflow decision in delivery audit.
- CSAI is explicitly out of scope for this trip-mode build.
- Offline-ready LIFF should cache common schedule and safety checklist, but not use GPS tracking.
- Safety/aviation details must be checked against the airline's current policy and the official trip booklet before broadcast.

## Implemented initial UI
- Static route `app/liff/st-mode/page.tsx`.
- Common itinerary overview, JAL909/JAL914 overview, airline safety checklist, checklist UI.
- Dates and common itinerary summary are sourced from `lib/st-mode/okinawa-st.ts`; timetable details marked as provisional and defer to the trip booklet.

## Remaining implementation
1. Add ST-mode date routing to the existing LIFF top-level client without disturbing normal panels.
2. Integrate live weather source with caching.
3. Add authenticated/admin-configured ST-mode schedule payload and final booklet data once ST links are populated.
4. Build Flex-only 06:15 scheduled sender and overflow split handling, BOT6/BOT7 token configuration, idempotency, delivery audit, and retry behavior.
5. Add max-two daily reminders, budget accounting (400 total; 120 digest base, 240 reminder/overflow, 40 reserve) with confirmed LINE quota semantics.
6. Verify LINE group membership for BOT6/BOT7 and webhook registration.
7. Build test/preview, run CI, and only then merge/deploy. No production deployment in this feature branch.

## Release history
- 2026-11-29: ST Mode LIFF date switch and official-account-only DAY 1 test sender merged after successful GitHub CI. Production Worker deployment triggered from the Cloudflare migration branch.
