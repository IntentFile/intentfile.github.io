---
title: Expansions and create-from
description: Child rows from a date span, and creating one document from another.
---

# Expansions and create-from

Part of the chapter [Declarative glue](/spec/glue).

## expansions — child rows from a date span

Generate one child row per day / week / month of a span on the parent:

```yaml
expansions:
  - name: installments
    from: Loan
    into: LoanInstallment
    unit: month                                       # day (default) | week | month
    between: { start: startDate, end: endDate }
    map: { dueDate: period }
    spread: { total: principal, into: amount, round: 2 }   # last row absorbs the remainder
    count: periods
```

A span change is **reconciled** against the rows that exist rather than rebuilt: the periods that are missing are added, the rows whose period the span no longer covers are deleted, and the rows it still covers are kept — the same rows, with the same identifiers, and with whatever was edited on them. Never mix hand-entered rows into an expanded child: the expansion owns the set, so a row on a period the span does not cover is deleted as stale, and a second row on a covered period as a duplicate.

::: info Normative
A generator MUST apply a span change to the generated child set as a diff: it MUST create a row for each period the new span covers that has none, MUST delete each row whose period the new span does not cover, and MUST NOT delete or recreate a row whose period the new span still covers. Where `spread` is declared, it MUST recompute a kept row's share for the new row count. A reconciliation that resolves to the set already present MUST write nothing.

The rule exists because the reconciliation's individual writes are not one atomic step: an implementation that deletes the whole set before recreating it destroys committed rows whenever the recreation is interrupted, whereas a diff leaves the set incomplete at worst — repaired by the next reconciliation, which resolves duplicate rows on one period down to one.
:::

::: info Normative
Deleting the master removes the rows the expansion generated for it. Only rows selected by the
expansion's own back-reference are removed, and each is removed through the child's layer, so the
child's delete event fires for every row and anything reacting to a deleted child reacts exactly as
it would for a hand-deleted one. The removal is idempotent.
:::

The generated rows are the expansion's, not the author's, and that is what settles the question:
without this rule they would be the one part of a deleted record that survives it — still pointing at
an id that no longer resolves, still counted by every roll-up, report and balance that counted them
while the record existed.

## generates — create-from

One-click "create a document from this document":

```yaml
generates:
  - name: invoice-from-timesheet
    from: ProjectTimesheet
    to: SalesInvoice
    uses: sales                       # model alias when the target is cross-model
    map: { Customer: Customer }
    defaults: { InvoiceDate: now }
    items: { from: ProjectTimesheetItem, to: SalesInvoiceItem, map: { Description: Description } }
    sourceStatus: 3                   # optional: flip the source's status after the target is created
```

Adds a button on the source view; the clone saves through the target's own layer, so numbering, status init and calculated fields fire. An optional `sourceStatus` flips the source record's status once the target exists.

### Who may run it — `when:`

A create-from may be guarded by the source's own values, with the message a refused invocation receives:

```yaml
generates:
  - name: invoice-from-template
    from: InvoiceTemplate
    to: SalesInvoice
    forEntity: InvoiceTemplate
    when: ["active == true", "Customer != null"]
    whenMessage: "Activate the template first"
    map: { Customer: Customer, Template: id }
```

The condition is read in the vocabulary of a `forbidWhen` check over the record's own values: one comparison, or a list that must all hold, each comparing a field or to-one relation of the source with `==` / `!=` against a literal, a seeded status name or `null`. It is what `fromStatus` is for a source whose eligibility is a plain field rather than a status — a paused template, a record still missing a reference.

**Normative.** A create-from declaring `when` MUST be refused, with its `whenMessage`, when the condition does not hold on the source; the refusal is decided before anything is created, against the source as it stands when the target is created. The button MUST NOT be offered on a record for which the condition does not hold; the refusal on the action's own endpoint remains the enforcement. When `fromStatus` is declared too, both apply. `when` without `whenMessage` (and the reverse), a comparison that does not read against the source, and `when` on a create-from that contributes no button, on an action scoped to the whole view or on a scheduled generation MUST be rejected.

