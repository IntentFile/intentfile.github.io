---
title: Declarative glue
description: notifications, schedules, integrations, inbound arrivals (webhook, message, file), file imports (CSV, MT940, camt.053), outbound departures, roll-ups, keyed aggregates, settlements, expansions, resolves, generates, transitions, postings and event-driven row posting - declared in the intent, generated as integration code, never hand-written.
---

# Declarative glue

This chapter is published as 7 pages, one per area of the specification:

| Page | Sections |
| --- | --- |
| [Declarative glue and the event axis](/spec/glue-and-events) | [Glue is generated integration code](/spec/glue-and-events#glue-is-generated-integration-code) · [The event axis — lifecycle and process-step events](/spec/glue-and-events#the-event-axis-lifecycle-and-process-step-events) |
| [Notifications and the notify block](/spec/notify) | [notifications](/spec/notify#notifications) · [The notify block — and `attach: print`](/spec/notify#the-notify-block-and-attach-print) |
| [Schedules](/spec/schedules) | [schedules](/spec/schedules#schedules-1) |
| [Integrations, inbound, outbound, imports and exports](/spec/integration) | [integrations — outbound HTTP](/spec/integration#integrations-outbound-http) · [inbound — arrivals from outside](/spec/integration#inbound-arrivals-from-outside) · [imports — a file uploaded into rows](/spec/integration#imports-a-file-uploaded-into-rows) · [outbound — departures on a queue or a topic](/spec/integration#outbound-departures-on-a-queue-or-a-topic) · [exports — a file in an exacting format over a query](/spec/integration#exports-a-file-in-an-exacting-format-over-a-query) |
| [Roll-ups, aggregates and settlements](/spec/totals) | [rollups — denormalised parent totals](/spec/totals#rollups-denormalised-parent-totals) · [aggregates — keyed cross-entity totals](/spec/totals#aggregates-keyed-cross-entity-totals) · [settlements — payment allocation](/spec/totals#settlements-payment-allocation) |
| [Expansions and create-from](/spec/generates) | [expansions — child rows from a date span](/spec/generates#expansions-child-rows-from-a-date-span) · [generates — create-from](/spec/generates#generates-create-from) |
| [Transitions, postings, reversals and lookups](/spec/transitions-and-postings) | [reversals — reverse a booked document (red storno)](/spec/transitions-and-postings#reversals-reverse-a-booked-document-red-storno) · [resolves — fill a relation from a register valid on a date](/spec/transitions-and-postings#resolves-fill-a-relation-from-a-register-valid-on-a-date) · [transitions — guarded status flips](/spec/transitions-and-postings#transitions-guarded-status-flips) · [postings — source document to ledger](/spec/transitions-and-postings#postings-source-document-to-ledger) · [posts — derived rows on an event](/spec/transitions-and-postings#posts-derived-rows-on-an-event) · [Guardrails](/spec/transitions-and-postings#guardrails) |

## See also

- [Processes & forms](/spec/processes) — triggers, `wait`, and boundary timers are the process-side glue.
- [Relations & multi-model](/spec/relations) — the relations roll-ups, settlements and postings flow along.
- [DSL reference](/reference) — the full glue index.
