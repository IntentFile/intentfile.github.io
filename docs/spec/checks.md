---
title: Checks
description: Declarative validations - compare, agree, exists, requiredWhen, guard, forbidWhen, and warnings a user confirms.
---

# Checks

Part of the chapter [Entities & fields](/spec/entities).

## checks — declarative validations

Row-level and document-level validations, enforced on write / on a status transition, with an authored message:

```yaml
- name: JournalEntry
  checks:
    - { kind: itemsMin,      count: 1, status: 2, message: "An entry needs at least one line" }
    - { kind: itemsSumEqual, over: [debit, credit], status: 2, message: "Debits must equal credits" }
- name: JournalEntryItem
  checks:
    - { kind: exactlyOne, fields: [debit, credit], message: "Exactly one of debit / credit" }
- name: SalesInvoice
  checks:
    - { kind: compare, field: due,  op: ge, than: date,  message: "Due cannot be before the invoice date" }
    - { kind: compare, field: paid, op: le, than: total, message: "Paid cannot exceed the total" }
    - { kind: requiredWhen, field: Customer.email, when: "sentMethod == 1", status: SENT,
        message: "Sent Method is E-mail but the customer has no e-mail address" }
```

`exactlyOne` and `compare` run on every user write, and so does a `requiredWhen` that names no status; `itemsMin` / `itemsSumEqual` are gated on a status transition, so drafting stays unconstrained and a failing transition aborts with the message.

A refusal reaches the person in their own language. The authored messages are seeded into the default-language translation catalog. So are the refusals the generated application makes on its own: a required value left out, a value longer than its `length`, a value off its `pattern`, a value repeating a `unique: true` field, and a to-one naming a record that does not exist (`<label> <id> does not exist`). Those name the field and the entity by their translated labels (`A Unit of Measure with this 'SAP Code' already exists`). A refusal about one field of the record also names that field beside the message, so the form marks the field it is about, whatever language the message is in. That covers those five and a check whose `field:` is a field of the record itself, such as a `compare` or a `requiredWhen`. A check about no single field, or about a field of a related record, is shown as a message on its own.

::: info Normative
A conforming generator MUST seed the default-language catalog with the refusals it makes on its own - a required value left out, a value longer than its `length`, a value off its `pattern`, a value repeating a `unique: true` field, a to-one naming a record that does not exist - and MUST deliver them in the reader's language, naming the field and the entity by their translated labels. A refusal about one field of the record - one of those, or a check whose `field:` is a field of the record itself - MUST name that field in a structured form beside the message, so that a client can mark the field without reading it out of the message.
:::

### kind: compare — two values of one row

`compare` relates two of the record's own fields, read as `field <op> than`, where `op` is `ge`, `gt`, `le`, `lt`, `eq` or `ne`. It is the rule every business document has and none of the other kinds can state: a due date never before the invoice date, a validity `to` never before its `from`, a delivery date never before the order date, an amount paid never above the total.

Without a `status:` it holds from the first save, on every user write; with one it is evaluated when the record is persisted carrying that status — the transition into it, not the drafting before it. Both operands are the entity's own **fields** (a comparison of two foreign keys means nothing) and must be in one comparison family: both dates, both timestamps, or both numbers of any width, where numbers compare by value so a `decimal` against a `long` is exact. A date against a timestamp is refused rather than coerced, as are a string / boolean / month operand and a field compared with itself.

An **absent operand is not a violation**: a comparison is about two values that exist, and whether a field may be empty at all is `required:`. A record carrying no `due` passes, and starts failing the moment a due date is entered behind the date.

The alternative — a hand-written calculated action that recomputes the offending value — *corrects* instead of refusing, so the person who typed the date is never told it was overruled.

#### Against another record — a gated `than:` formula

A `compare` gated on a `status:` MAY name, as `than:`, a formula over the fields of one to-one relation of the entity, which MAY point into another model. It states "the figure this document stored is still what its source says" at the move that relies on it:

```yaml
- { kind: compare, field: base, op: eq, than: "PurchaseInvoice.net - PurchaseInvoice.credited", status: ISSUED,
    message: "The purchase invoice changed since this protocol was drafted" }
```

The related record is read when the record is written carrying the gate status; a move into another status — a Cancel — is never asked. The formula's result is rounded to the left field's scale, and a record that references no related record has no right-hand side. As for every gated check, a later write of a record still carrying the gate status is judged again, against the related record as it then stands.

