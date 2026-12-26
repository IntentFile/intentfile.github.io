---
title: Widgets, views and printable documents
description: Custom dashboard tiles, calendar / range / slot views, chat-threaded documents and the printable document template.
---

# Widgets, views and printable documents

Part of the chapter [Presentation](/spec/presentation).

## widgets — custom dashboard tiles

The dashboard's escape hatch, when the report machinery cannot express the content:

```yaml
widgets:
  - { name: SystemHealth, kind: kpi,  url: /custom/health.js,          icon: activity }  # a number from a REST endpoint
  - { name: SalesFunnel,  kind: page, url: /custom/funnel/index.html }                   # an embedded HTML page
```

`kind: kpi` (default) renders a number tile whose value comes from the developer's REST endpoint; `kind: page` embeds the page in a tile. The `url` must be a same-origin path.

## view — calendar, range, slots

`view:` (with a `calendar:` / `slots:` descriptor) places an entity's records on a time surface:

```yaml
- name: DayAllocation
  view: calendar                          # a month / week calendar of records
  calendar: { start: day, title: note }   # start (date/timestamp) required; end/title/color optional
- name: VacationRequest
  view: range                             # from-to bars (a leave calendar)
  calendar: { start: fromDate, end: toDate }
- name: Appointment
  view: slots                             # a slot-picker booking page
  slots: { start: startTime }
```

`view: calendar` is also expressible as the role alias `function: Calendar`.

### What a booked slot reads as

A slot picker shows the booked slots of the days in view. `slots.title` names what such a slot
reads as, the way `calendar.title` names what an event reads as: a field's value, or for a to-one
relation the label of the record it refers to.

```yaml
- name: Appointment
  view: slots
  slots: { start: at, title: customer }   # a field, or a to-one relation
  relations:
    - { name: customer, kind: manyToOne, to: Customer, required: true }
```

Where the title is empty or its label cannot be read, the slot reads as the entity and the record's
identity. Without `title:`, the entity's one required to-one relation other than `resource` is the
title; with none or several there is none.

::: info Normative
`slots.title`, when present, MUST name a declared field or a to-one relation of the entity, and a violation MUST be reported as an authoring error. A conforming generator MUST label a booked slot with the booking's title - for a to-one relation the referenced record's display label, never its key - and MUST fall back to a label naming the entity and the record's identity when the title is empty or cannot be resolved. When `title` is absent and the entity declares exactly one required to-one relation other than `resource`, a generator MUST use that relation as the title. `title` MUST NOT change which writes the slot window or the booking check refuse.
:::

### A view adds a page

`view: calendar`, `view: range` and `view: slots` **add** a page; they never take one away. The entity keeps the page family its structure already implies — a list, a master-detail, or a document editor — and the view joins it:

| Route | Page |
|---|---|
| `/<Entity>` | the calendar, or the slot picker |
| `/<Entity>/list` | the entity's own browse page (list / master / document list) |
| `/<Entity>/create`, `/<Entity>/<id>/edit` | the entity's own editor |

Both browse pages offer a switch to the other, and choosing a day, an event or a free slot opens the entity's own editor. So a document master may be browsed on a calendar — or booked from a slot picker — and still be edited as a document, with its line items, printing and workflow tasks intact: declaring a view never costs an entity its editing surface. A picker is how a record is *created*; the list or document page is how it is worked with afterwards, and an author needs both.

### What the slot window refuses

The `slots:` window draws the slot picker, and it is also a rule on the records: a create or an update whose start falls on a disabled weekday, outside `open`..`close`, or off the `step` grid counted from `open` is refused, as is one whose start another row already holds (per `resource:` value, when the slots are booked per a relation).

::: info Normative
A refusal of the slot window MUST name the entity, and the resource a slot is booked per, by their labels in the language of the refused request - never by an identifier. A write whose start another row already holds MUST be refused as a conflict (409 where the surface is HTTP), naming the start field as the refused one.
:::

### A document's line items on a calendar

When the entity declaring `view: calendar` is a document's **line-items** child, the document's items pane *is* the calendar instead of the row grid — the shape for a day-grained line, such as a booked day or an allocated hour:

```yaml
- name: Roster
  function: Document
- name: RosterItem
  function: DocumentItem
  view: calendar
  calendar: { start: day, title: Person }
  fields:
    - { name: day,   type: date, required: true }
    - { name: hours, type: decimal, precision: 18, scale: 2 }
```

