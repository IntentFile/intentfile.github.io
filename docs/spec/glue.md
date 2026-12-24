---
title: Declarative glue
description: notifications, schedules, integrations, inbound arrivals (webhook, message, file), file imports (CSV, MT940, camt.053), outbound departures, roll-ups, keyed aggregates, settlements, expansions, resolves, generates, transitions, postings and event-driven row posting - declared in the intent, generated as integration code, never hand-written.
---

# Declarative glue

Beyond the model artefacts, the intent declares **glue**: the common integrations and background activities that would otherwise be hand-written code. The abstraction is one line:

> glue = **on** `<event>` **do** `<action>`, with action parameters bound by resolver paths.

Three axes:

- **Event** — an entity `onCreate` / `onUpdate` / `onDelete` (with an optional `when:` guard), a process step reached or completed, a schedule (`cron`), or an inbound arrival (a webhook, a message, a dropped file).
- **Action** — notify (email), call out (HTTP), ingest into an entity, recompute a counter, start a process, create a document.
- **Binding** — the **resolver-path grammar** (`customer.name`, `member.email`): one-hop relation walks off the triggering entity, validated at parse time.

## Glue is generated integration code

Unlike the model generators, each glue activity is generated as an annotated **integration class** against the platform's SDK, placed in the generated events folder. The annotated class *is* the artefact: the runtime synchronises and runs it, it is deterministic and regenerated with the app, and it is replaceable by a hand-written override.

::: warning Event-key gotcha
An event-binding key is `event:`, never `on:` — YAML 1.1 resolves a bare `on` (also `off` / `yes` / `no`) to a boolean, so an `on:` key is silently swallowed. An action key is `do:`.
:::

## The event axis — lifecycle and process-step events

A glue entry that reacts (`notifications`, `integrations`) declares **exactly one** `event:`, on one of three axes:

| Axis | Shape | Fires when |
| --- | --- | --- |
| entity lifecycle | `{ onCreate\|onUpdate\|onDelete: <Entity> }` | a record is created / updated / deleted |
| entity enrichment | `{ onPhase: <Entity>, phase: <name> }` | a listener announces a declared [phase](/spec/entities#phases-a-moment-an-enrichment-announces) of the record |
| process step | `{ onStepReached\|onStepCompleted: { process, step } }` | a running process arrives at that step / has just finished it |

```yaml
processes:
  - name: LoanApproval
    trigger: { onCreate: Loan }
    steps:
      - { name: librarianReview, kind: userTask,    args: { assignee: librarian, next: activate } }
      - { name: activate,        kind: serviceTask, args: { setField: status, value: ACTIVE } }

notifications:
  # "when the review task becomes available, tell the member's branch manager"
  - name: reviewPending
    event: { onStepReached: { process: LoanApproval, step: librarianReview } }
    to: member.branch.managerEmail
    subject: "Loan {id} is waiting for review"
    body: "A librarian must approve it."

integrations:
  # "when the loan has been activated, tell the partner system"
  - name: pushActivation
    event: { onStepCompleted: { process: LoanApproval, step: activate } }
    method: POST
    url: "@config:PARTNER_URL"
```

A step event is an event **about the record the process runs on** — the process's `trigger` entity — so every action parameter resolves exactly as it does for a lifecycle event: the same recipient rule, the same `{placeholder}` interpolation, the same `when:` guard, the same forwarded body. No action needs to know which axis fired it.

::: tip What is rejected at parse
An undeclared process or step; a step that occupies no observable moment (only a `userTask` or a `serviceTask` does — not a decision, a wait or the end); a process with no `trigger`, since there is then no record the event could be about.
:::

An event-driven [create-from](#event-driven-creation-event) binds to the same axis, narrowed by one rule of its own: the process must run **on** its `from:` entity, since the step event is about the record its process runs on and that record is the one the create-from reads.

`onStepReached` fires before the step's own work begins — the moment a task becomes available in the inbox. `onStepCompleted` fires after the step finished **and** after its writes are persisted (a task's edits, a `setField`), so an observer never sees a stale record. Any number of entries may observe the same moment: the record is published once. A branch that jumps back into an observed step re-enters it, so its `onStepReached` observers fire again.

## notifications

Email on an event of the axis above.

```yaml
notifications:
  - name: orderUpdated
    event: { onUpdate: Order }     # one event of the event axis
    to: ops@example.com            # a literal, a direct field, or a one-hop relation.field
    subject: "Order {id} for {customer.name}, total {total}"
    body: "The order changed."
```

`to` and every `{placeholder}` resolve a literal, a direct field, or a one-hop `relation.field` of a to-one relation. `when:` supports a single `field ==|!= literal` guard. Multi-hop paths (`a.b.c`) are rejected with a clear message. Everything below about the shared notify block — `attach: print`, `forEach`, the failure semantics — applies to a `notifications[]` entry too.

## The notify block — and `attach: print`

`to` / `subject` / `body` (+ `channel`) is one reusable **notify block**, not a shape peculiar to `notifications`. The same block is authored at every place an intent can act on a record:

| Where | The record it is about | It sends |
| --- | --- | --- |
| `notifications[]` | the event record | on create / update / delete |
| `schedules[].notify` | each matched row | on every cron tick, per row |
| `transitions[].notify` | the transitioned record | after the status flip commits |
| a `serviceTask`'s `args.notify` | the process's trigger record | when the flow reaches that step |

Add **`attach: print`** and the message carries the record's **own document** — the record rendered through its [print template](/spec/presentation#printable-documents) and attached. This is the declarative form of the most common outbound action a business document has: the invoice to its customer, the payslip to its employee, a reminder that carries the invoice it is about.

The **language** of the message: `language:` fixes it; `languageFrom: <relation>.<field>` reads it per record from a one-hop to-one path of the entity the message is about (mutually exclusive with `language:`). Absent both — or when the resolved value is blank — the first entry of the application's configured language set is used at send time. It selects the print template and the language the attached document's own data is read in, both: see [the language of a render](/spec/data#the-language-of-a-render).

It is also the language the message's own **texts** are written in. The authored `subject`, `body` and `html` are the default-language texts: a generator seeds them in the default-language translation catalog, one entry per notify block, and the catalogs of the other languages translate them as they translate a label. A message goes out with the texts of its language where the catalog has them and the authored ones otherwise, its `{placeholder}`s filled after the translation is chosen, so a translation may move them. One file therefore serves a Bulgarian and an English counterparty alike, each reading the cover and the document in their own language - and the language of the person whose action sends the message plays no part. A block without an attachment may declare `language:` / `languageFrom:` too, for its texts alone, under the same rules. The translatable values a placeholder interpolates are read in that language too: the record's own fields, its relations', a fan-out anchor's and an escalation level's, each in its default-language value where it has no translation - so the Bulgarian counterparty reads the status and the country in Bulgarian, whoever moved the record. Who to mail and a schedule's own work are decided before and read as they were. A message about a record deleted since its event is still sent, with the event's values, and with `attach: recordPrint` every row's message is delivered in the language of the anchor's document.

::: info Normative
A conforming generator MUST read every translatable value a message interpolates - of the record the message is about, its relations, a fan-out's anchor and an escalation level - and the data of its attachment in the language the message is delivered in, never in the language of the person, event or step whose action sends it. A message about a record that no longer exists when it is delivered MUST still be sent, with the values the triggering event carried.
:::

::: info Normative
A generator MUST seed the default-language catalog with every notify block's `subject`, `body` and `html`, keyed per block, and MUST deliver each message in one language: its attachment's where it has one, else the block's `language` / `languageFrom`, else the default language - never the language of the person or event whose action sends it. The texts MUST be the catalog's in that language where the catalog has an entry and the authored ones otherwise, with placeholders resolved after the translation is chosen. `language` / `languageFrom` on a block without `attach` MUST be accepted under the rules that hold with one.
:::

```yaml
    notify:
      to: Customer.email                 # literal / direct field / one-hop relation.field
      subject: "Invoice {number}"        # {field} and {relation.field} interpolation
      body: "Dear {Customer.name}, please find invoice {number} attached."
      attach: print                      # render THIS record's print template and attach it
      language: bg                       # optional FIXED language - of the document and of the texts
      # or per record: languageFrom: Customer.locale  (a one-hop relation.field holding the code)
```

`attach` is `print` — the record the block is about — or, inside a fan-out, [`recordPrint`](#one-document-many-recipients-attach-recordprint). With `print` the entity must be a **document** (a header with a line-items child) — that is the shape a print template exists for. Attaching the print of a plain entity is rejected up front rather than silently sending a message without the document it promised. The attachment comes from the record's own data through the same path the interactive print takes, so a document mailed and a document printed are the same document.

::: tip Failure semantics, per call site
A recipient that resolves to no address is a **no-op** — recorded and skipped, so a record with nobody to notify never stalls a flow. A `transitions[].notify` can never fail its transition: the status flip is the contract and is already applied when the message is attempted, so a delivery failure is recorded and the transition still succeeds. A sending process step, whose whole purpose *is* the message, fails instead — so the platform's own retry applies.
:::

### One look for every message: `mailLayouts`

The messages of one application usually share a look - a header, a card around the content, a footer saying why the recipient gets the mail. That look is declared once, as a named layout with a `{content}` slot for the block's own text, and every notify block takes it:

```yaml
mailLayout: standard                 # the default every notify block takes
mailLayouts:
  - name: standard
    html: |
      <table><tr><td class="header">Acme</td></tr>
      <tr><td>{content}</td></tr>
      <tr><td class="footer">You get this e-mail because you placed a request.</td></tr></table>
    body: |
      {content}

      -- Acme
```

`mailLayouts` is a top-level list. A notify block names a layout with `layout: <name>`; without the key it takes the top-level `mailLayout` default, and `layout: none` keeps it out of that default. The block's `html` goes in the layout's `html` slot and its `body` in the layout's `body` slot; `subject` is never wrapped.

::: info Normative
A layout has a `name` and at least one of `html` and `body`; each of them MUST be a non-blank string carrying `{content}` exactly once. A layout without either, a duplicate name, the name `none`, and a key other than `name`, `html` and `body` MUST be rejected, as MUST a `layout` or a `mailLayout` naming no declared layout.

The message of a block that takes a layout is the layout's `html` with `{content}` replaced by the block's `html`, and the layout's `body` with `{content}` replaced by the block's `body`. A part the block does not declare MUST stay absent - a layout MUST NOT give a block an `html` form it did not write - and a part the layout does not declare is the block's as written. The wrapped text is the message's text for every rule of the block: its placeholders, the layout's own included, resolve and are escaped exactly as the block's, and it is what is translated. A model declaring no `mailLayouts` MUST generate as before.
:::

### Links back to the application: `{recordUrl}`, `{inboxUrl}`, `{appUrl}`

A notification that cannot be acted on is a notification that gets ignored. "You have an approval waiting" is only useful if it carries the way back to the record, so `subject` and `body` accept three reserved link placeholders alongside the field ones:

| Placeholder | Resolves to |
| --- | --- |
| `{recordUrl}` | the record the message is about, opened in the application |
| `{inboxUrl}` | the recipient's task inbox |
| `{appUrl}` | the application's external base URL — the origin only |
| `{shareUrl}` | a new [share link](/spec/entities#share-an-issued-document-through-a-link) to the issued copy of the record the message is about — `body` and `html` only |

```yaml
    notify:
      to: Approver.email
      subject: "Approval needed: invoice {number}"
      body: "Open it here: {recordUrl}\nEverything waiting on you: {inboxUrl}"
```

All four names are reserved at every notify call site, so an entity field of the same name never shadows them. `{recordUrl}` and `{inboxUrl}` are resolved to a complete address — **an intent never spells a route**. `{appUrl}` yields the origin alone; reach for it only for an address the other two cannot express, and append the rest as authored text.

::: info Why the intent never writes the path
The routes belong to whatever renders the application. An intent that named one would encode a layout it does not own — correct only until that layout changes, and silently wrong afterwards. `{recordUrl}` states the destination; the implementation states the address.
:::

Inside a [`forEach`](#one-message-per-related-row-foreach) fan-out `{recordUrl}` links the ROW, like every other bare path in the block — the row is what that message is about.

#### A share link in the message: `{shareUrl}`

`{shareUrl}` is for the reader without an account: the customer a document is mailed to receives a link that opens its issued copy, where `{recordUrl}` would ask them to sign in. The link is created when the message is sent, under the rules of a link a user creates — the record in the `share: when` state, its copy stored, the declared `expiresAfterDays` — and is listed on the record, as created by the application, with the links users created.

```yaml
      - { name: mint, kind: serviceTask, args: { delegate: SalesInvoiceSnapshotGenerator, next: mail } }
      - name: mail
        kind: serviceTask
        args:
          notify:
            to: Customer.email
            subject: "Invoice {number}"
            body: "Read it online: {shareUrl}"
            outcome: mailOutcome
          next: end
```

Bind the block to a step after the one that mints the copy, or to a transition that follows it: before the copy exists no link can be made, and the message is not sent. A message that is not sent leaves no live link behind: the link created for it is revoked, so a retried block never accumulates links that nobody received.

::: info Normative
`{shareUrl}` MUST be refused at parse time on a notify block whose record's entity declares no `share:`, in a `subject`, inside a `forEach`, and on a `schedules[].notify` whose source is cross-model. When the message is sent, after its recipient is resolved, the implementation MUST create one share link to the record's issued copy under the rules a user's link is created under — the `when` state, a stored copy, the tenant's switch and its cap, the declared `expiresAfterDays` — record the application as its creator with the sending block named, and put the link's absolute URL, built on the configured external address of the application, in its place. When no link can be created the message MUST NOT be sent, and the failure MUST follow the block's delivery contract — `outcome:` and `onNotifyFailed` as for a failed delivery. A message with nobody to send to MUST NOT create a link. When a link was created for a message that is then not sent — its delivery fails, or building the message after the link was created fails — the implementation MUST revoke that link, recording the application as revoking it with the sending block named. A link whose message was delivered MUST NOT be revoked for a failure after the delivery. An implementation MUST NOT log the URL.
:::

### A line that depends on the record: `{#if}`

A message often has a sentence that applies only sometimes - the reason of a decline, a note that may be empty, a sentence for one status. A notify text says so with a block:

```yaml
    notify:
      to: requestedBy
      subject: "Request {number}{#if urgent} (urgent){/if}"
      body: |
        Your request {number} was declined.
        {#if declineReason}Reason: {declineReason}{/if}
        {#if Status == APPROVED}It is on its way.{/if}
```

The condition is a path a placeholder of the block may read, which holds when its value is set, or the one comparison an `event.when` guard takes. A block alone on its line takes the line with it when it is left out. There is no `else`: the other case is a second block with the negated condition.

::: info Normative
A `subject`, `body` or `html` MAY contain blocks `{#if <condition>}...{/if}`. A block MUST be closed, MUST NOT contain another block, and `#if` MUST be its only directive; a text breaking any of these MUST be rejected at parse time. The condition MUST be either a path that a `{placeholder}` of the same block may read - which holds when its value is set: not null, a text that is not blank, a boolean that is `true` - or one comparison `<Property> ==|!= <literal>` over a property of the record itself, validated and typed as an `event.when` term is, a seeded relation's row named by its `name` as a status is; a condition that does not resolve MUST be rejected at parse time.
:::

::: info Normative
An implementation MUST keep a block's content when its condition holds and MUST leave it out otherwise; a block that is the only content of its line MUST take that line, line end included, with it when left out. The blocks MUST be decided before any value is interpolated, so that an interpolated value cannot open or close a block. A translation of the text MUST keep each condition as authored. A `{placeholder}` whose value is empty - no value, or a relation that is not set - MUST be interpolated as the empty string, in every part of the message.
:::

### One message per related row: `forEach`

Some sends are per-row rather than per-record — a payroll run mails every payslip to its own employee. `forEach:` names a related entity and the block sends one message per row of it; every path (recipient, placeholders, `attach`) then resolves against the **row**.

```yaml
    notify:
      forEach: Payslip                              # rows whose to-one FK points at this record
      to: Employee.email                            # the ROW's employee
      subject: "Payslip {PayrollRun.month}"         # one hop from the ROW
      body: "Dear {Employee.name}, net pay {net}."  # the ROW's own field
      attach: print                                 # the ROW's own document
```

The named entity must have exactly **one** to-one relation back to the record: none means the rows are unrelated, several make the intended set ambiguous, and both are rejected rather than mailing a silently wrong set of recipients.

A fan-out is authored on a `transitions[].notify` or a `serviceTask`'s `args.notify`. A `schedules[].notify` already runs once per matched row and a `notifications[]` entry is about the event record, so a `forEach` on either is rejected rather than ignored — an accepted declaration that changes nothing sends a different message than the one that was written down.

### One document, many recipients: `attach: recordPrint`

The mirror shape: the related rows are only the **recipient list**, and the document belongs to the record they hang off — a request for quotation mailed to each invited supplier, an agenda mailed to each participant. `attach: print` cannot express it (it renders the row, which is nobody's document); `attach: recordPrint` renders the fan-out's **anchor record** — the record the block is about — once, for everybody.

```yaml
    notify:
      forEach: InvitedSupplier                      # the rows: the recipient list
      to: Supplier.email                            # the ROW's supplier - the rows ARE the recipients
      subject: "RFQ {record.number}"                # {record.<field>} = the ANCHOR RECORD's field
      body: "Dear {Supplier.name}, please quote by {record.deadline}."   # bare = the ROW
      attach: recordPrint                           # the RECORD's document, rendered once
```

`recordPrint` is only meaningful inside a fan-out and is rejected without one — outside a fan-out `attach: print` already renders that very record. It is the **anchor** that must be a document (the row need not be), and `language` / `languageFrom` then select the anchor's render language, read off the anchor: there is exactly one render for the whole fan-out, and the same result is attached to every message - each of which is written in that language too.

::: info Which record a path reads is written down, never inferred
Inside a fan-out a **bare** path — the recipient, `{field}`, `{Relation.field}` — resolves against the **ROW**, and the reserved prefix `record.` is the only way to address the anchor: `{record.<field>}` names one field of it, and a longer path is rejected. The recipient can never be record-scoped: the rows *are* the recipients, so a record-scoped address would send the same message to the same address once per row. `record.` outside a fan-out is rejected too, since there every bare path already resolves against the record. Nothing in a rendered message would reveal that the wrong record had been read — so the scope is authored, not guessed.
:::

::: warning A fan-out never fails its activity
It is fail-soft per row at every call site, including the ones that otherwise fail: a row with no recipient is skipped, a delivery failure is recorded, and the activity completes with a per-row summary. Retrying would resend to every recipient already served — a partial fan-out cannot be made idempotent, so the summary is the report.
:::

A sending `serviceTask` stands alone: `notify` cannot be combined with another action (`setField`, `setRelationField`, `call`, `delegate`) on the same step — give the send its own step and route to it.

```yaml
processes:
  - name: InvoiceIssue
    trigger: { onCreate: Invoice }
    steps:
      - { name: issue, kind: userTask, args: { assignee: issuer, setRelationField: Status, value: 3, next: mailIt } }
      - name: mailIt
        kind: serviceTask
        args:
          notify: { to: Customer.email, subject: "Invoice {number}", body: "Attached.", attach: print }
          next: end
      - { name: end, kind: end }
```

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

## integrations — outbound HTTP

Tell another system on an event.

```yaml
integrations:
  - { name: pushNewOrder, event: { onCreate: Order }, method: POST, url: "@config:WAREHOUSE_URL" }
```

The `@config:KEY` sugar resolves to a configuration lookup, so endpoints and secrets stay out of the source.

### payload — the declared envelope

Without a `payload`, the request body is the record as stored. That is only right when the receiver accepts the entity, and it has a cost even then: every column becomes part of a public contract, so adding a field silently changes what the outside world receives. A real integration contract is usually an *envelope* — a type, a version, an idempotency key, a timestamp, an identifier of the sender — which no arrangement of entity columns can produce.

`payload` declares that envelope, key by key:

```yaml
integrations:
  - name: requestUserAssignment
    event: { onCreate: UserInvitation }
    method: POST
    url: "@config:ASSIGNMENT_URL"
    payload:
      type: "user.assignment.requested"     # literal
      version: 1
      messageId: "{uuid}"                   # minted per message
      tenantId: "{tenant}"                  # execution context
      appId: "@config:APP_ID"               # configuration
      email: email                          # a field of the record
      role: role.name                       # one hop off a to-one relation
      requestedAt: "{now}"
```

The value forms are the ones [`notify`](#notifications) already resolves, deliberately borrowed rather than invented: a **literal**, a **direct field**, or a **one-hop `relation.field`** of a to-one relation, which the generated sender reads from the related record it loads once. `@config:KEY` reads the configuration, as it does in `url`.

The **context tokens** are a closed set of four:

| token | value |
|---|---|
| `{uuid}` | a fresh identifier, minted per message — the idempotency key a receiver deduplicates on |
| `{now}` | the send time, as an ISO-8601 instant |
| `{tenant}` | the tenant the send runs for |
| `{user}` | the user behind the change that raised the event |

::: info Normative
A `payload` value MUST be one whole value in one of the declared forms. Interpolated text (`"Order {id} placed"`), a nested object and a list are NOT payload values and MUST be reported as authoring errors — a payload is a contract, not a template.

A path MUST resolve at most one hop; `a.b.c` MUST be rejected.

An unknown context token MUST be an authoring error, never an empty value in a sent message.

A `payload` MUST be rejected on a method that carries no request body.

Keys MUST be sent in the order they were declared.

A bare word that names no field and no to-one relation of the record is a **literal** — the only way to carry a one-word constant. A value braced as `"{name}"` is a reference and MUST resolve.
:::

Three value forms and four tokens is the cap, and the cap is the point: it expresses a frozen contract without the construct becoming a transformation language. A payload that needs more than this is an algorithm, and belongs in a hand-written handler — the honest hand-off.

## inbound — arrivals from outside

Another system tells us — a JSON record shaped like the entity, ingested into it. What differs between the three forms is only **where the record arrives**; the action is the same `create`.

```yaml
inbound:
  # HTTP — an endpoint the other system posts to
  - { name: leadHook,  path: /webhooks/lead, create: Lead }
  # message — every record arriving on a queue (point-to-point) or a topic (broadcast)
  - { name: leadQueue, source: { queue: leads.inbound }, create: Lead }
  - { name: leadFeed,  source: { topic: crm.leads }, create: Lead }
  # file — every file dropped into a folder, polled on the cron
  - { name: leadDrop,  source: { folder: /data/inbox/leads, cron: "0 */5 * * * ?" }, create: Lead }
```

An entry declares **exactly one arrival**: a `path`, or a `source` naming exactly one of `queue` / `topic` / `folder` — both, neither, or two channels is an error. Whichever it is, the record is saved through the entity's **ordinary write path**, so validations, translations and the create event behave exactly as for any other write: the arrival is a transport, not a second data path.

::: warning A folder is polled, not watched
That is why a `folder` source requires its `cron` (and why a `cron` is an error on the others). A file holds one record or an array of them, is not read while it is still being written, and leaves the drop folder once read — ingested and rejected files kept apart — so nothing is ingested twice and a rejection stays inspectable.
:::

On a deployment shared by tenants, a dropped file belongs to one of them: the poll runs once per tenant and each tenant reads only its own folder - the default tenant the declared folder, every other tenant `tenants/<tenant id>` under it - so a file is ingested into exactly one tenant. A tenant id that cannot name a single folder reads nothing, and is reported.

Conversation-shaped transports — acknowledgements, retries with backoff, certificates — stay [beyond the boundary](/spec/#the-scope-boundary): they have state and failure semantics no one-line declaration should pretend to carry.

### Reading an arrival as an envelope — `accept` / `map`

An arrival may declare how its payload is **read**. Without these keys the payload is the record; with them it is an envelope, which is what an integration contract normally is.

```yaml
inbound:
  - name: orders
    source: { queue: orders }
    accept: { type: order.placed, version: 1 }   # anything else: acknowledged and ignored
    create: Order
    map:
      orderNumber: orderNumber                    # property <- envelope key
      customer:    { lookup: Customer, by: code, from: customerCode }   # business key -> relation
```

`accept` gates the arrival on the envelope keys it names. `map` fills a property of `create` from an envelope key, or — given `{ lookup, by, from }` — from the record of another entity that a **business key** identifies: the envelope carries a name, the entity stores a reference.

::: info Normative
`accept` and `map` are independent, both optional, and both valid on every arrival — they describe the payload, not the transport. An arrival declaring neither behaves exactly as one specified before them.

A message matching every key of `accept` is ingested. A message that does not match MUST be acknowledged and ignored, with a diagnostic; it MUST NOT be failed, since redelivery cannot change the outcome. `accept` values are scalars.

Each key of `map` MUST name a field or a to-one relation of `create`, or — as a collection, below — a one-to-many relation of `create` whose target is a composition child of it; the entity's key MUST NOT be mapped, being assigned on creation. A value is an envelope key, or a lookup declaring exactly `lookup`, `by` and `from`. A lookup MUST fill a to-one relation, `lookup` MUST name that relation's target, and `by` MUST name a field of the target that identifies at most one record — a field declared unique, or the target's key — and one that a business key can travel as, namely text or an integer. A generator MUST refuse a `by` that does not, rather than resolve a lookup that could match several records.

A lookup matching exactly one record fills the relation. A lookup matching none MUST reject the arrival, reporting the unresolved value; it MUST NOT store the record with the relation unset. A key declared with no value at all — in either block — MUST be reported as an authoring error rather than read as an empty one.

A mapped record MUST be saved through the entity's ordinary write path, exactly as an unmapped one is: mapping changes what the record is built from, never how it is stored.
:::

#### An envelope array as composition children — collections

An envelope often carries a set: an order with its lines, a request with the items it applies to. A `map` key naming a one-to-many relation of `create` whose target is a composition child takes a **collection**, and the array becomes the master's children — one child per element, stored with the master as one unit.

```yaml
inbound:
  - name: orders
    source: { queue: orders }
    create: Order
    map:
      orderNumber: orderNumber
      lines:
        from: lines
        max: 100
        map:
          quantity: qty
          product:  { lookup: Product, by: sku, from: sku }
      tags: { from: tags, map: { label: "." } }
```

`from` names the envelope key holding the array, `map` fills one child from one element, and `"."` is the element itself, for an array of plain values.

::: info Normative
A collection declares exactly `from` and `map`, and optionally `max`. Its key MUST name a one-to-many relation of `create` whose target is a composition child of `create`, declared in the same model; at most one collection of an arrival fills a given child entity. `from` names an envelope key and MUST NOT be `"."`. `max`, when declared, is a whole number from 1 to 10 000.

Each key of the collection's `map` MUST name a field or a to-one relation of the child, and MUST NOT name the child's key or its back-reference to the master, which is filled from the master the arrival creates. A value is an element key, `"."` — the element itself — or a lookup as above, whose `from` is an element key or `"."`. A collection MUST NOT combine `"."` with element keys, and MUST NOT contain a collection.

Every element MUST be resolved before anything of the arrival is stored. The arrival MUST be rejected, with a diagnostic naming the collection and the element's position, when the key holds anything but an array, when an element is null or not of the declared shape (an object for element keys, a plain value for `"."`), when the array holds more than `max` elements, when an element lacks the key a lookup reads, or when an element lookup matches no record. A rejected arrival stores nothing.

An absent or empty array creates no children. Elements are kept as sent: the construct removes no duplicate and promises no order.

The master and its children MUST be stored as one atomic unit, each through its entity's ordinary write path: either every one of them is stored or none is, and a reaction to the master's creation MUST observe all of its children. A child the store refuses fails the whole arrival.
:::

## imports — a file uploaded into rows

`inbound` takes a record another system sends. `imports` takes a **file** a person brings — a bank statement, a price list, another system's export — and makes each of its records a row of an entity. Three formats are defined: delimited text (`csv`) read by declared locale rules, the SWIFT customer statement `mt940`, and the ISO 20022 bank-to-customer statement `camt053`.

```yaml
imports:
  - name: bankCsv
    into: StatementLine            # the entity whose rows the file becomes
    format: csv                    # csv | mt940 | camt053
    encoding: windows-1251         # csv / mt940; default UTF-8 (camt053 declares its own)
    csv:                           # csv only; every key optional
      separator: ";"               # default ","
      decimal: ","                 # default "."
      grouping: "."                # default none
      dateFormat: dd.MM.yyyy       # default yyyy-MM-dd
      skipLines: 1                 # lines before the header
    map:                           # <entity field>: <source>
      statementId: _file           # the file's name
      lineNumber:  _line           # the record's position in the file
      bookedOn:    Date            # a header column
      amount:      Amount
    duplicateKey: [statementId, lineNumber]
  - name: swift
    into: StatementLine
    format: mt940
    map: { statementId: statementId, lineNumber: lineNumber, bookedOn: valueDate, amount: amount }
    duplicateKey: [statementId, lineNumber]
```

A `csv` source is a header column, or a 1-based column position under `csv: { header: false }`. An `mt940` or `camt053` file is read into one record per statement line, and both formats share one vocabulary: `statementId`, `sequence`, `account`, `currency`, `lineNumber` (counted from 1 in each statement), `valueDate`, `bookingDate`, `mark` (`C` / `D`), `amount` (signed — a debit is negative), `transactionType`, `reference`, `bankReference` and `details`; `mt940` adds `supplementary`, `camt053` adds `counterpartyName` and `counterpartyAccount`. `_line` and `_file` are sources of every format.

An import offers an **upload** to the users who may write the entity's rows, and an operation a scheduled job can call with a file it fetched itself. Its semantics:

- **Whole or nothing.** Every record is read and converted, and the `duplicateKey` checked against the rows already imported and against the file's other records, before any row is written — and then all of them are written in one transaction. An unreadable value rejects the file; a repeated key refuses it as a duplicate; either way nothing is written, so importing the same statement twice is harmless.
- **Strict reading.** Bytes that are not valid in the declared encoding reject the file rather than being replaced, and a number using a separator the rules do not declare rejects it rather than being guessed.
- **A ledger.** Every attempt — imported, duplicate or rejected — is recorded against the entity: the file's name and checksum, the number of records written, the outcome and its reason, who and when.
- **Every refusal is in the reader's language.** A file that cannot be read, a record or a value of it that cannot be read, and a duplicate are each refused with a sentence in the language of the request, the translation key and its parameters beside the text — first that nothing was written, then why, in words the person can act on: the record named by its position in the file, a column by its name, the value as the file holds it, a duplicate's key fields by their translated labels. A failure's own technical text never reaches the sentence.
- **A hook after the import.** Rules that act on the imported rows — matching statement lines to open invoices — are logic, not intent: a conforming generator offers an extension point called with the rows once they are committed, whose failure does not undo the import.

An import fills **fields only**: its target is an entity of the same model that is not a composition child and has no required to-one relation; `map` names fields (never the generated primary key) and covers every required field without a default; `duplicateKey` lists mapped fields. Each of these is an error at generation, not at the first upload.

## outbound — departures on a queue or a topic

The mirror of `inbound`: the application **raises a business event** for something outside it, on a message channel rather than over HTTP.

```yaml
outbound:
  # the record's own representation, on a queue — one consumer takes each message
  - { name: publishOrder, event: { onCreate: Order }, to: { queue: "orders.outbound" } }

  # a declared envelope, on a topic — every subscriber receives it
  - name: announceActivation
    event: { onUpdate: Order, when: "channel != internal" }
    to: { topic: "order-activations" }
    payload:
      type: "order.activated"
      version: 1
      messageId: "{uuid}"
      tenantId: "{tenant}"
      reference: number
      customer: customer.name
```

`to:` names the channel; `payload:` is the same [declared envelope](#payload-the-declared-envelope) an integration sends, and without it the body is the record as stored — exactly what an integration forwards today.

Use `integrations` when you are calling another system's API and want its answer; use `outbound` when you are announcing that something happened and nobody answers. The two are separate constructs rather than one with a transport switch precisely because their failure semantics differ: a failed call is a failed call, a failed announcement is a missed announcement.

::: info Normative
An entry MUST declare **exactly one** of `queue` / `topic`. Two channels are two departures wearing one name; none is a promise with nowhere to land — both MUST be reported as authoring errors, mirroring the arrival rule.

A departure binds to the same event axis as every other reacting block, and takes the same `when:` guard.

The message MUST be published **after** the write that raised the event is persisted, and MUST NOT be transactional with it: a failure MUST be recorded and MUST NOT fail that write.

Ordering, exactly-once delivery and an outbox are NOT promised. A conforming implementation MUST state this rather than leave an author to assume otherwise — an author who believes there is an outbox writes a different application than one who knows there is none.

An implementation MUST NOT add fields to a declared payload that the author did not name: the point of declaring the envelope is that adding a column does not change what leaves.
:::

A destination name in the model is a name the *application* owns. Whether two separate deployments sharing one broker can meet on it is a property of the implementation's isolation between tenants, not of the format — so an implementation that renames destinations per tenant MUST document how an author declares a destination that **is a contract with someone else**, or a departure quietly means less than it reads.

Conversation-shaped transports — acknowledgement protocols, request-reply correlation, backoff policy — stay [beyond the boundary](/spec/#the-scope-boundary), as they are for an integration.

## exports — a file in an exacting format over a query

Every statutory filing an application must produce — a VAT ledger, a payroll declaration, an annual return — and every feed into a third-party ledger is the same shape: **a file in an exacting format over a query**. `exports` declares one, so a format is data rather than a hand-written writer per format per country.

```yaml
entities:
  - name: ExportRun                # the run ledger: declared with no fields of its own

exports:
  - name: VatPurchaseLedger
    source: PurchaseInvoice        # an entity, or a report of the same model
    format: fixedWidth             # fixedWidth | delimited | xml
    encoding: windows-1251         # UTF-8 when omitted
    ledger: ExportRun
    fileName: "VAT-{fromDate}.txt"
    orderBy: [documentDate, number]
    parameters:
      - { name: fromDate, field: documentDate, op: ge, required: true }
      - { name: toDate,   field: documentDate, op: le }
    records:
      - type: header               # once, before the rows
        fields:
          - { literal: 'H', width: 1 }
          - { param: fromDate, width: 8, pattern: ddMMyyyy }
      - type: line                 # once per row
        fields:
          - { from: supplier.vatNumber, width: 15 }
          - { from: documentDate, width: 8, pattern: ddMMyyyy }
          - { from: taxBase, width: 15, scale: 2, align: right, pad: '0' }
      - type: trailer              # once, after the rows
        fields:
          - { literal: 'TOTAL', width: 5 }
          - { from: count(), width: 6, align: right, pad: '0' }
          - { from: sum(taxBase), width: 15, scale: 2, align: right }
```

A field takes its value from exactly one of `from:` — a field of the source, a one-hop `relation.field`, or a total over the rows, `sum(x)` / `count()` — `literal:` or `param:`, and says how it is written: a decimal `scale` (with a `decimalSeparator`, empty for an implied point), a date `pattern`, and for a positional file its `width`, `align`, `pad` and whether a longer value is `truncate`d. A delimited file takes a `delimiter`, a `quote` and `quoting: minimal | all`; an XML document a `root`, an `element` per record and a `name` (or `attribute: true`) per field.

A delimited field may decide its own quoting with `quote: true` (every present value quoted) or `quote: false` (quoted only when it must be), whatever the export's `quoting` says. One record can then carry text in quotes and numbers bare, as an authority's file often requires. A quote character inside a quoted value is doubled. A positional or delimited export may also declare `endOfFile:`, text written once after the last record's line ending, such as the CTRL+Z an authority's file must end with (`endOfFile: "\x1A"`, a YAML escape in double quotes).

Over a **report**, a field names one of the report's declared dimensions or measures exactly as the report declares it, a total over a measure is a sum of it (`sum(sum(taxBase))`), and a parameter names one of the report's own parameters. Over an **entity**, a parameter filters a field by `op` (`eq` `ne` `gt` `ge` `lt` `le`), and `orderBy` fixes the order of the rows.

An export is offered two ways — as a **download** that answers the file, and as a function a scheduled job or extension code calls — and **every run is recorded on the ledger**: which export, its parameters, the stored file, a checksum of it, how many rows it wrote, who ran it and when, and how it ended.

::: info Normative
Every reference an export makes — a field, a hop, a report column, a parameter, a `fileName` token, the ledger — MUST be resolved when the model is read, and an unresolvable one MUST be reported as an authoring error. A header or a trailer is written once, so a field of one MUST NOT read a row value; it reads literals, parameters and totals.

Nothing is written approximately. A value wider than its positional field (unless the field truncates), a character the declared encoding cannot represent, or one the format does not allow MUST fail the run rather than be replaced, shifted or dropped — a filing with a silently substituted character is rejected by its recipient long after the run reported success.

A run that fails MUST be recorded on the ledger with its reason, and its file MUST NOT remain stored; it is answered as a conflict (409 over HTTP): the data refuses the run, and its owner can fix the data and run it again. A run refused for a missing or unreadable parameter fails before anything is produced and records nothing.

Every refusal of an export — a missing or unreadable parameter, a run that fails — MUST be a sentence in the language of the request, naming the record by its position in the file and the field by its name, and MUST NOT carry a failure's own technical text. The ledger records the reason as that request read it.

The rows of an entity source MUST be written in a deterministic order: the declared `orderBy`, or the primary key.

An export's rows, and every value it reads through a relation, MUST be read without a translation unless the export declares `languages:`, whoever or whatever runs it. A run of an export declaring `languages:` MUST be written in the language it names — the first declared when it names none — and never in the language of whoever runs it; a language outside the list MUST be refused before anything runs and record nothing.

A field's `quote` MUST override the export's `quoting` for that field. Under `quote: false`, a value holding the delimiter, the quote character, a carriage return or a line feed MUST still be quoted. A quote character inside a quoted value MUST be doubled, and an absent value MUST be written empty. `endOfFile` MUST be written exactly once, after the line ending of the last record, including when no record was written. It MUST NOT be quoted, MUST NOT be followed by a line ending, and MUST be in the export's encoding, which the run's checksum covers. `quote` outside a delimited export, `quote: true` where the export's `quote` is empty, and an `endOfFile` that is empty, declared on an XML export, or not representable in the encoding MUST be rejected as authoring errors.
:::

**The file's language is the export's.** A file for another system is a contract, so a `multilingual` source is written in its base values, whoever runs the export — a person working in another language, a scheduled job or extension code. `languages: [bg, en]`, each one of the model's `languages:`, lets a run choose: the download's `language` query parameter or the `language` argument of the function, the first by default. The ledger records each run's language, and `fileName:` may carry `{language}`. Declared on an export that writes nothing translated, `languages:` is an authoring error — every language would write the same file. One run writes one file in one language.

Who may run an export is an ordinary [permission](/spec/surfaces#permissions) on its name, read access being the right to obtain the file.

The **signed submission** of the file to an authority — a qualified signature, the upload, the receipt recorded on the run, the correction file a re-export of a filed period produces — is the construct's planned second step and is not part of it yet. Structures beyond header, line and trailer records — nested hierarchies, several row sets in one file, validation against a schema — stay outside it for now.

## rollups — denormalised parent totals

```yaml
rollups:
  - { name: memberLoanCount, entity: Loan, via: member, field: loanCount }        # count
  - { name: invoicePaid, entity: Allocation, via: SalesInvoice, field: paid,      # sum + balance + status
      op: sum, of: amount, capacity: total, balance: balance,
      status: Status, statusWhenFull: 7, statusWhenPartial: 6 }
```

A count roll-up keeps a counter on a parent current as its children change. With `op: sum` the roll-up keeps `field` equal to the sum of the children's `of` field, can maintain a `balance` (= `capacity - sum`), and can drive a `status` relation: `statusWhenFull` once the sum reaches the capacity, `statusWhenPartial` while it is positive but below it - and, when the sum returns to zero, back to the status the roll-up displaced. The first move into one of the roll-up's two statuses records the status the parent held until then; a sum back at zero restores it, so a document whose only allocation is deleted, amended to zero or moved to another parent returns to where the allocation found it - not to a declared constant, which is wrong for every document that entered from another status. Only a status the roll-up itself set is relinquished; a status set by hand (a void, a cancellation) is never touched. A parent that already held `statusWhenPartial` when the sum first moved (an asset whose initial ACTIVE is the partial seed) displaced nothing, so with both seeds declared a sum back at zero moves `statusWhenFull` to `statusWhenPartial` - a full status never outlives its sum. Either seed may be left out: naming only `statusWhenFull` (an asset fully depreciated) makes the roll-up own just the full band, naming only `statusWhenPartial` just the partial one, and a sum outside the named band gives the status back as a zero sum does; naming neither is an authoring error. Sum roll-ups **compose transitively** across a multi-level composition (a leaf edit updates the mid total, then the top total); recomputation stops when values stop changing.

The summed field and the parent's columns may be counts as well as amounts - seats booked against a session's seat count, hours against an hour budget: `of`, `field`, `capacity` and `balance` may each be `integer`, `long` or decimal, in any combination, and the total, the balance, the capacity check and its refusal placeholders behave the same on all of them. A total is written in its column's type and compared with the stored value in that type, so a recompute that changes nothing writes nothing.

Roll-ups are recompute-on-event (self-healing), so they are **eventually consistent, not transactionally exact** under heavy concurrency. The capacity check is the exception: it is decided against the children committed together with the write it judges, so two child writes that each fit alone but not together never both commit (a check gated on a child status is not covered).

Every roll-up recomputes on the child's **create, update and delete**, whatever its `op` reduces the children to - the event set belongs to the construct, not to the aggregation. The update pass is what a plain counter needs most: a child changes parents by an ordinary edit of its own parent relation. Moving a child to another parent - an edit of its `via` relation and nothing else - leaves BOTH parents right: the parent that received the child recomputes, and so does the parent it left, which does not go on counting a child that is no longer its own. That holds however the relation was written, including by a process step's field setter or a task form, which write one column and raise no ordinary change event.

The capacity check holds for the child that LEAVES a parent as well as for the one that enters it. A cash desk whose opening of 100 funds payments through a receipt of 50 (an outflow of -50) has paid out 140 of 100 the moment that receipt is deleted or moved to another desk - the very effect lowering the receipt to 0 is refused for. Only a removal that moves the sum towards the ceiling is refused: a negative amount taken out. Taking a payment out lowers the sum and always goes through, and a child deleted together with its parent is never refused, since the whole set goes with it.

::: info Normative
A capacity check not gated by `guardAt:` MUST also hold for a child that leaves its parent - deleted, deleted together with a record that owns it, or moved to another parent: when the child counts in that parent, its amount is negative and the sum of the children left exceeds the capacity, the delete or the move MUST be refused with the refusal the check defines - `{sum}` the total with the child, `{requested}` what taking it out adds - decided together with the removal, and MUST write nothing. A child whose amount is zero or positive MUST NOT be refused for leaving, nor a child deleted together with its parent. A check gated by `guardAt:` is not evaluated on a removal.
:::

The parent may be owned by **another model**. When the roll-up's `via` relation is a cross-model reference, the child stays local - it owns the event that drives the recompute - while the parent's coordinates come from the owner's model, so a time-tracking model can maintain an `actualHours` total on a project the projects model owns. The referenced model must be declared in `uses`, and the parent's `field`, `capacity` and `balance` are validated against the owner's model at generation time; an unresolvable roll-up is reported rather than dropped silently.

`capacity` and `balance` work on a cross-model parent, overdraw check included: the capacity is read off the parent, the balance is written alongside the sum, and the check that refuses a child row overdrawing the parent belongs to the child, which is local on this direction. That is what lets both sides of an n:m allocation be guarded from the module that owns the link rows - an invoice cannot be paid past its payable, and the payment it is paid from cannot be applied past its amount. A `balance` declared without a `capacity` is refused (the balance is `capacity - sum`). Only `status` stays local-only: it moves the parent through the owner's own status values.

A child amount that fits its own column can still take its parent's total past the bound of the parent's column. The child is refused before anything is stored, whichever way the total is kept, and the refusal names the field the way the reader sees it.

::: info Normative
A child write whose parent total would exceed the bound of the parent's column MUST be refused with a validation outcome (400 where the surface is HTTP) naming the field by its label in the language of the refused request, the value it would become and the largest value the column holds - not by the entity's or the field's identifier - and MUST store nothing: a document item and its master's recalculated totals are one unit of work, and a `sum` roll-up onto a local parent is pre-checked on the child's write, `where` applied and the incoming row counted. A cross-model parent is not pre-checked.
:::

### Which children count — `where:`

`where:` is a list of `{ field, op, value }` terms over the child's own properties, `eq` or `ne`, their AND; only the children that satisfy it are reduced. A term whose `value` is `null` tests whether the property has a value at all - the one test that selects the children where it has none, since every other comparison leaves an empty property out. A posted-entry count that must leave out a reversal and the entry it reversed reads:

```yaml
rollups:
  - { name: postedEntries, entity: JournalEntry, via: CustomerPayment, field: postedEntries,
      where: [ { field: Status,     op: eq, value: POSTED },
               { field: Storno,     op: eq, value: null },
               { field: ReversedBy, op: eq, value: null } ] }
```

::: info Normative
A `where:` term with `value: null` MUST hold exactly when the property has no value under `op: eq`, and exactly when it has one under `op: ne`, on a field and on a to-one relation alike, and MUST NOT be reported as an authoring error. A roll-up MUST apply it the same way to the children it reduces and to a row its capacity check tests. `null` MUST NOT be read as a string literal or as a status name. A schedule's `where` and a create-from's `items: where` read a `null` value under `eq` / `ne` the same way.
:::

### The newest file, and the columns a child carries

With `op: latest` the roll-up keeps `field` equal to the `of` value of the child with the greatest `by` - a date or timestamp of the child - and has no value when the parent has no children.

A roll-up reads the columns its child carries as well as those the child declares: a `function: Attachment` or `function: Snapshot` child's `FileName`, `ContentType`, `FileSize`, `StoragePath` and `Uuid` (and a snapshot's `Version`), and the `CreatedAt`, `CreatedBy`, `UpdatedAt` and `UpdatedBy` of a file child or an `audit: true` entity. The newest upload mirrored onto its parent, one hop from every document that names the company:

```yaml
rollups:
  - { name: latestLogo, entity: CompanyLogo, via: Company, field: logo,
      op: latest, of: StoragePath, by: CreatedAt }
```

::: info Normative
A roll-up's `of`, `by` and `where` MUST accept, matched case-insensitively, the columns its child carries: on a `function: Attachment` or `function: Snapshot` child `FileName`, `ContentType`, `FileSize`, `StoragePath`, `Uuid` and the four audit columns, on a snapshot also `Version`, and on an `audit: true` entity the four audit columns. They MUST be typed as `FileSize` a whole number, `CreatedAt` / `UpdatedAt` timestamps, `Version` an integer and the others text, and every type rule of the roll-up MUST apply to them. On any other child they MUST be reported as authoring errors. With `op: latest`, `of` and `by` are required, `by` MUST be a date or timestamp, `field` MUST have the type of `of`, and a parent with no children MUST have no value in `field`.
:::

## aggregates — keyed cross-entity totals

A running total over one entity's rows, grouped by one or more of its to-one relations and materialised into a **separate entity** keyed by the same relations:

```yaml
aggregates:
  - name: onHand
    of: StockMovement           # the source rows
    op: sum                     # sum (default) | count
    sum: quantity               # the summed field
    by: [Product, Store]        # the grouping keys
    into: ProductAvailability   # the target entity, keyed by the same relations
    field: onHand               # the target field holding the total
```

Where [`rollups`](#rollups-denormalised-parent-totals) denormalise a total onto the *parent* of a composition - one key, the child's own parent relation - an aggregate is keyed by **several** relations and lands in **its own entity**. That makes the result a first-class row: other records can reference it, lists can show it, and a picker can point at it. On-hand stock per product and store, open exposure per customer, remaining allowance per employee and year.

Every name in `by` must be a to-one relation of both the source and the target. On each create, update and delete of a source row the target row for that row's key-tuple is upserted and the total recomputed from every source row sharing the tuple, so a re-delivered event converges instead of accumulating. A source row with a grouping key unset belongs to no tuple and is ignored.

Aggregates are recompute-on-event, so like roll-ups they are **eventually consistent, not transactionally exact**. The recompute writes only the aggregate column, so it never reverts a concurrent edit to another column of the target row. An aggregate of a `sensitive` field is itself sensitive wherever its target carries a personal surface - hiding a value and publishing its total would be a distinction without a difference.

Changing a grouping key MOVES a source row between tuples, and both sides are repaired: the tuple it joined is recomputed, and so is the tuple it left, so no tuple keeps a contribution from a row that is no longer in it - whichever write moved the key, a form submit or a targeted one that raises no change event. The previous keys cannot be recovered after the write, so a conforming generator observes them before it. A tuple whose last contributing row leaves keeps its target row with a zero total rather than disappearing.

## settlements — payment allocation

Auto-allocate payments across open invoices — the accounts-receivable pattern. Pair it with a `rollups` sum entry that maintains `paid` / `balance` / status.

```yaml
settlements:
  - name: autoAllocate
    junction: SalesInvoiceCustomerPayment
    invoice: SalesInvoice
    payment: CustomerPayment
    amount: amount
    total: total
    paid: paid
    pot: amount
    order: date                       # allocate oldest first
    match: [Customer, Currency]
    status: Status
    payableStatuses: [3, 4, 6]
```

A payment is rarely final the moment it is typed in: one booked for the wrong amount is corrected the next day, one entered from a bank statement is completed once the counter-party is identified. Allocation therefore follows the payment for its whole life, not only its arrival — and it is a recompute of what the payment has *left* to give, so the same change arriving twice settles the same invoices once.

::: info Normative
Allocation MUST run on the payment's creation and on every subsequent change to the payment record. Each run MUST allocate the payment's unallocated balance — its `pot` less every amount already allocated to it through the `junction` — rather than allocate the `pot` again: a positive balance is spread over the payer's open invoices in `order`, a zero balance MUST leave the allocation untouched, and a negative balance — the payment now covers less than it is allocated to — MUST release the excess so the allocations sum to the payment again.

The excess MUST be released from the most recently created allocations first, reducing rather than removing the last allocation it touches when only part of it is excess, so the invoices settled earliest stay settled. Releases are ordinary junction writes, so the invoice `paid` roll-up follows them down as it followed the allocation up.

Because every run recomputes, a re-delivered or replayed change MUST leave the allocation unchanged.
:::

A document's `total` can also grow after the document became payable: a debit note raises a bill, a charge is added to an issued invoice. The money its payer already has on account then settles the amount that opened, by the same rules as when the document became payable. Only the growth of the total is a reason: a lower `paid` amount, such as an allocation a person removed by hand, does not put the allocation back.

::: info Normative
A conforming generator MUST run the document-side allocation when the settled document's `total` increases while the document is in one of `payableStatuses`, by the same rules as when the document became payable: payments in `order`, matched on `match`, each contributing its unallocated balance, up to the document's open amount, the `total` less the amounts already allocated to it through the `junction`. A change of the document's `paid` amount alone MUST NOT trigger it, so an allocation removed by hand is not restored. A repeated run MUST leave the allocation unchanged, and two runs for the same document MUST NOT together allocate more than its open amount.
:::

Allocation is eventually consistent, not transactionally exact, under concurrency — like every other recompute-on-event construct here.

### When a document moves to another payer

A document can be corrected after it was settled, for example an invoice re-filed under another customer. The money of the payer it no longer belongs to is given back, and the money of the payer it now belongs to settles it. An allocation from a payment that still matches the document is kept, and an edit that moves no `match` relation changes nothing, so an allocation a person removed by hand is not put back by an unrelated edit.

::: info Normative
A conforming generator MUST run the following when a change of the settled document changes the value of one of its `match` relations. It MUST release every allocation the document holds through the `junction` from a payment that no longer matches the document on every `match` relation, from the most recently created allocation first, as ordinary junction writes, so that the document's `paid` roll-up follows the release. It MUST then run the document-side allocation by the same rules as when the document became payable: payments in `order`, matched on `match` against the document as it now stands, each contributing its unallocated balance, up to the document's open amount, while the document is in one of `payableStatuses`. An allocation from a payment that still matches MUST be kept. A change that moves no `match` relation MUST NOT trigger it. A repeated run MUST leave the allocation unchanged.
:::

The status is read when the run happens: a document whose `paid` roll-up holds it in a paid status outside `payableStatuses` is released, but not settled again in the same run; the next run that reaches it, such as the new payer's next payment, settles it. The released money stays on account and is not spread onto the former payer's other open documents. A change that lowers the `total` below the amounts already allocated is not covered.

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

Every condition must hold for a row to become a line. It is the same `{ field, op, value }` triple a [scheduled query's `where`](#schedules) carries: `op` is one of `eq` / `ne` / `gt` / `ge` / `lt` / `le` / `like`, and the value may be a moment (`CURRENT_DATE`, `CURRENT_TIMESTAMP-PT30M`) resolved against the clock of the run that generates. `field:` names a field or a to-one relation of the items `from:` entity, and a condition on its own `function: EntityStatus` relation may use the seeded status **name** — on the item's nomenclature, not the document header's. An absent value never matches, which is what makes `gt 0` say "an empty row is not a line" directly.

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

A column is named by a report dimension (`Account.id`) or by one of the six balance amounts: `openingDebit`, `openingCredit`, `debit`, `credit`, `closingDebit`, `closingCredit`. Three more amounts read the closing balance as one number: `closingBalance` (closing debit minus closing credit), `closingNetDebit` and `closingNetCredit` (that difference on the side it stands on, zero on the other). `parameters:` binds report parameters to properties of the source record, and must bind `fromDate` and `toDate`. `where:` takes `{ field, op, value }` conditions over the columns; `value: null` with `eq` or `ne` asks whether the cell is empty. `counter:` declares the counter line: the rows whose counter cells other than the amounts are equal share one counter line carrying the sum of their amounts. `undo: reverse` adds an undo action on the source that books the target's [reversal](#reversals-reverse-a-booked-document-red-storno).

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

Without the shared unit the two writes race whatever reacts to the target. A [settlement](#settlements-payment-allocation) spreads a newly created payment over the payer's open invoices, oldest first: a payment recorded on the second invoice and allocated to it by a separate write lands on the first, and the allocation the clerk meant is then refused. Written as one unit, the settlement sees a payment with nothing left to allocate and leaves it where it was recorded.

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

A create-from may declare an `event:` instead of relying on the button — the follow-up document is minted the moment the source reaches a state, with nobody clicking. The trigger comes from either axis of [the event vocabulary](#the-event-axis-lifecycle-and-process-step-events): the source's own lifecycle, or a process step. The canonical case is a document that arrives from the outside and is completed by an earlier step: a fine ingested by a webhook, whose responsible person is identified by a transition, must produce a declaration document from the fine and that person.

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

Nothing on the create-from says which statuses retire a document: that is what the target's [`stage` classification](/spec/data#stage-what-a-status-means-to-the-lifecycle) already means, and the guard reads it.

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

Prefer this over [`posts`](#posts-derived-rows-on-an-event) when the result is a document with line items — `posts` emits flat mapped rows and cannot reference the freshly created header. Prefer it over a button plus a [`wait`](/spec/processes#wait-park-the-process-on-a-data-event) step when the step is really waiting for a person to remember to click: an unclicked record parks its process instance indefinitely.

## reversals — reverse a booked document (red storno)

A manual **Reverse** on a posted document that has no source event to void — the hand-written journal entry. One action creates the document's **negated twin**: every line copied onto the same side with the declared amounts negated, the twin pointing at the original and the original at the twin, so the pair nets to zero and each record names the other. A document a [posting](#postings-source-document-to-ledger) created is reversed on its source's void instead.

```yaml
reversals:
  - name: reverseEntry
    forEntity: JournalEntry
    when: "Status == POSTED"            # offered and accepted only in this status
    label: Reverse
    link: Storno                        # the twin's to-one to the original
    backLink: ReversedBy                # optional: the original's to-one to its twin
    negate: [debit, credit, currencyAmount]   # decimal fields of the header and/or its lines
    defaults: { date: now }             # header values set instead of copied
    refuse:
      - { when: "ReversedBy != null", message: "This entry is already reversed" }
      - { when: "Storno != null",     message: "A reversal cannot be reversed - reverse the original entry" }
```

**Normative.** A reversal is a [create-from](#generates-create-from) whose source and target are `forEntity`. It MUST create the twin, its lines and the back-link write as one atomic unit, through the same write path as any create of that entity, so its validations, its document numbering, its initial status, its processes and any date-based period lock all apply: a twin dated into a closed period MUST be rejected with nothing written. The twin MUST start at the entity's initial status rather than the original's.

**Normative.** Every field and to-one of the header and of its line items MUST be copied as it stands, except the primary key, `unique` fields, numbered fields, calculated and aggregated fields, the status relation, a personal owner, `link`, `backLink`, the line's composition reference (which points at the twin) and every `defaults:` key. Each `negate` name MUST be a decimal field of the header or its lines and is copied negated, on the same side; a rate or a quantity that multiplies an amount is not negated.

**Normative.** `link` and `backLink` MUST be to-ones of `forEntity` to itself. The back-link MUST be written on the original as a system write that a user-write immutability rule (`immutableWhen`) does not refuse; nothing else of the original changes.

**Normative.** `when` MUST compare the entity's status relation with one status (a [status name](/spec/data#status-references-name-not-number) or its id); the action is offered in that status only and MUST be rejected in any other. Each `refuse` entry is a condition over the original's own fields and to-ones — one comparison or an ANDed list, `<field> ==|!= <value | null>` — and MUST reject the reversal with its `message`. Refusals MUST be decided under exclusive access to the original, so two concurrent reversals of one document cannot both pass them.

## resolves — fill a relation from a register valid on a date

Set a to-one from the row of a **register** whose validity period covers a date the record carries. The register says "X applied to Y from A to B" — a vehicle assignment, a price list, a contract in force, an org assignment — and the record carries the match key(s) and the date:

```yaml
resolves:
  - name: identifyDriver
    event: { onCreate: Fine }               # onCreate or onUpdate, optional `when` guard
    set: driver                             # the to-one of Fine this fills
    from: VehicleAssignment                 # the register
    match: { vehicle: vehicle }             # register property <- record property (one or more)
    between: { start: validFrom, end: validTo, value: violationAt }
    outcome: resolution                     # optional string field: found / notFound / ambiguous
    found:     { setStatus: IDENTIFIED }
    notFound:  { setStatus: UNRESOLVED }
    ambiguous: { setStatus: UNRESOLVED }
```

Nothing else in the format reaches this shape: [`dependsOn`](/spec/relations) is an authoring-time copy matched by equality, a [`decision`](/spec/processes) condition is a single comparison, and a `setField` step writes a constant. Without it every application hand-writes the same query-and-classify code.

**Normative.** A lookup MUST declare exactly one of `onCreate` / `onUpdate` naming a declared entity; `onDelete` MUST be rejected, since there is no record left to fill. `set` MUST name a to-one relation of that entity, `from` a declared register entity, and `match` at least one pair whose left side is a property of the register and whose right side a property of the record. `between.value` MUST name a date field of the record; `between.start` and `between.end` name date fields of the register and MAY each be omitted, in which case that side of the period is open. The end of a period is **inclusive**, and a bound expressed as a date (rather than an instant) covers its whole day.

**Normative.** The register MUST carry exactly one to-one relation to the entity `set` points at; that relation is the value the lookup copies. Zero or more than one MUST be rejected — a register offering a choice of columns to copy is a modelling ambiguity, and guessing one would defeat the construct's purpose.

**Normative.** All three outcomes are first-class and MUST be distinguished. Exactly one covering row fills the relation. No covering row (`notFound`) and more than one covering row (`ambiguous`) MUST both leave the relation unset: a conforming generator MUST NOT choose between candidate rows. Each outcome MAY carry a `setStatus` routing the record, which requires the record to declare a `function: EntityStatus` relation and accepts a [status name](/spec/data#status-references-name-not-number) as well as an id.

**Normative.** The attempt MUST be observable. When `outcome` names a `string` field of the record, that field MUST be stamped with `found`, `notFound` or `ambiguous`, so unresolved records form a filterable worklist a person can finish and a process [`decision`](/spec/processes) can branch on the result. A conforming generator SHOULD additionally log the keys and the date it checked.

**Normative.** A record that already carries the relation MUST be skipped, so a manual correction is never overwritten and a re-delivered event is a no-op. The resolved relation, the outcome and the status MUST be written as one targeted update of those columns only, leaving every other column of the record — and any concurrent write to it — untouched.

### copy — the values the covering row names

A register often carries the value itself: a price list names the price of a product, a tariff the rate of a service. `copy: { <register field>: <record field> }` writes those scalars onto the record, beside the relation `set` fills:

```yaml
resolves:
  - name: priceFromList
    event: { onCreate: SalesInvoiceItem }
    set: priceListItem
    from: PriceListItem
    match: { product: product, priceList: priceList }
    between: { start: validFrom, end: validTo, value: date }
    copy: { price: price }
```

A copy is part of the record, not a correction made to it afterwards. It is made on the record's own write, so a line's amount, a required-value check and a document total see the copied price whichever path wrote the line; and a form that pre-fills the field from a [`dependsOn`](/spec/relations) shows the price the lookup finds instead, so the price a person sees is the price the line is stored with. The `dependsOn` value stays the fallback where no row covers.

**Normative.** A copy is written only when exactly one row covers, field by field, and MUST NOT replace a value the record carries — a typed value, a value a create-from copied, or a field's declared default. Both sides of a pair MUST be plain fields of the same declared type. A copy MUST be made on the write the lookup's event names — the create for `onCreate`, the update for `onUpdate` — when the `when` guard holds, after the record's declared defaults and before its calculated fields and checks are evaluated. A generated form that pre-fills a copied field from its `dependsOn` MUST instead show the value the lookup would copy for the record as the form holds it, falling back to the `dependsOn` value when the lookup reports `notFound` or `ambiguous`.

### asOf — a dated series

A register can also be a **dated series** rather than a set of periods: one exchange rate per currency per publication day, a price change, a tax-rate change. Each row takes effect on its date and stands until a newer row replaces it, so it has no end of its own. Declared with `start` alone every older row would be open-ended and every lookup `ambiguous`; with a hand-kept `end`, a record dated on a day with no row would be `notFound`. `asOf: true` takes the newest row on or before the record's date:

```yaml
resolves:
  - name: invoiceRate
    event: { onCreate: SalesInvoice }
    set: currencyRate
    from: CurrencyRate
    match: { currency: currency }
    between: { start: date, value: issuedOn, asOf: true }   # the newest row with start <= value
    copy: { rate: rate }
    outcome: rateResolution
```

With rates published on the 1st and the 15th, an invoice dated the 10th takes the 1st's rate, one dated the 15th the 15th's, and one dated before the 1st none.

::: info Normative
`between.asOf` MUST be `true` or `false`; any other value MUST be rejected, and `false` MUST mean the same as its absence. With `asOf: true`, `between.start` MUST be given and `between.end` MUST be rejected. The candidate rows are those whose `start` is on or before `value`, compared as the period mode compares them; a row with no `start` is not a candidate. The row found is the candidate with the greatest `start`. When no row is a candidate the outcome MUST be `notFound`; when two or more candidates share the greatest `start` it MUST be `ambiguous`, and a conforming generator MUST NOT choose between them. A conforming generator SHOULD find the row without reading every candidate.
:::

## transitions — guarded status flips

A per-record button that flips an entity's `function: EntityStatus` relation on demand — void, cancel, close, reopen — guarded by allowed source statuses and an optional condition. A flip from any other status (or a failing guard) is rejected; a successful flip publishes a `-transitioned` event that `postings` and integrations can observe.

```yaml
transitions:
  - name: VoidInvoice
    forEntity: Invoice            # must declare a function: EntityStatus relation
    from: [3, 4]                  # allowed source status ids
    setStatus: 8                  # the target status id (not one of `from`)
    when: "Paid == 0"             # optional guard: <Field> ==|!= <number>
    label: Void
    icon: ban
    notify:                       # optional: tell the counterparty once the flip has committed
      to: Customer.email
      subject: "Invoice {number} was voided"
      body: "The invoice has been cancelled."
```

When the entity declares a [`lifecycle`](/spec/entities#lifecycle-the-legal-status-graph), a transition is presentation over its edges: its `from`/`setStatus` pair must be one, and the graph — not the button — is what every other writer is held to as well.

A transition may carry a [notify block](#the-notify-block-and-attach-print) — "on Void, tell the customer" — attempted after the flip has committed, and unable to fail it.

The guards and the status write are one unit: the same transition fired twice at once moves the record once, and the second request is refused as a flip from the new status would be. A create-from guarded by the statuses its source may stand in holds the same way - four clicks on one confirmed proforma create one invoice.

### stamp — the transition issues the document number

A transition MAY declare `stamp: number`. It is then the document's Issue: the entity's [`number: { stampOn: issue }`](/spec/entities#document-numbering) is drawn and written together with the status, so a draft holds no number and a draft deleted before it is issued leaves no gap in the series.

```yaml
transitions:
  - { name: IssueProtocol,  forEntity: VatProtocol, from: [DRAFT], setStatus: ISSUED, stamp: number }
  - { name: CancelProtocol, forEntity: VatProtocol, from: [DRAFT], setStatus: CANCELLED }
```

::: info Normative
`stamp` MUST be refused with any value other than `number`, and on a transition whose entity declares no `stampOn: issue` number field. A conforming generator MUST check the move — its lifecycle edge and the checks gated on the target status — before it draws a number, MUST write the number and the status in one write, and MUST return a drawn number when that write is refused, so that a refused move spends no value of the series. A document whose number field already holds a number MUST keep it. Only the transition that declares `stamp: number` draws the number.
:::

### prompt — the transition asks for input

A transition may declare `prompt:` — the input a move must carry, asked when the button is pressed: the reason an issued invoice is voided, which the record's `immutableWhen` lock does not let anyone type on it first. Each entry names a field or a to-one relation of the record being moved, with the [`generates` prompt](#recorded-from-the-document-it-settles-prompt-and-link) grammar: `field`, and `required`.

```yaml
transitions:
  - name: VoidSalesInvoice
    forEntity: SalesInvoice
    from: [ISSUED, SENT]
    setStatus: VOIDED
    prompt:
      - { field: voidReason, required: true }
      - { field: ReplacedBy }            # an optional to-one
```

The button opens an input form instead of the plain confirmation. The answers are written in the same write as the status, so the lock — a rule about user edits — does not refuse them, and a [check](/spec/entities#checks-declarative-validations) gated on the target status reads them. A required answer left out refuses the move, naming the field; an optional one left out leaves the field as stored. An answer is held to its field's rules, as an update of the record is: one that is not of the field's type, is longer than its `length`, is off its `pattern`, or names a to-one target that does not exist refuses the move naming the field — the lock does not stop the answers, but the field's own rules do, so a voided invoice can never be left pointing at an invoice that is not there. Declare a field only the move writes `readOnly: true`; a date stamped with the move is a `stampOn: { status }` field, not a prompt.

::: info Normative
A prompt entry MUST name a field or a to-one relation of `forEntity`, at most once, and MUST NOT name its `function: EntityStatus` relation, its primary key, a `number:` field, a `stampOn: { status }` field or a `timestamp` field; a transition prompt entry MUST NOT declare `default:`. A conforming generator MUST present the inputs before the move, and its transition endpoint MUST refuse a request that leaves a `required` input empty with a validation error naming that field, after the `from` and `when` guards and before anything is written. The answers MUST be written in the same write as the target status — the write that publishes the `-transitioned` event — and the checks gated on the target status MUST be evaluated on the record carrying them. That write MUST NOT be refused by `immutableWhen`. An optional input left empty MUST leave the stored value unchanged. A transition without `prompt:` MUST generate exactly as before.

An answer MUST be held to the rules of the field it is written to, as an update of the record is: an answer that is not of the field's type, is longer than its `length`, is off its `pattern` or its format, or names a to-one target with no row behind it MUST be refused with a validation error naming that field, and the record's checks that are not gated on a status MUST hold for the record carrying the answers — all before anything is written. Only the references the answers change are asked. `immutableWhen` does not refuse the answers.
:::

## postings — source document to ledger

When a (usually cross-model) source document reaches a status, create one local document with computed multi-line content. Idempotent via the back-reference; a missing rule or account skips (an unposted worklist), never throws.

```yaml
postings:
  - name: salesInvoicePosting
    event: { onTransition: SalesInvoice, model: sales-invoices, when: "Status == 3" }
    creates: JournalEntry
    backReference: SalesInvoice
    map: { entryDate: date, reason: "Sales invoice {number}" }
    rule: { entity: PostingRule, match: { documentType: "Sales Invoice" } }
    items:
      - { Account: rule(receivableAccount), debit: "Net + Vat" }
      - { Account: rule(revenueAccount),    credit: "Net" }
      - { Account: rule(vatAccount),        credit: "Vat", when: "Vat != 0" }
```

The trigger is `onTransition` — a status write, with the `when` status guard mandatory — or **`onCreate`**, for a source document with **no status lifecycle at all**: a booked payment's only event is being created, and it is exactly the document an accountant expects posted. `when` stays optional there as a plain `<Property> == <number>` guard; an `onCreate` posting reacts to the source's create event.

```yaml
postings:
  - name: customerPaymentPosting
    event: { onCreate: CustomerPayment, model: customer-payments }   # no status, no guard
    creates: JournalEntry
    backReference: CustomerPayment
    map: { entryDate: date, reason: "Payment {number}" }
    rule: { entity: PostingRule, match: { documentType: "Customer Payment" } }
    items:
      - { Account: rule(bankAccount),       debit: "Amount" }
      - { Account: rule(receivableAccount), credit: "Amount" }
```

`rule.match` is a single `column: literal` selector, and the literal has to say something: it is matched against the rule row's own column as authored, so a blank one looks up the empty value, matches no rule row, and sends *every* source document to the unposted worklist while the model, the generation and the deployment all stay healthy. An absent or blank match value is an authoring error, reported when the intent is read. A rule *row* whose match column is empty is a different thing - an ordinary row of the rule table, matched by no non-blank literal.

A `map:` value that interpolates `{sourceProperty}` tokens - `reason: "Sales invoice {number}"` - is a **text** the posting writes into a record, and a text is a catalog message: its authored form is the default-language value, under `postings.<posting>.<field>`, its tokens named parameters, so a translation may move them. The record gets it in the application's language - the default language a message without a recipient uses - from that language's catalog, else as authored; never in the language of the user whose write raised the posting, because a record's data is in one language, the application's. An empty token reads as nothing. A copy, a literal and an expression are not texts, a reversing posting writes the text of the posting it reverses, and records written before keep their text. A create-from's computed item line cell is a text the same way, under `generates.<generate>.lines.<line>.<field>`.

::: info Normative
A conforming generator MUST seed the default-language catalog with every text a posting's `map:` or a create-from's computed item line writes, keyed per posting and field (per create-from, line and field), and MUST write the record's value in the application's default language - the catalog's text of that language where it has one, the authored text otherwise - with the tokens resolved as named parameters after the translation is chosen. The language of the user or event whose action raised the write MUST NOT decide it.
:::

### Conditional rule column

When the account column must be chosen by a **source value** — a payment posts to the bank account for a transfer, the cash account for cash — a single item row selects the rule column by a classifier instead of duplicating the row per case (the same `by` / `cases` / `default` shape a conditional value-copy uses). Quote it, since it carries colons and braces:

```yaml
    items:
      - { Account: "rule(by: Method, cases: { 1: BankAccount, 2: CashAccount }, default: SuspenseAccount)", debit: "Amount" }
```

`by` is a source field or to-one relation, compared as a number (like a `when` guard); `cases` keys are the classifier's ids and values are columns of the rule entity; `default` (optional) is the fallback column. When no case matches and there is no default — or the selected column is null — the posting skips to the unposted worklist, exactly as a null `rule(<column>)` does. A conditional cell already branches the account, so it cannot also carry a row `when`.

**An amended source rewrites its post.** A document that is rejected, corrected and issued again reaches the posting's moment a *second* time, and the post made the first time no longer describes it. So the derived content — the header assignments and every guarded item row — is compared with the post the back-reference finds: identical is a redelivery and writes nothing, different rewrites *that* post in place. One source has at most one post, before and after. The comparison is order-insensitive (stored rows have no declared order) and compares numbers by value, so a rescaled amount is not a change; a half-post — an item write that failed after the document was saved — is the same case, and completes.

**A source that derives no item is not posted.** A posting whose every item row carries a `when` can meet a source that qualifies for none of them - a depreciation whose amount is 0.00, an invoice with nothing taxable. A created document of no lines is not a post, it is a draft somebody has to reject, so none is created: no number is drawn from its series, nothing is recorded for it, no process starts on it. The source is posted on the occasion that next makes it due - for an `onCreate` posting, the update that gives it something to post. A source that already has a live created document is compared as above: a draft amended down to no item loses its lines and keeps its header.

::: info Normative
Where the derived item set is empty and the `backReference` finds no live created document, a conforming generator MUST NOT create one, and MUST decide so before the created document is written. For a posting whose event is `onCreate`, an update of a source that has no live created document and derives at least one item MUST create the post; a create and an update committed in one unit of work MUST produce one created document.
:::

The back-reference is the posting's to write. It is read-only to users - a create drops a value sent for it, an update keeps the stored one - so an accountant who links a hand-written entry to the invoice it concerns has not handed that entry to the posting, which would otherwise rewrite it on the invoice's next issue. The same holds for a `posts` entry's `idempotentBy`, which a user could otherwise set to make the rule skip.

The rewrite stops where the created document's own lifecycle says somebody has taken it over: it is rewritable while its `function: EntityStatus` relation still holds the `init:` the posting's own create wrote, and a created document with no status lifecycle is always rewritable. Past that the divergence is reported, naming both documents, and the correction is left to a reversing entry — overwriting a document an accountant has acted on is worse than the divergence it repairs.

A second posting can **reverse** the first (a reversal / credit) when the source is voided — pair it with the `transitions` void that flips the source into its void status. The reversal inherits `creates` / `backReference` / `rule` / `map` / `items` from the sibling it names, negates every item amount on the **same** side, links back to the original through a `storno` self-relation, and is fail-soft:

```yaml
postings:
  - name: docPosting
    event: { onTransition: Doc, when: "Status == 2" }   # posted
    creates: Entry
    backReference: Doc
    items:
      - { debit: "Amount" }
      - { credit: "Amount" }
  - name: docStorno
    event: { onTransition: Doc, when: "Status == 3" }   # voided
    reverses: docPosting                                 # inherit + negate the sibling's items
    storno: Storno                                       # the self-link field on the created Entry
```

## posts — derived rows on an event

Emit rows into a ledger or journal when a document reaches a status, mapped from the document and its line items:

```yaml
posts:
  - name: goodsReceiptLedger
    event: POSTED               # a status value of the source, or `create`
    forEach: items              # the composition child to iterate (omit for one row per record)
    into: StockMovement         # the target entity
    idempotentBy: GoodsReceipt  # the target's back-reference to the source
    set:
      Date:         Receipt.Date
      Store:        Receipt.Store
      Product:      item.Product
      Quantity:     item.Quantity
      Direction:    1
      GoodsReceipt: Receipt.Id
```

A `set` value is a constant, `<Source>.<field>`, `item.<field>`, or an expression over those - so a sign flip (`-item.Quantity`) or a derived amount needs no code. Several entries under one event emit several rows per item: a stock transfer posts an outgoing and an incoming movement from one document.

`idempotentBy` names the target's to-one relation back to the source. It is both written and used as the skip condition, so a re-delivered event does not double-post. Rows go through the target's ordinary write path, so the target's own numbering, validations and derived fields still apply.

Compare with [`generates`](#generates-create-from): that creates ONE document from a user action, while `posts` emits N mapped rows automatically and idempotently on an event.

## Guardrails

- **Curated vocabulary, not a general DSL.** Real logic is a `script` step or a hand-written hook — the escape hatch is non-negotiable.
- **Every generated glue artefact has an override switch**, so a hand-written class can replace any single generated one.
- **Secrets and endpoints via `@config:`**, never inline.
- **Bindings validated at parse** — a dangling `customer.namez` fails fast, not at runtime.
- **The boundary is stated, not discovered.** What deliberately lives outside the format — protocol, algorithm, statutory form — and the hand-off each one takes is specified in [the scope boundary](/spec/#the-scope-boundary), and an authoring assistant is required to say when a requirement crosses it.

## See also

- [Processes & forms](/spec/processes) — triggers, `wait`, and boundary timers are the process-side glue.
- [Relations & multi-model](/spec/relations) — the relations roll-ups, settlements and postings flow along.
- [DSL reference](/reference) — the full glue index.