::: info Normative
A `than:` that reads a related record MUST be refused without a `status:` gate, on a left field that is not a number, when its terms read more than one relation, and when it contains anything but numbers, `+ - * /`, parentheses, the functions `round`, `abs`, `min`, `max`, `ceil`, `floor` and `<relation>.<field>` terms. A term that is not a number field of the related entity MUST be refused wherever the generator knows that entity. A conforming generator MUST read the related record when the record is written carrying the gate status, MUST NOT evaluate the check on a write into another status, and MUST round the formula's result to the left field's scale before it compares. A record that references no related record MUST NOT be refused by the check.
:::

### kind: requiredWhen — a value required only under a condition

`required: true` says a value must always be there. Most rules about a missing value are not like that: the value is needed for ONE way of handling the record and meaningless for the others. An invoice sent by e-mail needs the customer's e-mail address; one sent by post does not, and one handed over needs neither — so `required` on the address is not the rule, and without a way to say the real one an e-mailed invoice reaches "sent" with nobody to send it to, silently.

```yaml
- name: SalesInvoice
  checks:
    # the value lives on the related customer, and is needed at the status that sends the document
    - { kind: requiredWhen, field: Customer.email, when: "sentMethod == 1", status: SENT,
        message: "Sent Method is E-mail but the customer has no e-mail address" }
    # ...and a rule about the record's own field, holding from the first save
    - { kind: requiredWhen, field: reference, when: "kind == 'export'",
        message: "An export needs a reference" }
```

`field:` is the value that must be present: a field of the record, or a one-hop `Relation.field` over a to-one — including a relation whose target is owned by another model. The related record is loaded and the field read from it, so a relation that is not set counts as an absent value and the check fires: the value the rule is about cannot be reached.

`when:` is the condition — one or more `<Property> ==|!= <literal>` comparisons over the record's own properties, ANDed. It compares strings, integers, booleans and a to-one's key, the types an equality is exact on; a decimal, a double or a date is refused rather than compared for equality. A literal that is not a value of the compared property's type is refused too, as is a condition without the comparison shape at all: reading an uninterpretable condition as "always true" would turn the entry into an unconditional `required` nobody authored, and as "always false" would switch the rule off — both silently. A status may be named by its seeded name, as everywhere else.

`status:` is optional, and its presence decides WHEN the rule is evaluated. Without it the rule holds on every user write. With it the rule is evaluated when the record is persisted carrying that status — the transition that sends the document, not the drafting before it, which is what makes the rule expressible at all: a record being typed has not chosen how it will be sent.

### Every refusal is a catalog entry

A check's `message:` is not the only sentence a generated application refuses a person with. The status guards of `transitions:` and of a create-from, a `lifecycle:` move, a record locked by `immutable` / `immutableWhen` / `immutableInPeriod` and the lock a master passes to its details, a status only the workflow moves, a `fixedAfterCreate` / `fixedWhenReferenced` field, a roll-up capacity, a `leafOnly` reference, a hierarchy cycle, a missing required value and a create-from's undo all refuse too. Each of them is an entry of the model's catalog under `checks.<key>`, resolved for the reader's language exactly as a check's message is: a sentence every model shares has one fixed key, an authored one (a roll-up `message:`, a `reversals: refuse:` message) a key of its own.

::: info Normative
A refusal names an entity, an action and a property by its catalog label, and a status by the label of its row in the reader's language - translated when the status entity is `multilingual`. A refusal about one property carries that property as its field. A transition's and a create-from's refusal carry the same message, key, parameters and field as every other refusal. An authored roll-up `message:` is a catalog entry whose `{capacity}`, `{sum}`, `{requested}` and `{remaining}` are placeholders filled after translation.

An `agree` check that refuses a change of the agreed property on a related record does so with its own catalog entry, in the reader's language, carrying that property as its field - whether the related record belongs to this model or to another one. A transition refused by its `when:` guard names the transition and the record, and never shows the guard's expression; an implementation may log it. A booking whose start another row already holds is refused as a conflict carrying the start field.
:::

A sentence shared by every model is resolved from the application's catalog in the reader's language, then from the translation the runtime ships, then from its default text - so an application with no catalog of the reader's language still refuses in that language when the runtime ships it.

### kind: exists — a write that needs a matching row of another entity

Some writes are allowed only when a row of a THIRD entity says so: an expense line may be billed to a
project only by an employee assigned to it, a timesheet entry booked only by a project member, an
approval given only by someone from the requester's team. The permission is neither a value of the
record nor of the records it points at - it is a row of another entity, often owned by another model.