The document keeps its header, totals and printing; only the items pane changes. Clicking an event edits that line, clicking an empty day adds one with that date filled in. It cannot be combined with `documentItemsLayout: chat`, which claims the same pane.

## documentItemsLayout: chat — conversation threads

A document master can render its line-items child as a chat thread (message bubbles + a composer) instead of an editable items table — support cases, tickets, comment threads. The header, status pill, workflow tasks and print stay as in a normal document:

```yaml
- name: Case
  function: Document
  documentItemsLayout: chat
- name: CaseMessage
  function: DocumentItem
  audit: true                                    # the bubble author + timestamp come from audit
  fields:
    - { name: body,     type: text,    messageBody: true }      # the bubble text (exactly one)
    - { name: internal, type: boolean, messageInternal: true }  # an internal memo (hidden from partners)
```

## Printable documents

Every document (header-items) master — one with an `*Item` composition child — gets a **printable document template** on *Generate*, written in a small layout language and rendered to a document on demand from the entity's own data.

```
doc/Templates/<Entity>/Print/en/standard.print
```

The template is a tree of layout tags (`page`, `header` / `footer`, `section` / `stack`, `row`, `field`, `text`, a `table` bound to the items, `total`, `line`, and `if`), with values as placeholders:

```text
{{document.<Property>}}            the document's own field
{{document.<Relation>}}            a to-one relation's display label
{{document.<Relation>.<Field>}}    a field of a related record
{{<Property>}}                     a line-item field (inside a table bound to the items)
```

### What a relation is printed by

The `document.<Relation>` placeholder and a relation column in a table bound to the items print the target of a to-one relation by its **label**: the one text the application shows that target by wherever a relation is displayed. It is, in this order: the target's `label:` expression; else its `name` field; else its `function: DocumentTitle` field; else its first string field that is not a `text` field. Where the target has neither a `label:` nor a `name` field, the first entry of the relation's `show:` that is a field of the target comes before the last two steps. A field that is `sensitive` or limited by `visibleTo` is not used for the last two steps, because a printed document is read by people it is withheld from.

A target of another model is labelled by what its owner declares, in this order: its `label:` expression or its `name` field; else its `function: DocumentTitle` field; else its first `string` field that is neither `sensitive` nor limited by `visibleTo`. The relation's `show:` is not consulted. A target with none of these has no print label, and its relation is left out and reported as for a target of the same model. The lookup a prompt offers for a to-one input labels a target of another model by the same text.

::: info Normative
A generator labels a to-one relation's target in a printed document by the same property it labels it by on screen, except that a `sensitive` or role-restricted field is never the fallback label, and never prints the target's key in its place. A relation whose target resolves no label is left out of the generated print template, and the generation reports it, naming the document, the relation and what would label the target. A target of another model MUST be labelled in a printed document, and in the lookup a prompt offers, by the `label:` expression or the `name` field its owner declares, else by its `function: DocumentTitle` field, else by its first `string` field that is neither `sensitive` nor restricted by `visibleTo`; the relation's `show:` MUST NOT be consulted for it. Where none of these exists the target has no label: the relation MUST be left out of the generated print template and the generation MUST report it, naming the owning model.
:::

A placeholder may list several paths separated by `|`, and the **first one resolving to a non-blank value** is rendered, left to right:

```text
<field label="Customer">{{document.Customer.NameLocal|document.Customer.Name}}</field>
```

This is the fallback an optional twin field needs. A partner record carries a locally registered name beside its canonical one - filled for some partners and not for others - and a template that had to name a single field printed a hole in the document for every record with the other one filled.

::: info Normative
Every operand resolves by the same rules as a single path, including row-scope resolution inside a table. A value counts as blank when it is null, missing, or whitespace-only. The **last** operand is rendered whatever it holds, so a single path is the one-operand case of the rule and a placeholder whose operands are all blank renders empty - exactly as an unresolved single path does; an existing template is byte-identical until it adopts the syntax. Any number of operands is allowed, and no other syntax is introduced: an operand is a path, never a literal or an expression.
:::

