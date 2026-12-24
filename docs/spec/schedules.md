---
title: Schedules
description: Cron-driven reminders and generation - query an entity and act per matching row.
---

# Schedules

Part of the chapter [Declarative glue](/spec/glue).

## schedules

Cron reminders / cleanups — query an entity and act per matching row: `notify`, `generate`, or a hand-written [`delegate`](#delegate-a-clock-for-hand-written-code).

```yaml
schedules:
  - name: staleOrders
    cron: "0 0 9 * * ?"
    entity: Order                                           # SOURCE - local by default (see model: below)
    where:
      - { field: orderDate, op: lt, value: CURRENT_DATE }   # eq / ne / gt / ge / lt / le / like
    notify:
      to: ops@example.com
      subject: "Stale order {id} for {customer.name}"
      body: "This order is stale."
      # the full notify block applies here: attach: print for the row's document, forEach to fan out
```

### Bounding a tick — `batch`

A schedule's tick handles every row its `where` selects. When that selection grows with the data - a
dunning run, recurring documents, a reminder per open document - one tick grows with it, and holds
the scheduler for its whole length. `batch:` bounds the tick:

```yaml
schedules:
  - name: overdue-reminders
    cron: "0 0 8 ? * MON"
    entity: Invoice
    batch: 200                       # at most 200 rows a tick
    where:
      - { field: dueDate, op: lt, value: CURRENT_DATE }
    generate:
      to: Reminder
      unique: [Invoice, Level]       # a row met again is a no-op
      map: { Invoice: id }
    notify: { to: "{customer.email}", subject: "Reminder for invoice {number}", attach: print }
```

A tick handles at most `batch` rows of the selection, in ascending order of the source's key. A tick
that handled a full batch is followed, about a minute later and in the same tenant, by a tick that
handles the next batch after the last key the previous one handled, and so on until a tick selects
fewer rows than `batch`. The rows a pass has handled are still selected (an overdue invoice is still
overdue), which is why a following tick continues after a key rather than selecting the first batch
again. A tick started by the schedule's `cron` always begins a new pass at the first key, so a schedule
that declares `batch:` SHOULD declare a `generate.unique:` key, which makes a row met again a no-op.

::: info Normative
`batch` MUST be a positive integer and MUST be refused on a schedule with a `delegate`, which owns
its own iteration. A conforming generator MUST handle at most `batch` rows in one tick, selected in
ascending order of the source's key, and MUST continue an unfinished pass with following ticks that
select after the last key handled, until a tick selects fewer than `batch` rows; a tick of one
tenant MUST NOT overlap another tick of the same schedule in that tenant. It MUST keep the position
of a pass durably, per schedule and tenant, so that a restart resumes the pass after the last key
handled and every instance of the application continues the same pass; two instances MUST NOT
handle the same batch of one pass. A schedule without `batch` MUST behave as before.
:::

### A `where` value relative to now — the staleness sweep

The archetypal schedule is a **staleness sweep**: rows still provisioning after 30 minutes, quotations unanswered for a week, carts abandoned for an hour. Everything about such a sweep is a schedule already — except *how old is too old*, which needs a moment **relative** to now. Write the moment token with one signed ISO-8601 duration:

```yaml
schedules:
  - name: stuckProvisioning
    cron: "0 */5 * * * ?"
    entity: TenantApplication
    where:
      - { field: provisioningStatus, op: eq, value: Provisioning }
      - { field: changedAt,          op: lt, value: "CURRENT_TIMESTAMP-PT30M" }   # stuck for 30 minutes
    notify: { to: ops@example.com, subject: "Application {id} has been provisioning for over 30 minutes" }

  - name: unansweredQuotations
    cron: "0 0 8 * * ?"
    entity: Quotation
    where:
      - { field: status, op: eq, value: Sent }
      - { field: sentOn, op: lt, value: "CURRENT_DATE-P7D" }                      # no answer for a week
    notify: { to: owner.email, subject: "Quotation {id} has had no answer for a week" }
```

The comparison happens in the **queried field's own shape**: a `date` field takes `CURRENT_DATE` and a date-only amount (`P7D`, `P1W`, `P1M`, `P1Y`), a `timestamp` field takes `CURRENT_TIMESTAMP` (or `NOW`) and any amount (`PT30M`, `PT12H`, `P7D`, `P1M`). The forward form (`+`) is admitted symmetrically, for "falls due within the next week".

::: info Normative
The offset MUST resolve against the clock of **each firing**, never be baked into the generated artifact: a sweep generated on Monday must not still be asking about Monday.

This is a moment vocabulary, not an expression language: **exactly one offset on one token**. No arithmetic between fields, no nesting, no further operators.

Each of these MUST be an authoring error rather than a comparison that silently never matches — the very failure this construct removes: an offset the shape cannot carry (a time offset on a date), an offset that is not a single ISO-8601 duration (`-30M`, or a second offset), a moment compared with a non-temporal field, and a token of the other shape than the field's. The last applies to a **bare** token too: a timestamp moment handed to a date column is the same defect whether or not it carries an offset.

A field the queried entity does not itself declare — a generated audit column, or a field of a source owned by another model — is exempt from the shape and temporality checks, since its properties are not resolvable at that point; the token's own shape then decides. An audit column is where a staleness sweep most often looks.

Existing files are unaffected: a value without an offset keeps its meaning exactly.
:::

What this replaces is worth naming: a stored "deadline" column that every writer has to keep current — modelling the clock into the data — or a hand-written job that re-runs the query the format already describes and calls the notification it would already have generated.

The `generate` variant creates a record through the **target's** own layer (so numbering, status init and calculated fields fire); the target may be cross-model via a `uses:` alias, and it may fan out `children`:

```yaml
schedules:
  - name: monthlyTimesheets
    cron: "0 0 1 1 * ?"
    entity: Employee
    where:
      - { field: status, op: eq, value: ACTIVE }
    generate:
      to: EmployeeTimesheet          # cross-model target via a uses: alias
      map: { Employee: id }
      defaults: { Period: now }
      children:
        - to: DayAllocation
          parent: EmployeeTimesheet
          forEach: { days: workingDays }   # one child per working day
          dayField: day
```

### Which rows become children (`where`), and a refused child (`onRefused`)

An `entity` child may take a `where:`: the conditions a schedule's own `where` carries, read on each row of the collection, and only the rows that satisfy all of them become children. A condition reads a field or to-one relation of the collection entity, or one relation hop, `<relation>.<field>`. The collection, and the entity a hop reaches, may each be owned by another model; the hop reads the related entity in the model that owns it. A row whose relation is empty never satisfies a hop condition.

A source row's generation is one unit, so by default one child the target refuses fails the header and every sibling. `onRefused: skip` on a children entry leaves such a child out instead - logged, and taken back with everything written for it beneath it - and the header and the other children are still created. Any other failure still fails the source row.

```yaml
      children:
        - to: EmployeeTimesheet
          parent: ProjectTimesheet
          forEach: { entity: EmployeeProjectAssignment, model: projects, match: { Project: id } }
          where:
            - { field: Employee.active, op: eq, value: true }   # the employees model's employee; none for an inactive one
          map: { Employee: Employee }
          onRefused: skip                # a timesheet the target refuses is left out, not the month
          children:
            - to: EmployeeDayAllocation
              parent: EmployeeTimesheet
              forEach: { days: workingDays }
              dayField: day
              defaults: { hours: 8 }
              onRefused: skip            # a day the target refuses is left out, not the timesheet
```

- `onRefused` belongs to a children entry, and `skip` is its only value. A refused child takes its own children with it, unless their entry declares `onRefused: skip` itself.
- A header's totals, counts and roll-ups reflect only the children that were created.
- A condition on a seeded relation of a collection of this model may name the seed, as in a schedule's `where`; elsewhere give its key. A `days` child has no row to filter and takes no `where:`.

::: info Normative
A conforming generator MUST create a child only for a collection row that satisfies every condition of the entry's `where`, with the operators and values of a schedule's `where`; a hop condition MUST be read on the row the relation points at, in the model that owns that row, and a row whose relation is empty MUST NOT satisfy it. It MUST reject `where` on a `days` child, a path longer than one hop, and a field or relation the entity it is read on does not have - checked against the owning model, for an entity another model owns. A seed name on a field of a collection of the same model MUST resolve as in a schedule's `where`.

Under `onRefused: skip`, a child the target refuses through its own rules MUST be left out with everything written for it beneath it - its writes and the announcements of them taken back - and MUST be logged with the source row's key; the header and the other children MUST still be created. A refusal beneath a child whose own entry does not declare `onRefused: skip` MUST leave out the nearest child that does, or fail the source row when none does. Any other failure MUST fail the source row. A header's totals MUST reflect only the children that were created. `skip` is the only value; any other MUST be rejected. Where the data store cannot take back part of a unit of work, a refused child MUST fail the source row.
:::

### Cross-model source (`model:`)

The source `entity` is local by default. Add `model: <uses alias>` to read it from another (owner) model, so a schedule can live with the module that owns the CREATED rows instead of being forced into the source's module. The source is **read-only** (a schedule never writes it); a `forEach` collection may likewise be cross-model with its own `model:` alias. Both aliases must be declared under `uses:`.

```yaml
uses:
  - { model: projects }

schedules:
  - name: monthlyProjectTimesheets
    cron: "0 0 2 1 * ?"
    entity: Project
    model: projects                    # the source Project lives in the projects model
    where:
      - { field: Status, op: eq, value: 2 }
    generate:
      to: ProjectTimesheet             # LOCAL - owned by this model
      map: { Project: id, Customer: Customer }
      defaults: { Period: now }
      children:
        - to: EmployeeTimesheet
          parent: ProjectTimesheet
          forEach:
            entity: EmployeeProjectAssignment
            model: projects            # the forEach collection is also cross-model
            match: { Project: id }
          map: { Employee: Employee }
```

- A cross-model source supports the **`generate`** action only. `notify` needs the source's relation metadata, which only a local entity carries, and is rejected.
- Validation splits the same way relations do: that `model:` names a declared `uses:` alias is checked when the intent is parsed; the source entity's existence and every `where` / `map` / `match` field reference are checked when the model is generated, against the owner model. An unresolvable owner or a mistyped field drops that schedule with a warning — never generated code that cannot compile.

### delegate — a clock for hand-written code

Some work on a clock is neither a message nor a record: a sweep that reads another system and writes what it found, a poll. The schedule still declares the clock — and, when the work is per record, which records — and hands the work to a hand-written handler named by `delegate`, the same kind of handler a [service task's `delegate`](/spec/processes#service-tasks) names:

```yaml
schedules:
  - name: reviewStateSweep
    cron: "@config:REVIEW_SWEEP_CRON"              # the deployment's cron, read when the job is registered
    entity: PurchaseRequest
    where:
      - { field: status, op: eq, value: WAITING }
    delegate: custom.requests.ReviewStateSweep     # called once per matching row

  - name: exchangeRatePoll
    cron: "0 0 6 * * ?"
    delegate: custom.rates.ExchangeRatePoll        # no entity: called once per firing
```

With an `entity` the handler is called once for every row the schedule selects — by the same `where` conditions and moments, and through the same `model:` alias for a cross-model source, as a `notify` or `generate` schedule. Without an `entity` it is called once per firing. A row the handler fails on is logged with its key and the tick goes on with the next row; the handler decides what commits together.

The `cron` of **any** schedule may be `@config:KEY`, as a notify recipient may: how often a sweep runs is usually the deployment's decision, not the model's.

::: info Normative
A `delegate` MUST be a qualified name, and it MUST be the schedule's only action: a conforming generator MUST reject it combined with `notify`, `generate` or `escalate`, and MUST reject `where` on a schedule without `entity`. With an `entity`, the generated job MUST hand each selected row to the handler in its own attempt: a row the handler fails on MUST be logged with the row's key and counted, and MUST NOT stop the rows after it; the tick MUST report the rows handled and the rows that failed. Without an `entity`, the handler MUST be called exactly once per firing. The job MUST NOT open a unit of work around a call. A generator that scaffolds a missing handler MUST write it at most once and never overwrite it.

A `cron` beginning with `@config:` names a configuration key, which MUST be read when the job is registered and used as the deployment wrote it — neither translated nor validated at generation. An empty key MUST be rejected at generation; a key that is unset when the job is registered MUST leave the job unscheduled and MUST be reported naming the key.
:::
