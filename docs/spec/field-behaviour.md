---
title: Visibility, keys, defaults, calculated fields, numbering and sharing
description: Business keys, schema evolution, defaults, calculated fields, document numbering, labels, presentation roles, attachments, share links and role-scoped visibility.
---

# Visibility, keys, defaults, calculated fields, numbering and sharing

Part of the chapter [Entities & fields](/spec/entities).

## unique: ignoreCase — a key in any letter case

`unique: true` compares a value exactly, so `QALT1` and `qalt1` are two values. A login name or an e-mail address is one value in any letter case; declare its key so:

```yaml
- { name: username, type: string, length: 64,  unique: { ignoreCase: true } }
- { name: email,    type: string, length: 320, format: email, unique: { ignoreCase: true } }
```

A value another record holds in any letter case is refused, as an exact repeat is. The stored value keeps the case it was written in; storing it lower-cased is `normalize: lower`, the explicit choice where the spelling does not matter. `unique: true` is the same as `unique: {}`.

::: info Normative
`unique` MUST accept `true`, `false` or a mapping; a mapping MUST make the field unique, and `unique: true` MUST mean the same as an empty mapping. `ignoreCase: true` on a field that is not `string` or `text`, and an unknown key inside the mapping, MUST be reported as authoring errors. With `ignoreCase: true`, a conforming generator MUST refuse a write that gives the field a value another record holds when both are compared ignoring letter case and leading and trailing whitespace, with the refusal an exact repeat gets, on every write of the record through the generated application. It MUST store the value as written, and MUST NOT refuse a record whose stored value is exactly the value being written. A field without `ignoreCase` MUST generate byte-identical output. On a `multilingual: true` entity the comparison MUST be made with the other records' stored values, never with their translations, so the answer does not depend on the language the writer reads in. The same holds for `checks: duplicate`, in its warning and in its refusal at a status gate.
:::

## unique — a business key over more than one field

`unique: true` on a field constrains one column. When what makes a row unique spans several,
declare it on the entity instead:

```yaml
entities:
  - name: TenantApplication
    unique:
      - { fields: [tenant, application], message: "This application is already provisioned for the tenant" }
```

`fields` names fields or to-one relations of the same entity; a to-one relation contributes its
foreign-key column. The key is the combination of those columns - the declared order is how it
reads, and a conforming implementation is not required to give it any physical meaning. `message` is what a caller is told when a
write collides; omitted, an implementation derives one from the names.

A key may name a single to-one relation. It says that at most one row references each target - one
shop per company: `unique: [{ fields: [Company], message: "This company already has a shop" }]`.

::: info Normative
The key MUST be enforced by the data store, so that it holds for every writer — a form, an import,
an arriving message, a scheduled creation — and not only for the ones that route through the
application.
A colliding write MUST be reported as a conflict that a caller can distinguish from a generic
failure, carrying the authored `message` when one was given.
Every name MUST resolve to a field or a to-one relation of the same entity; a to-many MUST be
rejected, having no column on this side to constrain.
A key naming a single field MUST be rejected, naming the field-level `unique` it duplicates. A key
naming a single to-one relation MUST be accepted, and constrains that relation's column alone.
A name repeated within one key, and a key declared twice on one entity, MUST be rejected.
An implementation is NOT required to add the constraint to a table that already exists.
:::

## renamedFrom / dropped — evolving a table that already holds data

An entity's table outlives the version of the file that created it. Once the application holds
data, renaming a field and retiring one look alike from the file alone - a name disappears and,
for a rename, another appears - so the file says which it is:

```yaml
entities:
  - name: Invoice
    dropped: [legacyCode]
    fields:
      - { name: id, type: integer, primaryKey: true, generated: true }
      - { name: issueDate, type: date, renamedFrom: invoiceDate }
```

`renamedFrom:` on a field names the field it was called before. Applying the file renames the
stored column, so the existing values move with the new name instead of staying behind in the old
column while the new field starts empty. It acts only while the old column exists and the new one
does not, so it is harmless to leave in the file after the rename has run.

`dropped:` on an entity lists former field and to-one relation names whose columns applying the
file removes, data included. It is the explicit contract step of an expand/contract change: a field
is first removed from the file - its column and values are kept - and dropped once nothing reads it
any more.

A field simply deleted from the file is **not** dropped: its column and its values are kept.

::: info Normative
Applying a file MUST NOT remove the stored column, or the values, of a field or to-one relation
that the file no longer declares, unless its name is listed under the entity's `dropped:`; a name
listed there MUST have its column removed, values included. For a field declaring `renamedFrom:`,
while the column of the former name exists and the field's own does not, applying the file MUST
make the former column's values readable under the field's name; once either condition no longer
holds, `renamedFrom:` MUST have no effect.

Each of the following MUST be reported as an authoring error: a `dropped:` name or a
`renamedFrom:` source that the entity still declares as a field or a relation, compared by the
column the name maps to; a field `renamedFrom` its own name; a `renamedFrom:` source also listed
under `dropped:`; two fields `renamedFrom` the same name; and an empty name in either key.
:::

## defaultValue — field defaults