```yaml
- name: ExpenseClaimItem
  checks:
    - { kind: exists, entity: EmployeeProjectAssignment, model: projects,
        match: { Project: Project, Employee: ExpenseClaim.Employee },
        when: "billable == true", verbs: [create, update],
        message: "Only an employee assigned to the project bills an expense to it" }
- name: ExpenseClaim
  checks:
    # the same rule, evaluated when the claim is submitted rather than while it is drafted
    - { kind: exists, entity: EmployeeProjectAssignment, model: projects,
        match: { Project: Project, Employee: Employee }, status: SUBMITTED,
        message: "Only an employee assigned to the project submits a claim for it" }
```

`entity:` is the entity the row belongs to - one of this file, or, with `model:`, one owned by a
`uses:` model. `match:` maps each property of that entity to a path on the record being written: a
field or to-one of the record, or a one-hop `Relation.field` (the line's claim's employee). Every pair
must hold on one row, and the values are passed to the lookup as bound parameters.

A **match value that is absent skips the check**: a line with no project is not refused by a rule
about projects. Whether the value must be there is `required:`, a separate declaration - the same
reading `agree` gives an unset side.

`when:` narrows the rule, in the `forbidWhen` grammar; `verbs:` may only say `[create, update]`, since
a delete carries no values. `status:` is optional and decides WHEN the rule is evaluated, as for
`requiredWhen`: without it on every user write, with it when the record is persisted carrying that
status.

::: info Normative
A conforming generator MUST refuse a create or update of the record, with `message`, when `when`
holds (or is absent), every `match` value is present, and no row of `entity` carries all of them; a
`match` value that is absent MUST NOT refuse the write. With `status`, it MUST evaluate the check when
the record is persisted carrying that status instead, and the gate requires a `function: EntityStatus`
relation. The lookup MUST pass the values as bound parameters, never as query text. Each of the
following MUST be reported as an authoring error: a missing `entity`, `match` or `message`; a `model`
the file's `uses:` does not declare; an `entity` that is not declared, or is the record's own entity; a
`match` path that does not resolve; a `match` property the target does not declare; a pair whose two
sides are of different kinds; `verbs` naming `delete`; and `severity: warn`.
:::

### kind: notExists — a status move refused while a matching row of another entity exists

Some moves must wait for the rows of another entity. A month must not be closed while a draft journal entry is dated inside it, because once it is closed the entry can no longer be posted. A deal must not be marked lost while one of its quotations is accepted or ordered. A transition's guard reads only the record's own fields, so neither rule can be written there.

```yaml
- name: FiscalPeriod
  checks:
    # the entries belong to the month by their date - no reference between the two
    - kind: notExists
      entity: JournalEntry
      where: ["Status == DRAFT", "date >= fromDate", "date <= toDate"]
      status: CLOSED
      message: "{count} draft entries are dated in this period - post or delete them before closing it"
- name: Opportunity
  checks:
    # the quotation references the deal; its model uses this one, so it is named by model
    - { kind: notExists, entity: Quotation, model: quotations, match: { Opportunity: id },
        where: "Status in [2, 3]", status: LOST,
        message: "A deal with an accepted or ordered quotation is not marked lost" }
```

- `status` is required: it is the move into that status that is refused, by every writer of it - the button, a process step and a direct edit.
- `match` maps a property of `entity` to a path on the record. A reference of `entity` to this record matches the record's `id`.
- `where` filters the rows of `entity`: `<property> <op> <value or path on this record>` with `op` one of `==`, `!=`, `>=`, `<=`, `>`, `<`; `== null` / `!= null`; or `<property> in [a, b]`. A status name there is one of the target's own statuses. At least one of `match` and `where` is required.
- `{count}` in the message is the number of rows that refuse the move. A row in another status, or dated outside the window, does not block it.
- `model` may name a model the file does not use - typically one that uses this model, so it cannot be used back. Its rows are found by name when the check runs, and a model that is not deployed has none. Its statuses are written as numeric ids.
- A matching row created at the same moment as the move is either counted or stored after the move.
- `having` refuses the move only while an aggregate of the matching rows holds. Each term is `count(*)` or `sum(<property>)` compared with a number, with `op` one of `==`, `!=`, `>=`, `<=`, `>`, `<`. `having` is one term or a list, and every term must hold. A store that ever received goods has stock movements, so "no movement exists" is the wrong rule; "they do not sum to zero" is the right one:

```yaml
- name: Store
  checks:
    # the inventory model uses this one, so it is named by model
    - { kind: notExists, model: inventory, entity: StockMovement, match: { Store: id },
        having: ["sum(quantity) != 0"], status: CLOSED,
        message: "The store still holds stock - move or adjust it out before closing" }
```

With no matching row the move is accepted. `sum` takes a number property, and a sum over rows with no value is zero. The aggregate is computed by the data store, never by reading the rows.

::: info Normative
With `having`, the move MUST be refused only when at least one row matches and every `having` term holds over all the matching rows. The aggregate MUST be computed in the data store. Each of the following MUST be reported as an authoring error: `having` on a check of another kind; an empty `having`; a term that is not `count(*)` or `sum(<property>)` compared with a number; and, for a target of the file's own model, a `sum` of a property the target does not declare as a field or that is not a number.
:::

### severity: warn — warn and confirm instead of refuse

Every other check refuses the write. Some rules are not refusals: a second customer with the same name is legitimate (two companies may share a registered name under different registration numbers), yet the person typing it should be asked first; a document line at price zero may be a gift or a typing mistake. The soft tier states those rules — the write stays possible, and the person saving it is told and confirms.

```yaml
- name: Customer
  checks:
    - { kind: duplicate, fields: [name], message: "A customer with this name already exists: {match}" }
    - { kind: compare, field: discount, op: le, value: 50, severity: warn, message: "A discount above 50%" }
- name: SalesInvoice
  checks:
    # asked ONCE per document save, for all the lines that break it
    - { kind: itemsCompare, field: price, op: gt, value: 0, message: "{count} line(s) at price zero" }
```

