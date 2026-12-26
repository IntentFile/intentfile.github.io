---
title: Integrations, inbound, outbound, imports and exports
description: Outbound HTTP, inbound arrivals, departures on a queue or topic, file imports and exports in an exacting format.
---

# Integrations, inbound, outbound, imports and exports

Part of the chapter [Declarative glue](/spec/glue).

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

The value forms are the ones [`notify`](/spec/notify#notifications) already resolves, deliberately borrowed rather than invented, except that a payload value walks one relation only: a **literal**, a **direct field**, or a **one-hop `relation.field`** of a to-one relation, which the generated sender reads from the related record it loads once. `@config:KEY` reads the configuration, as it does in `url`.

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

Who may run an export is an ordinary [permission](/spec/roles-and-tools#permissions) on its name, read access being the right to obtain the file.

The **signed submission** of the file to an authority — a qualified signature, the upload, the receipt recorded on the run, the correction file a re-export of a filed period produces — is the construct's planned second step and is not part of it yet. Structures beyond header, line and trailer records — nested hierarchies, several row sets in one file, validation against a schema — stay outside it for now.