`defaultValue` states what a field holds when nobody supplies a value:

```yaml
fields:
  - { name: hours,    type: decimal, required: true, defaultValue: 8 }
  - { name: billable, type: boolean, defaultValue: true }
```

It has three effects at once, which are deliberately one key rather than three:

- it is the **column default**, so a row inserted without the column gets it;
- it **satisfies `required`**, so the caller is not asked for a value the model already guarantees;
- it **seeds a new row in the UI**, so an editor opens on the default instead of on a blank.

::: info Normative
A generator MUST apply the default when creating a new record and MUST NOT re-apply it to an existing one: a value the user cleared is a value the user chose, and re-defaulting it on the next edit would silently undo an intentional change. The default is a *starting value*, not a constraint — the user may replace it, and nothing revalidates a stored row against it. On a to-one relation the equivalent key is [`init`](/spec/relations), which names a seeded record.
:::

A default is what makes a bulk affordance one action rather than several: a dialog that creates one line per working day is only useful if the line it creates already carries the usual values.

## Calculated fields

A field value can be derived instead of entered:

- **`calculatedOnCreate` / `calculatedOnUpdate`** — an expression assigned to the property. Prefer a **neutral arithmetic expression** for numeric totals (`"Quantity * Price"`, `"round(Net * 0.2, 2)"`): the server evaluates it and the UI previews it live with the same evaluator. Date helpers such as `daysBetween`, `businessDaysBetween` and `monthsBetween` are available.

```yaml
- { name: net,  type: decimal, calculatedOnCreate: "Quantity * Price", calculatedOnUpdate: "Quantity * Price" }
- { name: days, type: decimal, readOnly: true, calculatedOnCreate: "businessDaysBetween(FromDate, ToDate)" }
```

- **`calculatedActionOnCreate` / `calculatedActionOnUpdate`** — a server-side call-out for logic beyond an expression. The value names a hand-written component; the intent emits no code for it. It runs server-side only (no live preview) and takes precedence over an expression on the same slot. To reference it by simple name, declare `imports:` on the entity:

```yaml
entities:
  - name: Invoice
    imports: |
      import example.invoices.InvoiceBarcodeAction;
    fields:
      - { name: barcode, type: string, calculatedActionOnCreate: InvoiceBarcodeAction }
```

The implementation lives in the project's **custom** (escape-hatch) folder, never in the generated folder. For document numbers, use the first-class [`number`](#document-numbering) attribute instead of a calculated action.

A calculated action is part of the record a write would store, so the write's [checks](/spec/checks#checks-declarative-validations) see what it derives - a `duplicate` over a field an action fills is asked on a create that left the field out. The action is therefore a computation, not a side effect.

::: info Normative
A generator MUST evaluate the create-time and update-time checks against the record with its calculated actions applied, as with its calculated expressions, in declaration order, an action taking precedence over an expression on the same slot; the submitted record MUST NOT be changed by that evaluation. An action MAY be invoked more than once for one write, and for a write that is then refused, so it MUST compute its value from the record and change nothing else: no write, no message, no number drawn from a series.
:::

An action that derives a field whatever the request carries does not hide the request's value from the checks. A value the request sends for such a field is judged as well, in the record it was sent for: a timesheet sent with project A and the customer of project B is refused by the `agree` on its customer, not stored with A's customer and answered as a success. A request that leaves the field out, or sends the derived value, is judged once; an update that sends the stored value back is judged on the derived value alone, because a form sends the whole record. A value no check refuses is replaced by the derived one.

::: info Normative
When a request carries a value of its own for a field a calculated action derives, a generator MUST also evaluate the refusing checks against the record as it will be stored with that value in place, and MUST refuse the write when one of them fails. On a create a value is the request's own when it is present and differs from the derived value; on an update when it is present and differs from both the derived value and the stored one. Numeric values MUST be compared by amount. A `readOnly` field's value in a request is never the request's own. A value no check refuses MUST be replaced by the derived value, and the calculated actions MUST NOT be invoked again for this evaluation.
:::

### roundTo - an amount in its currency's minor units

A money amount is stated in a currency, and a currency has its own number of decimals: none for a yen, two for a euro, three for a dinar. A column's `scale` is one number for every row, and an expression cannot read the currency, so a yen invoice line of 3 x 333.33 would store 999.99. `roundTo:` names where the record finds the digits:

```yaml
- name: SalesInvoice
  fields:
    - { name: total, type: decimal, scale: 4, aggregate: true, roundTo: Currency.rounding }
  relations:
    - { name: Currency, kind: manyToOne, to: Currency }
- name: SalesInvoiceItem
  fields:
    - { name: net, type: decimal, scale: 4, roundTo: SalesInvoice.Currency.rounding,
        calculatedOnCreate: "Quantity * Price", calculatedOnUpdate: "Quantity * Price" }
```

The yen line stores 1000. A value the caller sends, a calculated value and a document total are all rounded half up to those decimals before checks, roll-ups and aggregates read them. A calculated value is evaluated straight to them, so 0.495 is 0 in a currency without minor units, not 1.