- `severity: warn` softens an ungated row-level check (`compare`, `requiredWhen`, `forbidWhen`, `exactlyOne`, `agree`). A check with a `status` gate runs inside a workflow transition, where nobody can answer a question, so the two are refused together — except at the status a create-from writes, [below](#severity-warn-with-a-status-gate-asked-by-a-create-from).
- `duplicate` — another record already carries the same `fields` (own fields or to-one relations). A `string` or `text` field is compared **ignoring case and surrounding spaces**, so "ACME Ltd" is asked about when "Acme Ltd " exists: the rule is the same name typed again, which rarely matches byte for byte, and a false positive only costs a confirmation. A to-one and a number compare exactly. `{match}` in the message is the existing record's label (its `name`, else its identifier), so the warning says which record it collides with. An update is asked only when it changes one of the `fields`, compared the same way, so a duplicate confirmed once is not asked again on every later save of the record. Always a warning; the hard version is `unique:`.
- `itemsCompare` — on the document: every item's `field` compared with `op` to the `value` literal. `{count}` in the message is the number of lines that break it. Always a warning; the hard version is a `compare` on the items entity.

A warning is enforced where the record is written, not only in a form: an unconfirmed write is answered with the list of warnings (each a stable code and its message) and nothing is written; the same write repeated with the codes it confirms goes through. A confirmation covers only the codes it names. A process step or a scheduled job writes on nobody's behalf and is never stopped by a warning.

### severity: warn with a status gate — asked by a create-from

A rule about the moment a [create-from](/spec/generates#generates-create-from) runs is not a rule about a save. "Generate invoice" on a project month whose period has not ended is legitimate — the company decides when it invoices — but the person should be told first. A warning gated on the status the create-from moves its source to is asked of the person who invokes it, before anything is created:

```yaml
entities:
  - name: ProjectMonth
    checks:
      - { kind: compare, field: periodEnd, op: lt, value: CURRENT_DATE, status: INVOICED, severity: warn,
          message: "This month has not ended yet - invoice it anyway?" }

generates:
  - name: generate-invoice
    from: ProjectMonth
    to: Invoice
    forEntity: ProjectMonth
    sourceStatus: INVOICED      # the gate of the warning above
    map: { Month: id }
```

- An invocation on a source that raises the warning is answered with the list of warnings (each a stable code and its message) and creates nothing: no target, no status move, no document number. The same invocation confirming those codes runs; the create-from's button asks the person as a save does and repeats the invocation.
- The create-from's own refusals (`fromStatus`, `when`, a required `prompt` input) are decided first, so an invocation that would be refused is not asked. A source that raises no warning is never asked.
- The kinds are `compare` (against a literal or another field of the same record), `requiredWhen` and `forbidWhen`.
- The gate must be the `sourceStatus` of a create-from of the same model, from the entity declaring the check, that contributes a button. Any other gate is an authoring error: nothing would ever ask the warning.
- It is asked on that invocation only — not when the record is saved, and not by a transition, a process step or an event-driven create-from writing the same status, which are not stopped. A gated check that does not declare `severity: warn` refuses the move as before.

::: info Normative
`severity: warn` MUST be accepted together with a `status:` gate on `compare`, `requiredWhen` and `forbidWhen` when the gate is the `sourceStatus` of a create-from of the same model whose `from` is the entity declaring the check and which contributes a button, and MUST be rejected with every other gate. A conforming generator MUST evaluate such warnings on the source record when that create-from is invoked by a user, after the invocation's refusals and before anything is created, MUST answer an invocation that raises one or more unconfirmed warnings with the full list, creating nothing, moving no status and drawing no document number, and MUST run the same invocation when the caller confirms those warnings. A gated warning MUST NOT be asked on a save of the record, and MUST NOT stop a status move made by anything other than that invocation.
:::

A warning's code is the name the caller confirms it by. A check that declares an `id` gives its warning that name: the code is `<Entity>_<id>` (`Customer_highDiscount`), the last segment of the message's translation key, and it survives any edit of the entity's `checks:` list. A check without an `id` is named by its kind and position, which an added, removed or moved check changes - so a warning that an integration or a test confirms by code declares an `id`.

::: info Normative
The code of a warning whose check declares an `id` MUST be `<Entity>_<id>`, and MUST NOT depend on the position of the check among the entity's checks. The code of a warning whose check declares no `id` MUST be derived from the entity, the check's kind and its position, and MUST NOT be of the form `<Entity>_<id>`. A warning MUST be confirmed only by its own code: a conforming generator MUST NOT accept a positional code for a check that declares an `id`. A check without an `id` that stays in a model generated without an optional dependency MUST keep the code it has when nothing is left out.
:::

A check's message is translated, and its warning confirmed, under a name that stays with the check when the entity's other checks are added, removed or reordered: its `id:` if it has one, else what it is about - its kind and the field, relations or entity it names. Only a check that names nothing (a condition alone, an item count), or that is about the same thing as another check of the entity, is named by its position; give such a check an `id:` once its message is translated or its warning confirmed by code.

::: info Normative
A check's message MUST be translatable under a name that stays with the check when the entity's other checks are added, removed or reordered: its `id:` where it declares one, else a name derived from what it is about wherever that singles it out among the entity's checks. Only a check that names nothing, or that is about the same thing as another check of the entity, MAY be named by its position. A warning's code MUST be derived from that name.
:::

### duplicate with a status gate — refused at the move into a status

A `duplicate` with a `status:` gate is not a warning: it refuses the move into that status while another record with the same values holds one of the statuses `among` lists. Two draft bills from one supplier with the same supplier invoice number may coexist (a recurring schedule drafts with a placeholder, a clerk re-keys a bill), but the second may not be approved while the first is approved, partially paid or paid — the same paper booked twice. A `unique:` key is wrong here, because it refuses the drafts and keeps refusing after a bill is cancelled.

```yaml
- name: Bill
  checks:
    # asked while drafting, as before
    - { kind: duplicate, fields: [Supplier, supplierNumber], message: "Already entered: {match}" }
    # refused at approval
    - { kind: duplicate, fields: [Supplier, supplierNumber], status: APPROVED,
        among: [APPROVED, PARTIAL, PAID],
        message: "This supplier invoice number is already approved for this supplier: {match}" }
```

- The check runs whenever the record is stored carrying the gate status — a transition, a process step, an update — and refuses the write, storing nothing. The values compare as the warning compares them (text ignoring case and surrounding spaces), the record never counts against itself, and `{match}` names the record it collides with.
- `among` is required with the gate, and names statuses of the record's own nomenclature. There is no default: a record in a status it leaves out (a cancelled bill, a draft) never refuses anything.
- `severity: warn` is rejected with the gate (nobody can confirm a warning at a transition); `severity: error` is optional.
- Two such moves at the same time cannot both pass.

### duplicate with except — a shared placeholder repeats nothing

A `duplicate` over one text field may list the values that repeat nothing. A VAT number is free text, and the customers who have none are all entered with the same stand-in, because the register they are reported in needs a number on every row: "a customer with this VAT number already exists" must be asked for a real number and never for the placeholder.

```yaml
- name: Customer
  checks:
    - { kind: duplicate, fields: [vatNumber], except: ['999999999999999'],
        message: "A customer with this VAT number already exists: {match}" }
```

- A record whose value is one of `except` is treated as a record whose value is absent: it raises no warning however many records share the value, and a `duplicate` with a `status` gate never refuses it. Every other value is compared as before.
- A value is recognised the way the check compares values: ignoring case and surrounding spaces.
- `except` is taken by a `duplicate` over exactly one field, of a text type. Each entry is quoted text — a bare `999999999999999` is a number, no longer the text a person types, and is rejected; so are an empty list and a blank entry.
- `except` on any other check kind is rejected, and so is `when` on a `duplicate`: a condition compares a value exactly, while a `duplicate` folds case and spaces.

::: info Normative
`except` MUST be accepted on a `duplicate` whose `fields` names exactly one field of a text type, as a non-empty list of quoted text values, and MUST be rejected on a `duplicate` over several fields or over a field that is not text, when empty, when an entry is blank or is not text, and on every other check kind. A record whose value of that field equals an entry of `except` — compared ignoring letter case and surrounding white space — MUST be treated as a record whose value is absent: it MUST NOT raise the warning, and MUST NOT be refused by a `duplicate` that declares `status:`. Every other value MUST be compared as without `except`. `when` MUST be rejected on a `duplicate`.
:::

### kind: guard — a precondition over an aggregate

A guard compares a keyed [aggregate](/spec/totals#aggregates-keyed-cross-entity-totals) against a minimum and decides what a violating write does:

```yaml
- name: StockMovement
  checks:
    - kind: guard
      aggregate: onHand                 # an `aggregates` entry whose `of` is THIS entity
      minimum: 0                        # recomputed total (prior rows + this row) must stay >= minimum
      message: "Insufficient stock"
      enabledBy: BLOCK_NEGATIVE_STOCK   # optional: enforced only while this configuration key is "true"
- name: SalesOrder
  checks:
    - kind: guard
      aggregate: openExposure
      minimum: 0
      outcome: task                     # accept the write, mark it for a human step
      marker: withinCredit
- name: LeaveRequest
  checks:
    - kind: guard
      aggregate: remaining
      minimum: 0
      outcome: reject                   # accept the write, file it already rejected
      setStatus: 4
```

| `outcome` | Companion attribute | A violating write |
| --- | --- | --- |
| `block` (default) | - | is rejected with `message`; nothing is stored |
| `task` | `marker:` a boolean field | is stored; `marker` is set `false` (and `true` whenever the guard holds) |
| `reject` | `setStatus:` a status seed id | is stored; the record's status relation is set to that value |

One outcome would have fitted exactly one real rule. Negative stock wants the write refused; a credit-limit breach wants the order accepted and parked for a human; an over-allowance leave request wants to be filed already rejected.

The total is recomputed from the guarded entity's own rows for the incoming record's key-tuple - excluding the record being updated - rather than read from the materialised aggregate, so the decision cannot race the aggregate's maintenance. The guarded entity must be the aggregate's own source.

A record with any of the aggregate's grouping keys unset **is not guarded at all**. It belongs to no key-tuple - the aggregate itself ignores such a row, and materialises no target row for it - so it contributes to no total and can breach no minimum: the write proceeds, nothing is refused, a `marker` reads as holding and a `setStatus` is not written. This is the guard's half of a rule the aggregate already states, and it keeps the two a pair of computations of the same total rather than of two different ones. A grouping key that must always be there is declared `required`, which is the better statement where it is true.

#### A record leaving its key-tuple

A blocking guard holds for the record that LEAVES a key-tuple as well as for the one that enters it: a receipt deleted after the stock it brought was issued, or re-pointed to another item, would take the item it leaves below `minimum` as surely as an over-issue would. Only a removal that moves the total towards the breach is refused - a positive value taken out; taking out a negative one (an issue) raises the total and always goes through. A record deleted together with a record that owns it is held to the same rule, unless that record is the target of one of the aggregate's grouping keys: the whole tuple goes with it.

::: info Normative
A guard with `outcome: block` MUST also hold for a record that leaves its key-tuple - deleted, deleted together with a record that owns it, or updated into another one: when the record's own value is positive and the total of the rows left in the tuple it leaves is below `minimum`, the delete or the update MUST be refused with `message`, and MUST write nothing. A removal whose value is zero or negative MUST NOT be refused. A record deleted together with the target of one of the aggregate's grouping keys MUST NOT be refused. A guard with `outcome: task` or `outcome: reject` is not applied to a removal.
:::

`outcome: task` stamps a flag; it does not create or route to a task. A workflow [decision](/spec/processes#decision-steps) reads the marker and routes the record - the two constructs compose, and the guard is the part that computes.