### Which source rows become lines — `where:` / `refuse:`

The `items:` block above clones **every** row of the source document, which is only right when the whole document qualifies. Usually it does not: an unapproved member timesheet must not reach the customer's invoice, and one with no hours at all is a line the target refuses outright — so a single unfinished row stopped the whole month from being invoiced, with nothing the model able to say otherwise. `where:` is the source-row rule:

```yaml
    items:
      from: EmployeeTimesheet
      to: SalesInvoiceItem
      where:
        - { field: Status,     op: eq, value: APPROVED }   # only approved member timesheets
        - { field: totalHours, op: gt, value: 0 }          # an empty one is not a line
      map: { Name: employeeName, Quantity: totalHours, Price: rate }
```

Every condition must hold for a row to become a line. It is the same `{ field, op, value }` triple a [scheduled query's `where`](/spec/schedules#schedules-1) carries: `op` is one of `eq` / `ne` / `gt` / `ge` / `lt` / `le` / `like`, and the value may be a moment (`CURRENT_DATE`, `CURRENT_TIMESTAMP-PT30M`) resolved against the clock of the run that generates. `field:` names a field or a to-one relation of the items `from:` entity, and a condition on its own `function: EntityStatus` relation may use the seeded status **name** — on the item's nomenclature, not the document header's. An absent value never matches, which is what makes `gt 0` say "an empty row is not a line" directly.

**Skipping is the default; `refuse:` is the other reading.** A rejected line quietly dropped from an invoice and a rejected line quietly billed are both wrong, for different months, so the document declares which it means:

```yaml
      refuse: "Member timesheet is not approved"
```

With it, an unqualified row refuses the whole create-from with the authored message and the keys of the offending rows — which of a hundred lines to go and fix is the caller's whole question. Nothing is created: the header, its lines and the source's `sourceStatus` flip are one unit. `refuse:` without `where:` is rejected — with no conditions no row is ever unqualified.

**A rule that qualifies no row refuses either way.** A document of no lines is not the document that was asked for, and it is the harder failure to notice: it exists, it counts as the period's billing, and it is empty.

**Every refusal of a create-from is in the reader's language.** A run refused — no row qualifying the rule, an unqualified row under `refuse:`, a required `prompt:` input left empty, a source line the target refuses, a report value the target cannot hold — answers like a check message: resolved for the reader's language, the action and the entities named by their translated labels, the translation key and its parameters beside the text. The authored `refuse:` message is a translation entry of the model too, so a language translates it like any check message; an empty required input is refused as the value of that one field, so the dialog marks it. An entity owned by another model is named by its default-language label. Specified by [proposal 0148](https://github.com/IntentFile/intent-specification/pull/242); reference implementation [eclipse-dirigible/dirigible#8677](https://github.com/eclipse-dirigible/dirigible/pull/8677).

**A refusal names a record by its label.** Where a refusal of a create-from or of its undo names a record — the document a second run is refused over, a document already reversed and the reversal that reversed it, a document whose status its reversal does not accept, a source line the target refused, a source record a report-driven run reads a value from — it names it by its label: the field a reference to its entity is labelled by, a document's number (`function: DocumentTitle`) where the entity declares one. A record of an entity with no such field, or with that field empty, is named by its key. The sentences and their keys are unchanged; only the value naming the record is. Specified by [proposal 0252](https://github.com/IntentFile/intent-specification/pull/348).

The rule belongs to the mirror form of `items:`. The computed form — `items` as a list of synthetic lines over the source record — has no source rows to select from and guards each line with its own `when` cell. An `items` block that declares no `where:` behaves exactly as it did.

### Consumed rows — `backLink:`

Pass-through items are billed by a create-from: the billable expense lines of a project, its unbilled timesheet days, the materials a job consumed. Each row must reach the customer's invoice exactly once — but the mirror form never writes the rows it reads, so a second run selected them again, and a `billed eq false` rule had nobody to flip the flag. `backLink:` names a to-one of the items `from:` entity to the target, and each row that becomes a line is marked with the document it became a line of. The items `map:` also copies the row's key onto the line, so each line says which row it carries:

```yaml
generates:
  - name: invoice-billable-expenses
    from: Project
    to: Invoice
    map: { Project: id }
    items:
      from: ExpenseClaimItem       # selected by its Project reference - not the source's own lines
      to: InvoiceItem
      where:
        - { field: billable, op: eq, value: true }
      backLink: BilledInvoice      # { name: BilledInvoice, kind: manyToOne, to: Invoice, whenTargetDeleted: nullify }
      map: { name: description, amount: amount, ExpenseClaimItem: id }   # the row this line carries
```

The mark is written in the same unit as the invoice and its lines, so a refused run leaves every row unmarked. A marked row is never selected again — it needs no `where:` condition of its own, and `refuse:` does not count it as unqualified — so a run that finds nothing left is refused like any run no row qualifies for, instead of creating an empty invoice. Two runs on the same source take turns.

A row stays consumed only while a line carries it. What deleting the generated document does to the marks is the relation's own [`whenTargetDeleted`](/spec/relations), and deleting one line does the same to the one row it carries: `nullify` frees the row for the next run, the default `restrict` refuses the delete while a row is marked. A `cascade` or `keep` mark is left to the document's delete. A document that is voided rather than deleted keeps its marks.

::: info Normative
Every source row that becomes a target line MUST have its `backLink` relation set to the created target, in the same unit of work as the target and its lines; a refused generation MUST leave every row unmarked. A row whose `backLink` holds a value MUST NOT become a line and MUST NOT be counted as unqualified by `refuse`. A generation that finds no unmarked row satisfying `where` MUST be refused as a rule that qualifies no row is. Concurrent generations from the same source MUST NOT both select the same unmarked row. The mark MUST be written regardless of the row's user-facing immutability. When the items `from` entity belongs to the create-from's own model, deleting a line MUST apply the `backLink` relation's `whenTargetDeleted` to the row whose key the line carries, when that row is marked with the line's document, in the same unit of work as the delete: `nullify` MUST clear the mark, and `restrict` MUST refuse the delete. A `backLink` that is not a non-composition `manyToOne` or `oneToOne` of the items `from` entity to the create-from's `to` entity in the model its `uses` names, a `backLink` whose items `map` copies the key of an items `from` entity of the create-from's own model onto no line property, and a `backLink` on items read from a report, MUST be reported as authoring errors.
:::

### Lines read from a report — `fromReport:` and `undo:`

A year close books the ledger's own balances: one closing entry with a line per result account, taking its year balance off it, and the opposite booked on the account it closes into. Every one of those numbers is a row of a `kind: balance` report, so the items block may read that report instead of the source's child rows.

```yaml
generates:
  - name: closeYear
    from: FiscalYear
    to: Journal
    map: { Year: id, date: endDate }         # the source key onto the target: required
    items:
      fromReport: YearBalance                # a kind: balance report
      parameters: { fromDate: startDate, toDate: endDate }
      to: JournalLine
      where:
        - { field: Account.ClosingAccount, op: ne, value: null }
      map: { Account: Account.id, debit: closingCredit, credit: closingDebit }
      counter: { Account: Account.ClosingAccount, debit: closingDebit, credit: closingCredit }
    undo: reverse
```

A column is named by a report dimension (`Account.id`) or by one of the six balance amounts: `openingDebit`, `openingCredit`, `debit`, `credit`, `closingDebit`, `closingCredit`. Three more amounts read the closing balance as one number: `closingBalance` (closing debit minus closing credit), `closingNetDebit` and `closingNetCredit` (that difference on the side it stands on, zero on the other). `parameters:` binds report parameters to properties of the source record, and must bind `fromDate` and `toDate`. `where:` takes `{ field, op, value }` conditions over the columns; `value: null` with `eq` or `ne` asks whether the cell is empty. `counter:` declares the counter line: the rows whose counter cells other than the amounts are equal share one counter line carrying the sum of their amounts. `undo: reverse` adds an undo action on the source that books the target's [reversal](/spec/transitions-and-postings#reversals-reverse-a-booked-document-red-storno).

::: info Normative
`items.fromReport` MUST name a `kind: balance` report that declares no `correspondence`, and MUST NOT be combined with `items.from`, `items.refuse`, an `event:` trigger, or a source or target owned by another model. The target's `map` MUST copy the source's key onto the target; a file without it MUST be reported as an authoring error, as MUST an unbound `fromDate` or `toDate`, an unknown column, an amount mapped into a property that is not a decimal, a dimension mapped into a decimal property, and an ordering operator against `null`. The report MUST be run with the source record's values; a record holding no value for a bound property MUST refuse the run rather than read the report's default window.

Each row satisfying every `where` condition MUST become one line. An amount MUST be written only into a decimal property and only as the exact decimal that property holds; a value that would need rounding MUST refuse the run. Rows whose counter cells other than the amounts are equal MUST share one counter line whose amounts are their sums. A run in which no row qualifies MUST be refused. Every refusal MUST be decided before the target is written.

A run MUST be refused while a target back-referencing the source is live: not retired by its lifecycle stage, and not reversed by a reversal standing in the status the reversal is offered from. Two concurrent runs for one source MUST NOT both succeed.

`undo: reverse` requires a reversal on the target that declares `backLink`; a file without one MUST be reported as an authoring error. The undo MUST book that reversal against the live target, and MUST refuse a target already reversed, one not in the reversal's `when` status, and a source with no live target. `undo: delete` in items mode MUST be reported as an authoring error. The derived columns `closingBalance`, `closingNetDebit` and `closingNetCredit` MUST be computed exactly from the closing debit and credit. A create-from declaring none of `fromReport`, `items.fromReport` and `undo` MUST generate byte-identical output.
:::

Once the reversal is posted, the closed document is history and the source may be run again - the year is reopened by the same booking an accountant would make by hand. A reversal that should land in the closed year declares no date default, so the twin keeps the original's date.

#### One record per report row — `fromReport:` and `undo: delete`

Next year's opening balances are one record per balance-sheet account - and, where the account keeps a subledger, per counterparty and open document - carrying its closing balance. Without a header, a `fromReport:` on the generation itself makes every qualifying row one record of its own:

```yaml
generates:
  - name: openingBalances
    from: FiscalYear
    to: OpeningBalance
    fromReport: YearBalance
    parameters: { fromDate: startDate, toDate: endDate }
    where:
      - { field: Account.ClosingAccount, op: eq, value: null }
      - { field: closingBalance, op: ne, value: 0 }
    backReference: Year
    map: { Account: Account.id, Partner: Partner.id, Document: Document.id,
           debit: closingNetDebit, credit: closingNetCredit }
    undo: delete
```

`parameters:` and `where:` read the report as in items mode. `map:` reads the report's columns, `defaults:` sets literals, and `backReference:` names the record's relation to the source - written on every record, never mapped. `undo: delete` adds an undo action on the source. A settled document nets to nothing - its closing debit and credit are equal - so `closingBalance ne 0` leaves it out, and the net columns carry each open one forward on the side it stands on.

::: info Normative
`backReference` MUST name a to-one relation of the target to the source, MUST NOT be mapped, and every generated record MUST carry the source in it. The report MUST be run with the source record's values as in items mode; each qualifying row MUST become one record, its amounts written as the exact decimal their properties hold, or the run refused. A refusal of a cell MUST name its column by the label the report shows for it, in the reader's language, never by the column's alias ([proposal 0253](https://github.com/IntentFile/intent-specification/pull/349)). The records of one run MUST be written as one unit, every refusal decided before the first is written, and a run in which no row qualifies MUST be refused. A run MUST be refused while any record of the target back-references the source; two concurrent runs for one source MUST NOT both succeed. `undo: delete` MUST delete, as one unit and through the target's own rules, exactly the records that back-reference the source, and MUST refuse when there is none. `fromReport` MUST NOT be combined with `items`, `prompt`, `link`, `sourceStatus`, an `event:` trigger, or a source or target owned by another model, and `undo: reverse` in rows mode MUST be reported as an authoring error.
:::

### Recorded from the document it settles — `prompt:` and `link:`

Some targets are recorded *from* a document and belong to it: a payment entered on the invoice it pays. Two things make that one action rather than two.

`prompt:` asks for what the source cannot supply — which method, which reference, how much — before the target is created. Each entry names a field or a to-one relation of the **target**; `required: true` refuses the action without it, and `default:` names a property of the **source** the input starts from:

```yaml
generates:
  - name: record-payment
    from: SalesInvoice
    to: CustomerPayment
    uses: customer-payments
    map: { Customer: Customer, Currency: Currency }
    defaults: { date: now }
    prompt:
      - { field: amount, required: true, default: balance }   # starts from the invoice's balance
      - { field: Method, required: true }
      - { field: reference }
    link:
      entity: SalesInvoiceCustomerPayment    # a composition child of SalesInvoice
      map: { amount: amount }                # link field <- created target field
```

`link:` writes one row of a composition child of the **source** that points at the source and at the target just created, its fields copied from the target through `map`. The link entity lives in the source's model and declares the composition relation to the source and one to-one relation to the target; `relation:` names that one when there are several.

::: info Normative
The target, its lines and the link row MUST be written as one unit: either all of them become durable or none does. The link row MUST be written through the link entity's own layer, so every rule that layer enforces holds for it, and a refusal of the link row MUST leave no target behind. Consumers of the target's creation MUST observe the link row: the target's creation event MUST NOT be delivered before the unit is durable.

An input left empty whose entry declares `default:` MUST take the source property's value, wherever the action is invoked from; a required input with a default is satisfied by it.

A prompt answer that is not of its field's type — text that is no number for a number field, a fraction for a whole number or a to-one's key, a value that is no ISO date for a date, an object or a list for any field — MUST be refused with a validation error naming that input, before anything is written.
:::

Without the shared unit the two writes race whatever reacts to the target. A [settlement](/spec/totals#settlements-payment-allocation) spreads a newly created payment over the payer's open invoices, oldest first: a payment recorded on the second invoice and allocated to it by a separate write lands on the first, and the allocation the clerk meant is then refused. Written as one unit, the settlement sees a payment with nothing left to allocate and leaves it where it was recorded.

### The dialog says what the action does — `description:`, `submit:`, `help:`

A create-from's dialog — the input form of its `prompt:`, or the plain confirmation of one without a prompt — shows the action's label and its inputs. It may also say what the action does, caption its run button and explain its inputs:

```yaml
generates:
  - name: record-callback
    from: Ticket
    to: Callback
    label: Record Callback
    description: "Records that {Customer} was called back about ticket {number}. No e-mail is sent."
    submit: Record
    map: { Ticket: id }
    prompt:
      - { field: outcome, required: true, help: "What the customer said, in a sentence." }
```

- `description:` is one paragraph under the dialog's title, in the input form of a prompted create-from and in the confirmation of one without a prompt. It may name properties of the record the button was pressed on as `{property}`: a field, a to-one relation (shown by its target's display text), the name a `label:` generates, or a collection path the entity's `list:` shows.
- `submit:` is the caption of the dialog's run button.
- `help:` on a prompt entry is one line under that input's control.

::: info Normative
A `{property}` in `description` MUST name a property of the entity whose view shows the button, and MUST be reported as an authoring error when it names none, when the action has `scope: page`, and when the source is owned by another model. `description`, `submit` and a prompt entry's `help` MUST be reported as authoring errors on a create-from declaring `button: false`, and `help` MUST be reported on a transition's prompt entry. A conforming generator MUST show the description in both dialogs with each placeholder replaced by the record's value — a to-one by its target's display text, a property the record does not carry by nothing — and MUST show `submit` as the run button's caption and `help` under its input. Where the generator makes an action's label translatable, the three texts MUST be translatable the same way. The keys MUST NOT change the request the dialog sends or what the create-from writes, and a create-from declaring none of them MUST generate exactly as before.
:::

### Event-driven creation — `event:`

A create-from may declare an `event:` instead of relying on the button — the follow-up document is minted the moment the source reaches a state, with nobody clicking. The trigger comes from either axis of [the event vocabulary](/spec/glue-and-events#the-event-axis-lifecycle-and-process-step-events): the source's own lifecycle, or a process step. The canonical case is a document that arrives from the outside and is completed by an earlier step: a fine ingested by a webhook, whose responsible person is identified by a transition, must produce a declaration document from the fine and that person.

```yaml
generates:
  - name: declaration-from-fine
    from: Fine
    to: Declaration
    event: { onTransition: Fine, when: "Status == IDENTIFIED" }   # or { onCreate: Fine }
    map:
      Fine: id                       # REQUIRED with an event — the back-reference, i.e. the guard
      Vehicle: Vehicle
    defaults: { declaredAt: now }
    items:                           # a whole document — header AND items
      - { name: "Fine {number}", amount: Amount }
```

::: info Normative
Exactly one trigger must be declared: `onTransition` (a status write — a `when: "<StatusRelation> == <status>"` guard is mandatory, the status named or numbered) or `onCreate` (the source's insert — the guard is optional, for a source with no status lifecycle). The entity named there must be the entity `from:` declares; the owning model is never repeated (`fromUses:` declares it). The guard must be evaluated against the source as re-read at delivery, not against the event payload, which is as-of the event and lacks anything a later step wrote.
:::

#### The process-step axis

The `event:` map also takes the step binding the other consumers of the axis declare — `onStepReached` / `onStepCompleted: { process, step }`. It expresses a follow-up document that belongs to a **moment in a flow** rather than to a status write, and it is the route around a source whose write publishes no transition at all.

```yaml
generates:
  - name: log-activation
    from: Claim
    to: LogEntry
    event: { onStepCompleted: { process: ClaimApproval, step: activate }, mode: append }
    map:
      Claim: id                # the back-reference — required on both axes and in both modes
      amount: amount
    defaults:
      step: "activate"         # which moment this row records
      date: now
```

::: info Normative
A step binding must name an existing process that declares a `trigger`, and an existing step that occupies a moment in the flow (a user task or a service task). The process's trigger entity must be the entity `from:` declares — a step event is about the record its process runs on, and that record is the one the create-from reads. A step binding whose source is owned by another model must be rejected: a process and its steps belong to the model that declares them. On the step axis the `when:` guard is optional; the step is the moment.
:::

#### Cardinality — `mode: once|append`

The `event:` map may declare **`mode:`** — how many targets one trigger may produce. `once` (the default) is the at-most-once behaviour below; `append` creates one target per **delivered event**, which is what expresses a log entry per step, a protocol line per transition, an activity record per delivery.

::: info Normative
`mode` is `once` or `append`; any other value must be rejected rather than read as the default. The default is `once`. Under `append` no existing-target lookup is performed and every delivered event must create another target row. The back-reference `map` entry is required in both cardinalities — the dedup key under `once`, the created row's provenance under `append`. `mode` declared without a trigger must be rejected.
:::

`mode: append` is the **absence** of a guard, not a state-aware one: event delivery is at-least-once, so a redelivery appends a duplicate row, and a replacement for a target that was voided is not what this cardinality expresses. Anything that must exist at most once per source keeps `mode: once`. Two appending rules may deliberately share a target and a back-reference — each records a different moment.

::: info Normative
An event-driven create-from under the default `mode: once` is **at-most-once**: `map` must copy the source's primary key onto a to-one relation of the target back to the source, and the generated creation must return the already existing target instead of creating a second one. A file declaring an `event` without that back-reference must be rejected — a redelivery would otherwise mint a duplicate document. A create-from with no `event` carries no such guard: producing several targets from one source by clicking twice is a legitimate manual act.
:::

#### A retired target stops blocking its source

"At most once" is a claim about targets that still count, not about rows that exist. A voided document keeps existing and keeps back-referencing its source, so a guard that asks existence alone spends the source's one shot at the first creation and never gives it back — and "void and reissue", a document retired **while keeping its number** and a fresh one raised, becomes inexpressible.

Nothing on the create-from says which statuses retire a document: that is what the target's [`stage` classification](/spec/data-and-naming#stage-what-a-status-means-to-the-lifecycle) already means, and the guard reads it.

```yaml
seeds:
  - name: declaration-states
    entity: DeclarationState
    rows:
      - { id: 1, name: DRAFT,     stage: draft }
      - { id: 2, name: FILED,     stage: live }
      - { id: 3, name: CANCELLED, stage: cancelled }   # a target in either of these
      - { id: 4, name: VOIDED,    stage: void }        # no longer blocks its source
```

::: info Normative
The at-most-once guard must be satisfied only by an existing target that is **not retired** — one whose `function: EntityStatus` value is a seed row classified `cancelled` or `void`. A retired target must be left as it is: superseding creates a new record, and never edits, deletes or re-points the retired one. When the target carries no status relation, or its nomenclature carries no `stage` classification, the guard remains satisfied by existence alone, and a generator must report the unclassified case — that is where the guard reads as state-aware and is not. A file that adopts no classification regenerates unchanged.
:::

A `draft` or `live` target still blocks, so idempotence under redelivery is untouched: a redelivered event finds the document it created. Note what this is not: a cardinality. Removing the guard would also mint a document on every later qualifying event; the question here is not how many targets a source may have, but which existing one still counts.

::: info Normative
Declaring an `event` drops the button unless `button: true` is declared as well; `button: false` without an `event` must be rejected (the action would have no trigger at all). When both triggers are declared they must share one creation path, and therefore one at-most-once guard.
:::

`sourceStatus:` composes unchanged: the flip happens once the target exists, and cannot re-trigger the create-from because the guard has already claimed the source.

#### A retired target returns its source

A target that has been retired — its status classified `cancelled` or `void` — stops satisfying the at-most-once guard, so the source may produce a replacement. That is what makes "void and reissue" expressible. But where the rule also declares a completion hook, the freed slot cannot be refilled by an event.

The hook exists precisely to move the source OFF the status its own trigger qualifies on. So once it has run, the source stands at the post-generation status, a lifecycle graph declares no edge back, and no qualifying transition is ever published again. Voiding the target frees the slot and nothing can knock. Where a button is also declared, a person can click it; an event-only rule — the shape the event axis exists for — has no reissue path at all, and nothing says so.

`sourceStatusOnRetire` is the hook's **inverse**: where the source returns when a target this rule produced is retired.

```yaml
generates:
  - name: invoice-from-proforma
    from: Proforma
    to: Invoice
    event: { onTransition: Proforma, when: "Status == APPROVED" }
    map: { Proforma: id }
    sourceStatus: INVOICED           # forward: the proforma is done once the invoice exists
    sourceStatusOnRetire: APPROVED   # back: voiding the invoice returns it — and the trigger re-fires
```

Retiring the invoice returns the proforma to APPROVED. That is a real transition of the proforma, announced on the source's transition channel like any other, so the ordinary trigger re-fires, the guard steps over the retired invoice, and the replacement is minted. The reissue is the **ordinary path**, not a second creation route with semantics of its own — and nothing new declares what "retired" means: it is the same classification the guard reads, asked from the other end.

::: info Normative
`sourceStatusOnRetire` requires an `event` to re-fire and `sourceStatus`, of which it is the inverse, and must name a different status — a write that leaves the status where it stands is not a transition and announces nothing. It must be rejected on a rule triggered only by a button, which carries no guard, so nothing blocks a replacement and the button is already the reissue; on an appending rule, which likewise frees no slot; and wherever the target's retirement cannot be recognised: a target with no status relation, or a nomenclature with no `cancelled` or `void` classification. When a target of this rule becomes retired and the source still stands at `sourceStatus`, the source must be moved to `sourceStatusOnRetire` and that move announced on the source's transition channel; only the status may be written, and the retired target must be left exactly as it is. A target of this rule that is deleted must be treated as retired: the source must be moved under the same conditions, no other target of it still counting, in the same unit of work as the delete, and a delete that is refused must leave the source unchanged. When the source stands anywhere else, nothing happens. The move is a transition, so where the source declares a lifecycle the edge from `sourceStatus` to it must be declared. A file that declares no `sourceStatusOnRetire` regenerates unchanged.
:::

Two conditions make the reopen idempotent without a marker of its own. The source must still stand at `sourceStatus`, so a source that has travelled further down its own lifecycle is not dragged back. And no target of that source may still count — the at-most-once guard asked from this end. The second is the one that closes redelivery: delivery is at-least-once, so a retirement can arrive again after the replacement already exists, and by then the source is standing at `sourceStatus` once more. The reopen runs exactly when a creation would be allowed through.

A deleted target returns the source as a retired one does: a draft deleted is the document that never existed, and `sourceStatusOnRetire` names where the source stood before it. Without it, neither a retirement nor a delete moves the source back.

Whether a replacement follows immediately is decided by the trigger's own `when:`, not by the reopen — which only publishes the transition. Return the source to the status the trigger qualifies on and the reissue is immediate; return it to an earlier one (a draft, for correction) and it waits for a person to move it forward again.

#### A target another model owns

The target may belong to another model — a project milestone billed into the invoicing module's invoice. That model seeds and classifies the target's nomenclature, and the invoicing module cannot declare the reopen itself: it would have to use the milestone's model, which already uses it. So the reopen is declared on the source's side, and reads the owner's classification:

```yaml
generates:
  - name: invoice-from-milestone
    from: Milestone
    to: SalesInvoice
    uses: sales-invoices
    map: { reference: number, milestone: id }   # milestone: a plain value field of the invoice
    fromStatus: [REACHED]
    sourceStatus: INVOICED
    sourceStatusOnRetire: REACHED               # voiding the invoice returns the milestone
```

::: info Normative
When the target of a create-from belongs to another model, a generator must resolve whether a status retires it from the owner model's `stage` classification of the target's nomenclature, and must reject a `sourceStatusOnRetire` whose owner target carries no `function: EntityStatus` relation or whose owner classifies no seed row `cancelled` or `void`. The reopen must be produced on the side of the source's model, which already depends on the owner; the owner model must not be required to declare anything about it. The source must be moved only after the target's retirement has taken effect: a retirement that is refused must leave the source unchanged. The at-most-once guard of an event-driven create-from over such a target must read the same classification.
:::

Prefer this over [`posts`](/spec/transitions-and-postings#posts-derived-rows-on-an-event) when the result is a document with line items — `posts` emits flat mapped rows and cannot reference the freshly created header. Prefer it over a button plus a [`wait`](/spec/processes#wait-park-the-process-on-a-data-event) step when the step is really waiting for a person to remember to click: an unclicked record parks its process instance indefinitely.