::: info Normative
`roundTo:` is valid on a `decimal` field that is not the primary key. It is a path of to-one relations from the record ending in an integer field; a relation to another model may only be the last relation. The value is rounded half up to that many decimals, never to more than the field's `scale`, and to the `scale` when the path reaches no value (no currency chosen). A value with more decimals is rounded, not refused. Give a money column a `scale` at least the largest number of decimals any currency it holds has.
:::

### follows - a date that follows another date

A term is a default a person may overrule: an invoice is due the customer's days after its date, unless this invoice was agreed otherwise. A calculated field cannot say that - a create-time one fills the date once and never follows a later change, an update-time one follows and makes the field read-only - and `dependsOn` copies a value, it does not add days to a date. `follows:` on a `date` field states the default as one function:

```yaml
- name: Customer
  fields:
    - { name: dueDays, type: integer }
- name: Invoice
  fields:
    - { name: date, type: date }
    - { name: due,  type: date, follows: "addDays(date, Customer.dueDays)" }
  relations:
    - { name: Customer, kind: manyToOne, to: Customer }
```

The first operand is a date field of the same entity. The second is the days: an integer field of the entity (`addDays(sentOn, graceDays)`), or an integer field of the record one of its to-one relations points at. Names are written as declared.

- **In the form**, the due date appears as soon as the date and the customer are known and moves when either changes, before the save. Once the user enters a due date of their own it stays; emptying the field makes it follow again. A stored record whose due date equals the computed one still follows, any other date is the user's.
- **On a write**, the field is filled only when it arrives empty: a create that leaves it out stores the computed date, and a date that is sent is stored as sent.
- **On an update that leaves the field out** (or sends it empty), the stored date is kept while its inputs - the date and the days, or the relation the days are read through - are unchanged, and when it is the user's own: it differs from what the *stored* inputs give. Otherwise it was computed, and it is computed again.
- **A missing input** - no date, no customer, a customer without days - computes nothing: a create leaves the field as it is, an update that empties an input empties a computed date with it, and a `required` date then refuses the write.
- **A form that shows the date without previewing it** sends it empty when an input changed and the user did not set the date in this edit, so that the write decides.

For a customer with 10 days:

| Stored invoice | Stored due | Update | Due afterwards |
| --- | --- | --- | --- |
| 1 March | 11 March (computed) | date 1 April | 11 April |
| 1 March | 11 March (computed) | date emptied | none |
| 1 March | 20 March (the user's) | date 1 April | 20 March |
| 1 March | any | date 1 April, due 5 April | 5 April |

A date the user set that equals the computed one counts as computed. A change of the customer's days alone does not move a stored date.

::: info Normative
`follows:` is valid on a `date` field, as `addDays(<date field>, <days>)`: the first operand another `date` field of the same entity, the second an integer field of the entity or `<to-one relation>.<integer field>`. Any other expression, an operand of another type, and `follows:` on the primary key, on a generated field, or beside `readOnly`, `aggregate`, a calculated expression or action, `dependsOn`, `defaultValue`, `stampOn` or `fixedAfterCreate` are authoring errors. A write MUST store the date plus the days when the field arrives empty and both inputs have a value, MUST NOT replace a date the caller sent, and on an update that leaves the field out MUST keep the stored date when neither input changed or when it differs from what the stored inputs give, and MUST otherwise store what the changed inputs give, or no date while one has no value. The write's checks read the completed record. A generated form that edits the field MUST recompute it when an input changes while it is empty or holds the date the form last computed, and MUST NOT change it once it holds another date. A generated form that shows the field without previewing it MUST send it empty on an update that changes an input, unless the user set the date in that edit.
:::

## Document numbering

`number:` turns a string field into a platform-numbered document field. The platform owns a **gap-free sequence per series** and stamps the field automatically - no hand-written number generator. The intent declares only a **reference to a series** - never how the number looks.

```yaml
# stamped on create (the number exists the moment the record is saved):
- { name: Number, type: string, number: { series: Proforma, stampOn: create } }

# partitioned per company, stamped at a modeled issue step:
- name: Number
  type: string
  number:
    series: Sales Invoice   # documents sharing one legal range pass the same series
    per: Company            # optional: a to-one relation whose value partitions the sequence
    stampOn: issue          # create | issue
```

- **`series`** (mandatory) — the sequence identity. Give several document types the **same series** to share one running number (a sales invoice, a credit note and a debit note drawing from one legal range).
- **`per`** (optional) — the name of a to-one relation of the entity whose value **partitions** the series, or a **list** of them (`per: [CashDesk, Kind]`): each distinct combination of values owns its sequence, prefix and width. The canonical use is `per: Company` — two legal entities in one deployment each owe their own sequential range and must never share a counter; `per: [CashDesk, Kind]` keeps one range per cash desk and kind of order. A single name is the one-element list. The values select which sequence to draw from; they never appear in the number. A status relation cannot partition a series, and a relation is listed once. The number is unique within its partition: the key is every listed relation followed by the number.
- **`stampOn`** — `create` stamps the real number on insert; `issue` puts a placeholder on the field at create and stamps the real number when the process reaches the wired step, or when a transition declaring [`stamp: number`](/spec/transitions-and-postings#stamp-the-transition-issues-the-document-number) moves the record. Stamping is **idempotent** - re-issuing after an amend keeps the same number.

A series partitioned a different way until now keeps its numbers: **a partition new to the series continues from the next free number of its own rows** — the highest sequence already stored for that combination of values (the digits after the series prefix; a placeholder or a number of another prefix does not count) plus one — instead of starting from the series' initial counter. Re-partitioning `per: CashDesk` to `per: [CashDesk, Kind]` therefore leaves every issued number as it is, and a desk whose receipts hold 1 and 3 and whose one payment holds 2 numbers its next receipt 4 and its next payment 3. A partition that holds no numbers starts from the series' initial counter, as before.

A series partitioned by several relations declares one partition source per relation, in the order of `per:`, as a list: `"partitions": [{"table": "CASH_DESK", "key": "DESK_ID", "label": "DESK_NAME"}, {"table": "ORDER_KIND", "key": "KIND_ID", "label": "KIND_NAME"}]`. The settings surface labels a partition by the relations' labels joined with ` / ` ("Main desk / Cash receipt order").

### The series is configuration, not model

A number series is a **deployment-level business object**, not a module asset. A number renders as **a literal prefix plus the sequence zero-padded to a total width** (`SI00000042`) — there is no token grammar. Neither the prefix nor the width is authored in the intent: baking a format into the model would force a market that numbers documents differently to fork and regenerate the application.

Instead, a module ships a **series declaration** — a requirement, exactly as it declares the roles it needs: "I need series X; if this deployment has none yet, provision it with this default prefix and width" (in the reference implementation a `.numbers` file at the project root):

```json
{"series": [{"name": "Sales Invoice", "prefix": "SI", "size": 10}]}
```

Declaring never overwrites: an existing series keeps its live counter and whatever shape its administrators configured. Two modules may declare the same series only **identically** (a shared range provisions once); a differing re-declaration is an error naming both declarations. Removing a module never removes a series or its counter — allocated ranges are business history.

Sequences are **continuous and never auto-reset**. A jurisdiction that restarts numbering each year does it by an administrator setting the prefix and the next value (e.g. prefix `2027-`, next `1`, in January) — visible and auditable, rather than a hidden reset rule that could mint the same number twice. Allocating from a series no declaration provisioned is an error — a document must never carry a number in a shape nobody chose.

The field is read-only in the UI. Each series' prefix, total width and next value are visible and adjustable per deployment in the generated application's document-numbering settings.

## label — a stored display name

A stored, read-only `Name` recomputed on every write, so lookups and dropdowns show a meaningful label instead of a raw id:

```yaml
- name: SalesInvoice
  label: "{Number} - {Date|yyyy MMMM} - {Customer.name}"
```

Tokens are the entity's own fields or **one-hop** to-one relation properties (`{Customer.name}`); `|format` is a date pattern for temporal values. Deeper paths are rejected — compose by referencing the related entity's own label (`{Parent.Name}`). It is not allowed next to an authored `name` field, and a token must never reference a `sensitive` field.

## function — the presentation role

Optional, and authoritative when set; inferred from structure otherwise.

```yaml
- name: SalesInvoice
  function: Document        # header + line items + status pill + totals
- name: SalesInvoiceItem
  function: DocumentItem    # its line items (no "*Item" naming needed)
```

Entity roles: `Document`, `DocumentItem`, `Master`, `Detail`, `List`, `Setting`, `Calendar`, `Attachment`, `Snapshot`. Field role: `DocumentTitle`. Relation role: `EntityStatus` (a managed status badge). `Board`, `Gantt` and `Timeline` are reserved and rejected until those presentations are supported.

**A `DocumentTitle` is not necessarily platform-assigned.** Paired with [`number`](#document-numbering) the platform assigns the value and presents the field read-only. WITHOUT a `number` the title is authored by the user — the counterparty's own reference on an incoming document, for instance — and the create page must offer it as an editable control like any other field. Treating every title as assigned leaves a required field with no way to fill it, and the record cannot be created at all.

## Attachments and snapshots

Two `function` roles attach **files** to a record. Both are composition children of the record they belong to.

**`function: Attachment`** gives the master a *Files* panel — upload, download, delete. The entity's rows carry the file metadata; the binary content lives in the platform's document store:

```yaml
- name: CaseAttachment
  function: Attachment
  relations:
    - { name: Case, kind: manyToOne, to: Case, composition: true, required: true }
```

**`function: Snapshot`** is the immutable, **versioned printed copy** of a document master — the frozen artefact regulations and audits want. Each generation renders the master through its [print template](/spec/views-and-print#printable-documents) and stores the result as the next version; the copies appear in the same panel, download-only (never uploaded or deleted by the user):

```yaml
- name: SalesInvoiceCopy
  function: Snapshot
  relations:
    - { name: SalesInvoice, kind: manyToOne, to: SalesInvoice, composition: true, required: true }
```

A snapshot requires a **document** master (only a document has a print template to render from). Minting a copy is wired into the workflow: bind the generated snapshot handler (named `<Master>SnapshotGenerator`) as the `delegate:` of a [service task](/spec/processes#service-tasks) at the step that finalises the document — typically right after *issue*. Re-issuing after an amendment keeps the document's number and mints the next version, which pairs naturally with [`immutableWhen`](/spec/lifecycle#immutablewhen-immutable-user-write-immutability) and an issue-stamped [document number](#document-numbering).

The **language** a copy is minted in is a knob on the snapshot child — `language: <code>` fixes the print-template language, or `languageFrom: <relation>.<field>` reads it per record from a one-hop path on the document master (a to-one relation and a string field of its target holding the code — the customer decides the language their invoice is issued in; the path may cross model boundaries like any other reference):

```yaml
- name: SalesInvoiceCopy
  function: Snapshot
  languageFrom: customer.language
  relations:
    - { name: SalesInvoice, kind: manyToOne, to: SalesInvoice, composition: true, required: true }
```

The two knobs are mutually exclusive. Absent both — or when the resolved value is blank — the mint falls back to the first entry of the application's configured language set, resolved at mint time. An unresolvable `languageFrom` path is a generation error, never a silent wrong-language copy. Interactive printing is a separate concern: the print action always renders **live** current data in the language the user picks, while the snapshot panel serves the frozen issued copies — the two coexist on the document's page.

## share — an issued document through a link

A customer or a supplier has no account in the application, and a document they must read cannot
always travel as a mail attachment: a link is what goes through a messenger or a text message, and
what a mail body can carry instead of a large file. `share:` on a document entity declares that the
**issued copy** of its records may be opened through a link a user creates on the record and sends
on:

```yaml
- name: SalesInvoice
  function: Document
  share:
    when: "status == ISSUED"      # required - only a record in this state can get a link
    copy: SalesInvoiceCopy        # required - the function: Snapshot child whose stored file is served
    serves: created               # optional - created (the default) or latest
    roles: [SalesInvoiceShare]    # required - who may create and revoke links; [] admits nobody
    expiresAfterDays: 0           # optional - 0 (the default) = permanent
    expiry:                       # optional - the first entry the record meets sets the life
      - { when: "Customer.Kind == 2", days: 30 }
```

| Key | Meaning |
| --- | --- |
| `when` | required - a record condition (`<property> ==\|!= <literal>`, a status by its seeded name); only a record in this state can have a link |
| `copy` | required - the [`function: Snapshot`](#attachments-and-snapshots) composition child of this entity whose stored file a link serves |
| `serves` | optional - which stored copy a link serves: `created`, the default, the copy that was the newest when the link was created; `latest`, the record's newest stored copy whenever the link is opened - see *Which copy* below |
| `roles` | required - the roles, declared under [`permissions`](/spec/roles-and-tools#permissions), that may create and revoke links; an empty list admits nobody, the administrator included |
| `expiresAfterDays` | optional - the life of a new link in whole days, 0 to 3650; 0, the default, is permanent |
| `expiry` | optional - a list of `{ when, days }`: a link created while the record meets an entry's `when` lives that entry's `days` (the first that holds); `expiresAfterDays` otherwise - see *Life by record* below |

**Life by record.** One life for every link of an entity is often wrong: the same invoice type is addressed to a
business, whose link may stay, and to a private individual, whose document carries a home address
and should not be reachable for ever. `expiry` reads the life from the record. Each entry pairs a
condition with a number of days; when a link is created, the first entry whose condition holds for
the record gives the link its life, and `expiresAfterDays` covers every record no entry matches.
The condition is one `<property> ==|!= <literal>` term or a list of them, all of which must hold,
over the record's own field or to-one, or one hop away over a to-one relation - such as the
customer's kind, whose target may belong to another model (a nomenclature seeded there is named by
its numeric id). The life is fixed when the link is created and stays with the link.

**Which copy.** An invoice is issued once, and its link serves what was issued. A knowledge-base
article, a procedure or a price list is revised and published again under the same number, and its
readers hold a link they expect to read the current text through. `serves: latest` makes a link follow
its record: each open serves the newest copy the record has stored, so a re-publish reaches every link
already handed out. The link still serves a stored copy only, never the live record, so a revision in
progress is not readable until its copy is stored.

Sharing is declared, never configured. The entities whose documents an anonymous reader may ever
receive are exactly those that carry a `share:` block, so the question is answered by reading the
intent; an entity without the block has no links and no way to get one.

- **A link exists only because a user created it** on a record that is in the `when` state and has
  a stored copy. Issuing the document, or minting its copy, creates none.
- **The link carries a random token** unrelated to any identifier of the record. Only a hash of it
  is stored, and the link is disclosed once, when it is created.
- **A link serves one stored file, fixed when the link is created**: the record's newest copy at
  that moment. Opening it serves that file and nothing else - never the live record, a new render,
  another file or a listing. What the reader sees is what was issued; a copy minted later, after
  an amendment, is reached only through a new link - unless the entity declares `serves: latest`,
  and then every open serves the record's newest stored copy. A stored PDF is displayed inline; a
  stored file of any other type is sent as a download.
- **A token that does not answer** - unknown, expired, revoked, created in another tenant - gets
  one and the same not-found answer.
- **A link can be revoked** at once, and may expire `expiresAfterDays` after it was created.
- **A record that leaves the `when` state loses its links for good**, whoever moved it: a voided
  invoice is not readable any more, and bringing the record back into the state revives none of
  them - a new link is somebody's decision.
- **A link records** who created it and when, who revoked it and when, how often it was opened
  and when it was last opened. Every opening is recorded with its time, the link, the remote
  address and the user agent.

A link is a bearer credential - whoever holds it reads the document. That is why a
[personal](/spec/roles-and-tools#personal-and-partner-surfaces) entity (one that carries a `personal: true`
relation, or whose composition ancestor does) cannot declare `share:`: a payslip or an employment
contract stays behind sign-in, and a notification about it carries `{recordUrl}`.

A deployment may let a tenant switch sharing off and shorten the life of new links. Neither setting
can enable sharing for an entity that does not declare it, or lengthen a declared life.

Not part of the construct: a notify placeholder resolving to a share link, payment or acceptance on
the page a link opens, a second factor on a link, sharing a report or an arbitrary file.

::: info Normative
**Declaration.** `share:` MUST declare `when`, `copy` and `roles`; a block missing any of them MUST
be rejected when the model is read. `when` MUST be a record condition that guards a field or to-one
relation of the declaring entity. `copy` MUST name an entity of the same model that declares
`function: Snapshot` and is a composition child of the declaring entity, and the declaring entity
MUST be a printable document; any other `copy` MUST be rejected. Every entry of `roles` MUST be a
role declared under `permissions`. `serves`, when present, MUST be `created` or `latest`; omitted,
it is `created`. `expiresAfterDays`, when present, MUST be a whole number from 0
to 3650; omitted, it is 0. `expiry`, when present, MUST follow *Life by record*. `share:` on an entity that carries a `personal: true` relation, or whose
composition ancestor carries one, MUST be rejected.

**Opt-in.** A conforming generator MUST NOT make any file of an entity that declares no `share:`
reachable through a share link, and MUST NOT offer a setting that does. A deployment MAY let a
tenant disable sharing or shorten the life of new links; such a setting MUST NOT enable sharing for
an undeclared entity or lengthen a declared life.

**Creating a link.** A link MUST be created only by an explicit request of an authenticated caller
holding one of the declared `roles`, on a record that is in the `when` state and has a stored copy;
any other request MUST be refused. An empty `roles` list MUST admit no caller, whatever other roles
the caller holds. Issuing a document or minting its copy MUST NOT create a link.

**The token.** A link MUST carry a token of at least 128 bits drawn from a cryptographically secure
random source, independent of every identifier of the record. Only a hash of the token MUST be
stored, and the link MUST be disclosed once, in the answer that creates it.

**Opening a link.** A link is opened at an unauthenticated URL carrying the token. The file a link
serves MUST be an immutable stored copy of the link's own record. Under `serves: created`, or
without `serves`, it MUST be fixed when the link is created - the record's newest `copy` entry at
that moment; a copy minted later is served only through a new link. Under `serves: latest` it MUST
be the record's newest stored `copy` entry at the moment of each open, read only after the record
was found in its `when` state; a record without one MUST receive the not-found answer. The answer
MUST be that file and nothing else - never the live record, a new render, another record's file or
a listing. A PDF SHOULD be displayed inline, and a stored file of any other type SHOULD be sent as a
download. A token MUST resolve only within the tenant its link was
created in. A token that is unknown, expired, revoked, presented in another tenant, or whose file no
longer exists MUST receive one and the same not-found answer, indistinguishable between those cases.
Opening a link MUST NOT read or create an authenticated session and MUST NOT change any record,
process or task. The answer SHOULD forbid caching and indexing and SHOULD withhold the referrer.

**Revocation and expiry.** A caller holding one of the declared `roles` MUST be able to revoke a
link, and a revoked link MUST stop answering immediately, on every node of a deployment and across
restarts. A link whose life has elapsed MUST stop answering; expiry MUST be enforced by the server.

**Life by record.** `expiry`, when present, MUST be a non-empty list whose every entry declares
`when` and `days` and no other key. `when` MUST be one `<property> ==|!= <literal>` term or a list
of them, read off the declaring entity: a field or to-one relation of the entity, or a one-hop
`<Relation>.<field>` over a to-one relation; a term that does not resolve, walks more than one hop,
crosses a relation that is not a to-one, or compares a literal that is not a value of the compared
type MUST be rejected, and a status name MUST resolve against the nomenclature of the relation it
names. `days` MUST be a whole number from 0 to 3650. When a link is created - by a user's request or
by a notify block - its life MUST be the `days` of the first entry, in declared order, whose every
term holds for the stored record at that moment, and `expiresAfterDays` when none does; 0 is a
permanent link. The life MUST NOT be taken from the request, and MUST NOT change once the link is
created. A deployment setting that shortens the life of new links MUST apply to that life exactly
as to `expiresAfterDays`, and MUST NOT lengthen it.

**Leaving the state.** A link of a record that is no longer in the `when` state MUST NOT answer,
whatever moved the record out of it, and MUST be revoked permanently: a record that returns to the
state MUST NOT regain it.

**Audit and throttling.** An implementation MUST record who created a link and when, who revoked
it and when, and each opening of it with its time, the link, the remote address and the user agent. The record's users holding
one of the `roles` MUST be able to see each link's state, expiry, number of openings and last
opening. The unauthenticated URL MUST be rate limited per remote address and per link, and an
address that repeatedly presents tokens that do not answer MUST be refused for a time.
:::

## share — an issued document through a link

A customer or a supplier has no account in the application, and a document they must read cannot
always travel as a mail attachment: a link is what goes through a messenger or a text message, and
what a mail body can carry instead of a large file. `share:` on a document entity declares that the
**issued copy** of its records may be opened through a link a user creates on the record and sends
on:

```yaml
- name: SalesInvoice
  function: Document
  share:
    when: "status == ISSUED"      # required - only a record in this state can get a link
    copy: SalesInvoiceCopy        # required - the function: Snapshot child whose stored file is served
    roles: [SalesInvoiceShare]    # required - who may create and revoke links; [] admits nobody
    expiresAfterDays: 0           # optional - 0 (the default) = permanent
```

| Key | Meaning |
| --- | --- |
| `when` | required - a record condition (`<property> ==\|!= <literal>`, a status by its seeded name); only a record in this state can have a link |
| `copy` | required - the [`function: Snapshot`](#attachments-and-snapshots) composition child of this entity whose stored file a link serves |
| `roles` | required - the roles, declared under [`permissions`](/spec/roles-and-tools#permissions), that may create and revoke links; an empty list admits nobody, the administrator included |
| `expiresAfterDays` | optional - the life of a new link in whole days, 0 to 3650; 0, the default, is permanent |

Sharing is declared, never configured. The entities whose documents an anonymous reader may ever
receive are exactly those that carry a `share:` block, so the question is answered by reading the
intent; an entity without the block has no links and no way to get one.

- **A link exists only because a user created it** on a record that is in the `when` state and has
  a stored copy. Issuing the document, or minting its copy, creates none.
- **The link carries a random token** unrelated to any identifier of the record. Only a hash of it
  is stored, and the link is disclosed once, when it is created.
- **A link serves one stored file, fixed when the link is created**: the record's newest copy at
  that moment. Opening it serves that file and nothing else - never the live record, a new render,
  another file or a listing. What the reader sees is what was issued; a copy minted later, after
  an amendment, is reached only through a new link. A stored PDF is displayed inline; a stored
  file of any other type is sent as a download.
- **A token that does not answer** - unknown, expired, revoked, created in another tenant - gets
  one and the same not-found answer.
- **A link can be revoked** at once, and may expire `expiresAfterDays` after it was created.
- **A record that leaves the `when` state loses its links for good**, whoever moved it: a voided
  invoice is not readable any more, and bringing the record back into the state revives none of
  them - a new link is somebody's decision.
- **A link records** who created it and when, who revoked it and when, how often it was opened
  and when it was last opened. Every opening is recorded with its time, the link, the remote
  address and the user agent.

A link is a bearer credential - whoever holds it reads the document. That is why a
[personal](/spec/roles-and-tools#personal-and-partner-surfaces) entity (one that carries a `personal: true`
relation, or whose composition ancestor does) cannot declare `share:`: a payslip or an employment
contract stays behind sign-in, and a notification about it carries `{recordUrl}`.

A deployment may let a tenant switch sharing off and shorten the life of new links. Neither setting
can enable sharing for an entity that does not declare it, or lengthen a declared life.

Not part of the construct: a notify placeholder resolving to a share link, payment or acceptance on
the page a link opens, a second factor on a link, sharing a report or an arbitrary file.

::: info Normative
**Declaration.** `share:` MUST declare `when`, `copy` and `roles`; a block missing any of them MUST
be rejected when the model is read. `when` MUST be a record condition that guards a field or to-one
relation of the declaring entity. `copy` MUST name an entity of the same model that declares
`function: Snapshot` and is a composition child of the declaring entity, and the declaring entity
MUST be a printable document; any other `copy` MUST be rejected. Every entry of `roles` MUST be a
role declared under `permissions`. `expiresAfterDays`, when present, MUST be a whole number from 0
to 3650; omitted, it is 0. `share:` on an entity that carries a `personal: true` relation, or whose
composition ancestor carries one, MUST be rejected.

**Opt-in.** A conforming generator MUST NOT make any file of an entity that declares no `share:`
reachable through a share link, and MUST NOT offer a setting that does. A deployment MAY let a
tenant disable sharing or shorten the life of new links; such a setting MUST NOT enable sharing for
an undeclared entity or lengthen a declared life.

**Creating a link.** A link MUST be created only by an explicit request of an authenticated caller
holding one of the declared `roles`, on a record that is in the `when` state and has a stored copy;
any other request MUST be refused. An empty `roles` list MUST admit no caller, whatever other roles
the caller holds. Issuing a document or minting its copy MUST NOT create a link.

**The token.** A link MUST carry a token of at least 128 bits drawn from a cryptographically secure
random source, independent of every identifier of the record. Only a hash of the token MUST be
stored, and the link MUST be disclosed once, in the answer that creates it.

**Opening a link.** A link is opened at an unauthenticated URL carrying the token. The file a link
serves MUST be fixed when the link is created and MUST be an immutable stored copy - the record's
newest `copy` entry at that moment; a copy minted later is served only through a new link. The
answer MUST be that file and nothing else - never the live record, a new render, another file or a
listing. A PDF SHOULD be displayed inline, and a stored file of any other type SHOULD be sent as a
download. A token MUST resolve only within the tenant its link was
created in. A token that is unknown, expired, revoked, presented in another tenant, or whose file no
longer exists MUST receive one and the same not-found answer, indistinguishable between those cases.
Opening a link MUST NOT read or create an authenticated session and MUST NOT change any record,
process or task. The answer SHOULD forbid caching and indexing and SHOULD withhold the referrer.

**Revocation and expiry.** A caller holding one of the declared `roles` MUST be able to revoke a
link, and a revoked link MUST stop answering immediately, on every node of a deployment and across
restarts. A link whose life has elapsed MUST stop answering; expiry MUST be enforced by the server.

**Leaving the state.** A link of a record that is no longer in the `when` state MUST NOT answer,
whatever moved the record out of it, and MUST be revoked permanently: a record that returns to the
state MUST NOT regain it.

**Audit and throttling.** An implementation MUST record who created a link and when, who revoked
it and when, and each opening of it with its time, the link, the remote address and the user agent. The record's users holding
one of the `roles` MUST be able to see each link's state, expiry, number of openings and last
opening. The unauthenticated URL MUST be rate limited per remote address and per link, and an
address that repeatedly presents tokens that do not answer MUST be refused for a time.
:::

## Setting entities

```yaml
- name: Country
  kind: setting
```

`kind: setting` marks an entity as nomenclature / configuration. It is placed under a global **Settings** area instead of getting its own top-level perspective, and any relation targeting it resolves its dropdown there. Settings are still real entities (own table, seeds, FK columns) — only their UI placement differs.

## Role-scoped field visibility — `visibleTo`

A field is normally as visible as its entity. `visibleTo` narrows one field to the callers holding
**any one** of the listed roles — the salary on an employee, the cost price on an order line, the
credit limit on a customer — without splitting the record into a satellite entity:

```yaml
permissions:
  - { role: Payroll }
  - { role: Administrator }

entities:
  - name: Employee
    fields:
      - { name: id,        type: integer, primaryKey: true, generated: true }
      - { name: name,      type: string,  required: true }
      - { name: dailyRate, type: decimal, visibleTo: [Payroll, Administrator] }
```

Absent (the default), nothing changes: the field is visible to every caller who may read the
entity. The inverse spelling (`hiddenFor:`) is deliberately not part of the format — a deny-list
fails open (a role added later, or misspelled, would see the value); an allow-list fails closed.

::: info Normative
A conforming generator MUST enforce the list where the data leaves the server, never only in the
presentation layer. On a **read**, the property is absent (or null) in every response of every
generated surface — the main one and the scoped ones — unless the caller holds one of the roles;
owning the record, or being the partner it belongs to, grants nothing. On a **write**, a create
ignores the submitted value and an update keeps the stored one — the rest of the write is
legitimate and MUST NOT be refused for carrying a field that is not the caller's to set. Where
the format records a field-level [history](/spec/lifecycle#history-the-change-trail), a restricted property's
entries are withheld from a caller who may not read it. A list column over a record's child rows
(`list: [name, skills.skill]`) is answered only to a caller who may read the child entity and the
property shown and, for a to-one property, its target and the target's label; for any other caller
it is absent or null, never an empty list, which means a record without children. A derived value fed by a restricted field
(a [roll-up](/spec/totals#rollups-denormalised-parent-totals), an aggregated master total, a
[keyed aggregate](/spec/totals#aggregates-keyed-cross-entity-totals)) inherits the same allow-list unless it
declares its own — a sum of hidden figures is that figure one entity out. The generated UI SHOULD
omit the column or input for a caller who cannot read the field, and MUST derive that from what
the server actually withheld, not from a role list evaluated in the client.
:::

Edge rules: every listed role must be granted by the file's [`permissions`](/spec/roles-and-tools#permissions) (a role
nothing grants hides the field from everybody, which is a typo far more often than an intention);
an empty list is rejected rather than read as "no restriction"; the primary key, the entity's
`identity` field and a document-title field cannot be restricted (hiding them breaks the page, not
the figure); a restricted field cannot be a [`label`](#label-a-stored-display-name) token. A
**report** over a restricted field is a warning, not a rejection — a report carries no field-level
scoping, so the author is told which report re-serves which figure and scopes the report's own
roles accordingly. `sensitive` and `visibleTo` are independent and compose: the first is about a
surface, the second about a role. A relation (a foreign key) cannot be restricted this way.
