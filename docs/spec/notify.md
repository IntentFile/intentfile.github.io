---
title: Notifications and the notify block
description: E-mail on an event, and the notify block shared by notifications, schedules, transitions and process steps.
---

# Notifications and the notify block

Part of the chapter [Declarative glue](/spec/glue).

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

Add **`attach: print`** and the message carries the record's **own document** — the record rendered through its [print template](/spec/views-and-print#printable-documents) and attached. This is the declarative form of the most common outbound action a business document has: the invoice to its customer, the payslip to its employee, a reminder that carries the invoice it is about.

The **language** of the message: `language:` fixes it; `languageFrom: <relation>.<field>` reads it per record from a one-hop to-one path of the entity the message is about (mutually exclusive with `language:`). Absent both — or when the resolved value is blank — the first entry of the application's configured language set is used at send time. It selects the print template and the language the attached document's own data is read in, both: see [the language of a render](/spec/data-and-naming#the-language-of-a-render).

It is also the language the message's own **texts** are written in. The authored `subject`, `body` and `html` are the default-language texts: a generator seeds them in the default-language translation catalog, one entry per notify block, and the catalogs of the other languages translate them as they translate a label. A message goes out with the texts of its language where the catalog has them and the authored ones otherwise, its `{placeholder}`s filled after the translation is chosen, so a translation may move them. One file therefore serves a Bulgarian and an English counterparty alike, each reading the cover and the document in their own language - and the language of the person whose action sends the message plays no part. A block without an attachment may declare `language:` / `languageFrom:` too, for its texts alone, under the same rules. The translatable values a placeholder interpolates are read as before: whether they follow the message's language is not settled here.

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

### Links back to the application: `{recordUrl}`, `{inboxUrl}`, `{appUrl}`

A notification that cannot be acted on is a notification that gets ignored. "You have an approval waiting" is only useful if it carries the way back to the record, so `subject` and `body` accept three reserved link placeholders alongside the field ones:

| Placeholder | Resolves to |
| --- | --- |
| `{recordUrl}` | the record the message is about, opened in the application |
| `{inboxUrl}` | the recipient's task inbox |
| `{appUrl}` | the application's external base URL — the origin only |
| `{shareUrl}` | a new [share link](/spec/field-behaviour#share-an-issued-document-through-a-link) to the issued copy of the record the message is about — `body` and `html` only |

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

Bind the block to a step after the one that mints the copy, or to a transition that follows it: before the copy exists no link can be made, and the message is not sent.

::: info Normative
`{shareUrl}` MUST be refused at parse time on a notify block whose record's entity declares no `share:`, in a `subject`, inside a `forEach`, and on a `schedules[].notify` whose source is cross-model. When the message is sent, after its recipient is resolved, the implementation MUST create one share link to the record's issued copy under the rules a user's link is created under — the `when` state, a stored copy, the tenant's switch and its cap, the declared `expiresAfterDays` — record the application as its creator with the sending block named, and put the link's absolute URL, built on the configured external address of the application, in its place. When no link can be created the message MUST NOT be sent, and the failure MUST follow the block's delivery contract — `outcome:` and `onNotifyFailed` as for a failed delivery. A message with nobody to send to MUST NOT create a link. An implementation MUST NOT log the URL.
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