A `table` (or a row-expanding `for`) can **filter** the collection it renders — a declarative value match, never an expression: `filter="<path>"` keeps the rows whose path (resolved per row) is truthy, and adding `match="A | B"` keeps only the rows whose value equals one of the `|`-separated literals. The same `match` on an `if` compares its resolved `source` against the listed values instead of testing truthiness. One bound collection can this way render into several purpose-grouped tables — the two-column payslip (earnings left, deductions right), a journal entry's debit and credit sides, a VAT summary per rate:

```text
<row gap="16">
    <stack>
        <text style="subtitle">Earnings</text>
        <table source="items" filter="Kind" match="BASE | ENTRY">
            <column width="3*" label="Earning">{{Name}}</column>
            <column width="*" align="right" label="Amount">{{Amount}}</column>
        </table>
    </stack>
    <stack>
        <text style="subtitle">Deductions</text>
        <table source="items" filter="Kind" match="CONTRIBUTION | TAX">
            <column width="3*" label="Deduction">{{Name}}</column>
            <column width="*" align="right" label="Amount">{{Amount}}</column>
        </table>
    </stack>
</row>
```

A generator that predates the attributes ignores them and renders all rows — a filtered template never fails on an older platform.

::: info Normative
The print template is written **create-if-absent** and never regenerated over. A printed document is a formatted, audited artefact you adapt by hand, and a newly added model field must not silently appear on an already-designed document.
:::

To add a language, add a file under a sibling language folder (`.../Print/bg/standard.print`); the print action asks which to use when several exist. The chosen language selects the template **and** the language the document's data is read in, so a document rendered in one language is in that language throughout — see [the language of a render](/spec/data-and-naming#the-language-of-a-render). The same holds wherever a render's language is declared rather than chosen: the language a versioned copy is minted in, and the `language:` / `languageFrom:` of a [notify block that attaches one](/spec/notify#the-notify-block-and-attach-print).

### Naming the rendered file - `fileName`

A document is rendered to a file in two places - the versioned copy a [`function: Snapshot`](/spec/field-behaviour#attachments-and-snapshots) child mints, and the copy a [notify block](/spec/notify#the-notify-block-and-attach-print) attaches. Both accept a `fileName` pattern: literal text and `{token}` interpolations over the record being rendered.

```yaml
entities:
  - name: SalesInvoiceCopy
    function: Snapshot
    fileName: "{number}_{date:yyyyMMdd}_{company.shortName|company.name}"
    relations:
      - { name: salesInvoice, kind: manyToOne, to: SalesInvoice, composition: true, required: true }
```

| Token | Renders |
| --- | --- |
| `{field}` | a field of the rendered record |
| `{relation.field}` | a field of a one-hop to-one relation of it |
| `{field:pattern}` | a date or timestamp field in the given date-format pattern |
| `{A\|B}` | the first non-blank of the listed operands, left to right |
| `{Version}` | the copy's version (a snapshot only) |

Paths use the authored field and relation names - the same vocabulary a notify `subject` interpolates. A snapshot's pattern resolves against its **document master** (the copy row itself holds only the stored file's coordinates); a notify block's against the record that block renders.

The name is the only thing a file carries once it leaves the application: an archive is browsed and searched by it, an attachment arrives in a mailbox with no application around it, and a hand-off to an accountant or an auditor is a folder plus a naming convention agreed in advance. A folder of `Order 42 v1.pdf`, `Order 43 v1.pdf` is unusable at the exact moment it matters.

::: info Normative
An interpolated value is sanitized before it enters the name: trimmed, internal whitespace collapsed to a single separator, and characters the storage or transport cannot carry removed. Non-ASCII characters are preserved - whether a name is transliterated is an application's data convention, not the format's. Literal text between tokens is emitted verbatim: the author owns the separators.

A token whose value is blank renders empty. A token naming a field or relation the entity does not have is rejected at authoring time, not rendered empty - a silently dropped token produces exactly the indistinguishable names this construct removes. Also rejected: a pattern that interpolates nothing, unbalanced or nested braces, a date format on a field that is not a date or timestamp, a format the formatter does not accept, and a multi-hop path.

`{Version}` is rejected where no version exists; a snapshot pattern that does not place it has the version appended, because two versions of one copy must never share a name. On a notify block `fileName` requires an `attach`, and where the attached document is rendered once for a whole fan-out only fields of that record are readable.

Absent a pattern, an implementation supplies a default - and the same default for both renders; a document's own number is used where it declares one.
:::
