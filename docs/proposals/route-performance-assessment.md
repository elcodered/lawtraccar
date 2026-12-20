# Public Transport Route Performance and Compliance Monitoring

Status: proposal assessed; implementation and deployment have not started.
Date: December 16, 2026.
Original proposal: [route-performance-original.txt](route-performance-original.txt).

## Feasibility and current foundations

Feasible as a separate analytics module consuming the current tracking system's recorded data. The current system is customized Traccar 6.18.1: Java backend, React frontend, and PostgreSQL. The proposal's Laravel reference does not describe this repository. A Laravel rewrite is unnecessary.

Existing assets include `tc_positions` (GPS fix, device and server receipt timestamps, coordinates, validity, motion/speed attributes), device/group records, route geofences including branched multiline geometry, assignments, route authorization records and deviation events, plus trip reports and rankings. Existing trips measure movement/stops and cannot establish a completed public transport route journey on their own.

A bounded read-only sample of the newest 10,000 stored position records covered 144 devices. All records had their validity flag set; among positive consecutive fix-time intervals within each sampled device, the median was 2 seconds and the 95th percentile was 53 seconds. This is preliminary evidence for a pilot, not proof of GPS accuracy, full-day completeness, or fleet-wide historical reporting frequency. Duplicate timestamps, delayed uploads, missing periods and terminal coverage require a fuller per-device audit.

The source position table already has a `(deviceid, fixtime)` index. PostGIS did not appear in the current database's available extension inventory. PostGIS is an optional later dependency; the first pilot can use tested Java geometry processing. Any spatial extension installation must be assessed separately.

## Recommended separation

- Add a distinct Route Performance entry and scoped analytics APIs, preserving the current map, tracker ingestion, trips/rankings, route approvals and alerts.
- Use an independently scheduled Java worker for historical/incremental analysis; avoid adding spatial analysis to the live position-processing handler. Worker can run as a separate process to limit its CPU and memory independently.
- Give the analytics worker read-only access to tracking source tables and write access only to its new analytics schema. Use bounded reads and worker concurrency limits on the current server. Expand to a replica/separate analytics host if measured load requires it.
- Store route definitions, effective assignments, plans, detected journeys, evidence, review actions and daily aggregates separately. Reference source position IDs; do not duplicate the entire historical GPS table.
- Begin behind a feature flag with one route. Disabling the module must not affect tracker ingestion or existing screens.

Suggested analytics entities: route, route_version, route_pattern (direction/branch), terminal, checkpoint, service_plan_version, vehicle_assignment_period, detected_journey, journey_evidence, review_action, daily_route_summary, processing_checkpoint and analysis_run. Reuse existing device identities and approved off-route authorizations; do not create an unrelated duplicate approval system.

Existing Traccar geofence WKT uses internal latitude/longitude ordering in its geometry classes. Explicitly convert to standard longitude/latitude at a PostGIS/GeoJSON boundary, with known-coordinate tests. Route geofences can be branched/disconnected and must not be assumed to describe one ordered direction of travel.

## Counting and evidence policy

Count one completed origin-to-destination journey as one one-way service trip. A-to-B and B-to-A are separate directions. Loop routes and approved short turns need explicit route patterns and completion rules rather than an assumed pair of opposite endpoints.

Use origin presence and departure, directional progress, ordered checkpoint evidence and destination arrival to validate a journey. Require meaningful travel before another completion can be counted, so terminal jitter, parking, depot movement and repeated terminal entry cannot generate extra trips. Use configurable dwell/entry/exit hysteresis and route-specific distance/duration checks.

Keep lifecycle separate from verification: a journey can be in progress or closed, while its verification is verified complete, confirmed incomplete, uncertain/awaiting evidence, or rejected/non-service movement. Store explanations for each decision and supporting source timestamps/position references. Never claim GPS proves that passengers were carried.

Analyze GPS fix time in chronological order; use receipt time and position ID to discover newly received data. Delayed valid GPS uploads may complete or revise an earlier journey. Persist checkpoints and use bounded lookback plus targeted reprocessing of affected device/service-day windows. Ensure idempotent results, deterministic duplicate handling, crash recovery, and recorded rule versions.

The current live deviation handler excludes old/outdated fixes and is designed for immediate alerts. Historical analytics must evaluate the raw usable history; existing alerts are supporting evidence, not a complete historical adherence ledger.

Do not use Online, Running, Parked, battery icons, or the two-minute display grace period as trip evidence. The grace period is only a screen behavior and cannot extend a trip, establish service, or hide a data gap in analytics.

Sparse observations may miss a terminal/checkpoint. Infer crossing only with plausible timing, directional progression and an unambiguous route path, and label the inference. A straight segment between GPS points cannot prove which road was taken. Long gaps and competing branches should produce uncertainty rather than invented compliant distance. Do not force all points onto the authorized alignment, which would hide genuine deviations.

Thresholds such as terminal radius, corridor width, maximum gap and 90% coverage are initial configurable hypotheses. Tune them against terminal layouts, adjacent roads and manually reviewed trips. A universal 90% threshold is insufficient for all routes.

## KPI definitions requiring agreement

| Indicator | Proposed calculation and interpretation |
| --- | --- |
| Trip fulfillment | Verified completed service trips / required service trips × 100. During the day label as progress, with targets due so far if a dispatch schedule exists. At finalization show unresolved journeys beside the result. |
| Fleet deployment | Distinct vehicles with qualifying route-service evidence / required units × 100. Agree a minimum evidence threshold; online or stationary at the terminal is insufficient. |
| Route adherence | Supported on-route travel distance / total supported assessed travel distance × 100. Report unknown time/distance and data sufficiency separately so missing data cannot produce a misleading high score. Keep authorized deviations separately identified. |
| Trip completion | Verified completed / (verified completed + confirmed incomplete) × 100 for journeys assigned a finalized outcome. Show in-progress and unresolved counts separately and explain their exclusion. |
| Unit compliance | Required vehicles meeting their individual service-day target / required vehicles × 100. Use the effective required roster, including missing units; do not silently exclude units with no GPS. |

Use N/A for a zero or missing denominator. Do not calculate targets from the currently connected fleet. Plans must record required units, per-unit or route-wide targets, operating calendar, direction, shift and exceptions, including effective dates. Units with different shifts may have different targets; 20 × 8 is valid only when all 20 have the same requirement.

Keep raw delivery ratios above 100% visible as overdelivery. If a weighted 0–100 index is later introduced, cap individual delivery components at 100 for that index, keep all component KPIs visible, and do not publish a composite when essential inputs lack sufficient evidence. Never treat an unavailable component as zero or silently redistribute its weight.

The proposed ratings and 40/25/25/10 weights are configurable policy choices requiring approval, not asserted legal or international standards. Approved off-route travel is not automatically an exemption from required service trips. Retain gross performance and any approved adjusted target as separate values, with reason, approver and effective period.

Use an explicit route operating timezone and service-day boundary, including overnight service and trips crossing midnight. The pilot should confirm Asia/Manila and its actual operating-day cutoff rather than infer it from the server's UTC timezone.

Version route geometry, service plans, vehicle assignments and detection policies. A later edit must not silently change an already-issued report. Old records without reliable historical definitions must be labeled as calculated using assumed/current configuration, not certified historical compliance.

## Phased delivery and acceptance gates

1. Data audit and Y12 pilot definition. Inspect representative full service days for a small vehicle sample, including delays/gaps. Confirm terminals, directions/branches, operator mapping, timezone/day cutoff, targets and exemptions. Deliver a data-quality report and approved counting rules. Gate: sufficient terminal/progression evidence exists or uncertainty is explicitly accepted.
2. Route and service-plan configuration. Add the module's own versioned configuration screens and tables. Link existing devices/geofences without modifying live assignments. Add permissions/audit history. Gate: both directions and service targets for the pilot can be reproduced for a past service day.
3. Historical detection engine. Implement bounded replay, evidence ledger, terminal/departure/arrival state, checkpoint progress, duplicate prevention, gap handling, delayed-upload correction and restart-safe processing. Gate: deterministic replay, no duplicate trips, and tested edge cases including missing terminal fixes, loops, route overlaps and midnight.
4. Verification pilot. Compare detected journeys with manually checked traces/dispatch logs across representative service days. Add a review screen with accept/reject/reclassify decisions and audit notes. Measure false completions and missed trips; agree acceptable accuracy before labeling results operational compliance. Gate: reviewed sample and known limits approved.
5. Dashboard and reporting. Add route/operator/unit/date filters, confirmed/incomplete/pending counts, data availability, target progress, separate KPIs and exports. Serve precomputed daily aggregates; allow drilldown to evidence. Introduce weighted scores only after the component definitions and quality gates are accepted. Gate: totals reconcile with the reviewed trip ledger and respect access scope.
6. Incremental rollout and later indicators. Run bounded near-live updates, revise provisional days for late arrivals, expose finalized/report revision status, monitor processing lag and database load, then expand to other routes. Add headways, frequency, route variants and optional PostGIS/map matching after the pilot. Gate: no material degradation of current tracking/report performance and rollback/disable remains tested.

Initial recommended scope: Y12, a small pilot fleet, A-to-B/B-to-A trip verification, a manual review queue, daily required/completed trips and per-unit targets, and explicit data-quality flags. Defer a citywide ranking or regulatory composite until the trip ledger is trustworthy.

## Standards context and planning boundary

GTFS provides useful concepts for routes, trips, directions, ordered stops and route shapes; it does not supply this application's trip-detection algorithm or validate the proposed KPI thresholds. Its realtime feed-refresh recommendations are separate from retrospective GPS trip analysis.

Sources reviewed:

- https://gtfs.org/documentation/schedule/reference/
- https://gtfs.org/documentation/realtime/realtime-best-practices/

No module code, database schema migration, spatial extension, live configuration or deployment was changed for this assessment. Next step is to agree the pilot definition and counting/KPI policy before implementation.
