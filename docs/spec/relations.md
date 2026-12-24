---
title: Relations & multi-model
description: Relations and composition, field/relation attributes, many-to-many as an intermediate entity, and referencing entities owned by another intent model across a multi-model application.
---

# Relations & multi-model

## relations

```yaml
relations:
  - { name: customer, kind: manyToOne, to: Customer }
  - { name: orders,   kind: oneToMany, to: Order }
  - { name: order,    kind: manyToOne, to: Order, composition: true }
```

Relation kinds: `oneToMany`, `manyToOne`, `oneToOne`, `manyToMany`. The foreign key lives on the to-one side; the `oneToMany` / `manyToMany` sides are navigation-only (the column is on the child).

- **`required: true` on a to-one** makes the FK NOT NULL but keeps the entity top-level with its own perspective (a plain dropdown).
- **`composition: true` on a to-one** makes it a master-detail composition: the owning entity becomes **dependent** (managed as details under its parent's perspective), and the FK is NOT NULL. Only a `manyToOne` / `oneToOne` can be a composition; an entity's first composition to-one is its composition parent. Declare the inverse `oneToMany` on the master so the child is managed as its detail.

Composition is **opt-in** — most required FKs are plain associations, and composition is explicit.

### A to-one relation's column is indexed

A to-one relation is read by its column far more often than it is written: a master's lines, the rows a roll-up aggregates, the references a delete counts. A generator therefore indexes the stored column of every to-one relation. Nothing is declared for it.

::: info Normative
A generator MUST give the stored column of every to-one relation (`manyToOne`, `oneToOne`) an access path that does not scan the entity's rows - on a relational store, a non-unique index over the column - unless the column already leads another index or key of the entity. The index MUST exist for an entity created by the generation and MUST be added, without loss of rows and without a change to the file, to an entity stored by an earlier generation. It MUST NOT restrict what a write may store. A generator MUST NOT remove an index it finds on a generated entity and did not declare, and MUST NOT remove the index of a relation the file no longer declares.
:::

The index is not a constraint: whether the store also holds a foreign key constraint for the relation stays the generator's choice. An operator's own index over a generated entity's columns survives every deployment.

### Deleting the master — `whenMasterDeleted`

Composition is ownership: the child is a detail of its master, with a NOT NULL key because it cannot exist without it. So a delete of the master cannot leave those rows behind — an orphan is invisible in the UI (a detail is reached through its master's page, and the master is gone) while every report, roll-up and aggregate over the child keeps counting it. `whenMasterDeleted` chooses between the two sane outcomes, on the child that declares the composition:

```yaml
- name: SalesOrderItem
  relations:
    # deleted with the order — the default, so the key may be omitted
    - { name: order, kind: manyToOne, to: SalesOrder, composition: true, whenMasterDeleted: cascade }

- name: SalesOrderCopy
  relations:
    # the order cannot be deleted while a copy of it exists
    - { name: order, kind: manyToOne, to: SalesOrder, composition: true, whenMasterDeleted: refuse }
```

- **`cascade`** (the default) — the children go with the master, and each child's deletion is a deletion in full: its own composition children with it (a chain of any depth unwinds), its deletion observed by the reactions bound to it, so aggregates and roll-ups over the child relinquish what they counted. The master's deletion and the children's are one atomic unit.
- **`refuse`** — the master's delete is rejected while any child of that relation exists, naming both entities. The message is resolved for the reader's language like a check message, with both entities named by their translated labels, and it carries its translation key and parameters. Nothing is deleted; the master becomes deletable once the children have been removed deliberately.

::: info Normative
A conforming generator must, for every composition, either delete the children with the master or reject the master's deletion — the default is `cascade`, whether or not the key is authored, because it is what composition means. Both outcomes must hold for **every** writer that can delete the master, not only for a delete arriving over a generated interface: a reaction, a scheduled write and a cascade from a further master reach the same rows. `whenMasterDeleted` is valid only on a `composition: true` to-one, and only on the entity's first composition (its composition parent); anywhere else, and for any value other than `cascade` or `refuse`, it is an error.
:::

### Relation attributes

```yaml
- { name: Currency, kind: manyToOne, to: Currency, size: 4 }              # form control width
- { name: Payment,  kind: manyToOne, to: Payment,  show: [date, number] } # extra read-only lookup columns
- { name: Status,   kind: manyToOne, to: OrderStatus, function: EntityStatus, init: 1 }  # managed badge, seeded default

# Depends-on - cascade, narrow-to-referenced, or auto-populate:
- { name: City,  kind: manyToOne, to: City,    dependsOn: { relation: Country, filterBy: Country } }
- { name: UoM,   kind: manyToOne, to: UoM,     dependsOn: { relation: Product, valueFrom: UoM } }
- { name: price, type: decimal,                dependsOn: { relation: Product, valueFrom: price } }

# Follows a lookup by a typed value until the user picks one:
- { name: Parent, kind: manyToOne, to: Account, follows: "longestPrefix(number)" }

# Static option filter - e.g. only stock-tracked products:
- { name: Product, kind: manyToOne, to: Product, where: { Type: 1 } }
```

- **`function: EntityStatus`** marks the relation as the entity's managed status badge; `init:` seeds its default at the database level (a race-free start). This relation is what [`immutableWhen`](/spec/lifecycle#immutablewhen-immutable-user-write-immutability), [`transitions`](/spec/transitions-and-postings#transitions-guarded-status-flips) and [`postings`](/spec/transitions-and-postings#postings-source-document-to-ledger) key on.
- **`init: { flag: <field> }`** defaults a to-one relation to the target row holding the named `single` boolean, instead of a fixed record - a document's default company, base currency or default payment method is the row the user has flagged, not the row with id 1: `- { name: Company, kind: manyToOne, to: Company, init: { flag: base } }`. A create that leaves the relation unset takes the holder at the moment of the create, the create form preselects it, moving the flag moves the default for later records, and with no holder the relation stays empty (a `required` one is then refused as missing).

::: info Normative
For a to-one relation declaring `init: { flag: <field> }`, a conforming generator must, on a create that leaves the relation unset, set it to the target record whose `<field>` is `true` at the time of the create, within the same write, and must leave it unset when no target record holds the flag. It must not emit a fixed default for the relation's storage. A generated create form must preselect the holder when it opens. `<field>` must be a `boolean` of the target with a `single` that is not scoped by `per`; any other field, a scoped flag, a mapping without `flag`, and the form on a `function: EntityStatus` relation are authoring errors. A model declaring no `init: { flag: }` must generate as before.
:::

- **`init: { from: <relation>, valueFrom: <relation> }`** defaults a to-one relation to the value a related record holds - a start status that is data on another row, not a constant of the entity. `from` is another to-one of the same entity, `valueFrom` a to-one of its target onto the same target as this relation. An order starts in the status its payment kind names: `- { name: Status, kind: manyToOne, to: ShopOrderStatus, function: EntityStatus, init: { from: Kind, valueFrom: StartStatus } }`. A create that leaves the relation unset takes the related record's value at the moment of the create, on every write path; a create that sends a value keeps it. No `Kind`, or a `Kind` that names no status, gives none (a `required` relation is then refused as missing). The value is read on create only: a later change of the related record moves no existing record.

::: info Normative
For a to-one relation declaring `init: { from: <a>, valueFrom: <b> }`, a conforming generator must, on a create that leaves the relation unset, set it to the `<b>` of the record `<a>` points at, read at the time of the create, within the same write, and must leave it unset when `<a>` is unset or the record holds no `<b>`. It must not emit a fixed default for the relation's storage. `<a>` must be a `manyToOne` or `oneToOne` relation of the same entity whose target is in the same model; `<b>` must be a `manyToOne` or `oneToOne` relation of `<a>`'s target pointing at the same target as the relation; a seed row of `<a>`'s target whose `<b>` is not a seeded record of that target, a mapping with `from` and no `valueFrom`, and a mapping with both `flag` and `from` are authoring errors. Where the relation is the status of a `lifecycle`, the record must be created in the status `<a>`'s record names, when it names one. A model declaring no `init: { from: }` must generate as before.
:::

- **`dependsOn`** links one dropdown to another: `filterBy` narrows the options to those matching the parent selection; `valueFrom` copies a value from the referenced record (a snapshot).
- **Conditional source** (field only): `valueFrom` may be `{ by: <path>, cases: { <literal>: <property> }, default: <property>? }` — the copied property is picked by a classifier resolved from the `by` path: an own property, a one-hop `<Relation>.<property>` (the related record is fetched), or — on a document item — a path starting at the composition parent relation, i.e. the open document header. No matching case and no `default` = no copy.

```yaml
- name: price
  type: decimal
  dependsOn:
    relation: Product
    valueFrom:
      by: SalesOrder.Customer.priceLevel     # the open document's customer carries the classifier
      cases: { 1: wholesalePrice, 2: retailPrice }
      default: retailPrice
```

- **Header-mediated source** (field on a document item): `relation` may be a two-segment path `<Parent>.<Relation>` — the first segment is the item's composition parent, the second a to-one relation of that parent. The value is copied from the record the OPEN DOCUMENT HEADER points at, so a line defaults from the document's counterparty rather than from a relation of its own:

```yaml
- name: discount
  type: decimal
  dependsOn: { relation: SalesOrder.Customer, valueFrom: standardDiscount }
```

  Fields only, and `valueFrom` is required (there is no option list to `filterBy`). The copy happens when a NEW line is opened; an existing line is never re-copied, so a later change to the header leaves already-entered lines untouched.

- **Several triggers** (relation only): `dependsOn` may be a list of the mappings above. Each trigger that holds a value narrows the picker, an empty one does not, so a City picker can follow the Region when one is picked and the Country otherwise:

```yaml
- name: City
  kind: manyToOne
  to: City
  dependsOn:
    - { relation: Country, filterBy: Country }
    - { relation: Region, filterBy: Region }
```

::: info Normative
For a to-one relation whose `dependsOn` is a list, a conforming generator must offer in its picker the target rows that meet one condition per trigger holding a value - the target's `filterBy` equal to the trigger record's `valueFrom` - all of them together, and no condition for a trigger that is empty; with no trigger holding a value it must offer the rows it offers without `dependsOn`. A change of a trigger must narrow the offer again. Each entry must be validated as the one-trigger form is. A list on a field, an empty list and a trigger named twice are authoring errors. A model whose `dependsOn` mappings are all single must generate as before.
:::

- **`where`** filters the dropdown to options matching a static condition.
- **`show`** also labels the dropdown when the target has no `name` field and no `label:`: the first `show:` entry that is a field of the target is the text each option reads as - in the option list, the held value, a list column and a filter - instead of the target's key. A target that has a name is labelled by it, as before; an entry that is no field of the target is skipped.

::: info Normative
A conforming generator must not label a picker by the target's key while the relation's `show:` names a field of a target without a name that can label it.
:::
- **`inlineCreate: false`** keeps a to-one's picker to existing rows: no affordance to create a target row from the picker. A row created that way is committed on its own, before the record holding the relation is saved, so whatever reacts to its creation runs first — a payment created from an allocation row's picker is settled against the oldest open invoice before the allocation is saved. Use it on such a picker and record the target from the document instead ([`link:`](/spec/generates#recorded-from-the-document-it-settles-prompt-and-link)). Absent, a generator decides; the value already held keeps its label either way.

### Which target rows a picker offers — `pickable`

A picker lists the target's rows, and without a rule it offers every one of them the same way. Most rules about WHICH row may be picked are not a filter on one value, though — they are a completeness rule over the target row. An invoice can only go out to a customer who carries a registration number and an address; a customer created with only a name is a legitimate row (it may already have quotations), so it cannot be refused at creation. Without a way to say so on the picker, a clerk picks it onto an invoice, types twenty lines, and learns only at the issuing transition that the invoice cannot go out. `where` narrows by one static value and `dependsOn.filterBy` by another control's value; neither says "offer this row only while it is complete", and neither can say why a row is not offered.

```yaml
- name: SalesInvoice
  relations:
    - { name: Customer, kind: manyToOne, to: Customer, model: customers, required: true,
        pickable: { when: [registrationNumber != null, address != null],
                    else: mark, message: "Registration data incomplete" } }
    - { name: Product, kind: manyToOne, to: Product,
        pickable: { when: "active == true", else: hide } }
```

`when:` is the condition over the TARGET row — one term, or a list of terms, which is their AND. A term is `<target property> ==|!= <literal>` (a string, integer or boolean field, or a to-one's key, with a literal of that type) or `<target property> ==|!= null`, where `== null` means absent and `!= null` means present — neither absent nor blank — on a property of any type. A term reads the target row itself: its own fields and to-one relations, never a path. Several terms are written as a list, not as a conjunction inside one string (`"a != null && b != null"` is refused).

`else:` decides what the picker does with a row that fails the condition. **`mark`** (the default) lists it, not choosable, with `message:` shown next to its name — so the person picking learns why before choosing; without an authored message the condition text itself is shown, and a marked row always says why. **`hide`** leaves it out. Either way, a value the record already holds keeps its label and stays listed, not choosable, when it fails the rule: a customer whose data was removed after the invoice was drafted never turns into an unlabelled key or an empty control. A picker narrowed by `dependsOn` or `where` applies the rule to what remains, and selects a single remaining option by itself only when exactly one remaining row is pickable.

`pickable` governs the **picker**, not the write. An API call, an import or an automated create never sees a picker, so the write-side rule is declared separately — typically a [`checks: requiredWhen`](/spec/checks#kind-requiredwhen-a-value-required-only-under-a-condition) gated on the status that needs the value — and the two are meant to be declared together.

It is refused on anything but a `manyToOne` / `oneToOne`, on a `subset`, on a composition parent (preset by the context, never picked), on a `function: EntityStatus` relation (a read-only badge), and together with `leafOnly` (a hierarchy picker offers its own rows). A target owned by another model is held to the grammar when the model is read, and its properties are checked against the owning model at generation.

::: info Normative
A conforming generator must apply a `pickable` rule to every picker it generates for the relation and must not offer a failing row as a choice: under `mark` it is listed, not choosable, with the message (or the authored condition); under `hide` it is not listed. A value the record already holds must be displayed with its label and remain listed, not choosable, even when it fails the rule. A term without the comparison shape, a literal that is not a value of the compared property's type, and a property that is not a field or to-one relation of the target are authoring errors — never read as always true or always false. `pickable` is not a constraint on writes.
:::

### A to-one that follows a lookup — `follows`

A value the system will fill should be visible, and changeable, before the save. An account `5081` belongs under `508`, which belongs under `50`; its category is named by its first digit; it takes its parent's settlement class unless told otherwise. `dependsOn` cannot say that - it copies from a record the user has already picked, and on a relation it is the filter cascade - and a create-time calculated action fills the relation once, on the server, so the form shows it empty until the record is reopened. `follows:` on a to-one relation finds the record from what the user types, in one of three shapes:

```yaml
- { name: Parent,          kind: manyToOne, to: Account,         follows: "longestPrefix(number)" }
- { name: Category,        kind: manyToOne, to: Category,        follows: "lookup(id, substring(number, 1, 1))" }
- { name: SettlementClass, kind: manyToOne, to: SettlementClass, follows: "Parent.SettlementClass" }
```

- **`longestPrefix(<text field>[, <target field>])`** - the target record whose field (the one named like the text field, unless a second operand names another) holds the longest *proper* prefix of the text: a record never follows itself.
- **`lookup(<target field>, <text field>)`** or **`lookup(<target field>, substring(<text field>, <from>, <length>))`** - the one target record whose string or integer field equals the text, or the part of it that starts at the 1-based `<from>`. None, or several, is no match.
- **`<to-one>.<to-one>`** - the record another to-one of the entity points at, through a to-one of that record. Unlike a `dependsOn` filter it keeps the whole option list.

- **In the form**, the record is selected in the picker as soon as the text is known and moves when it changes, before the save. A record the user picks stays; emptying the relation makes it follow again. A stored record equal to the computed one still follows, any other is the user's.
- **On a write**, the relation is filled only when it arrives empty: a create that leaves it out stores the found record, and a record that is sent is stored as sent. Lookups by text run first, and each `<to-one>.<to-one>` relation after the one it reads through, so it reads the parent just found.
- **On an update that leaves it out**, or sends it empty, the stored record is kept while its input is unchanged, and when it is the user's own - when it differs from what the *stored* input gives. Otherwise it was followed, and it follows the changed input: to its new match, to the `otherwise` record or to none. Renumbering `71235` to `7Q123` leaves it without a parent, unless the user had picked one. A pick equal to the match counts as followed; a record the lookup has moved away from since the save counts as the user's own. A user's own record cannot be emptied by an update, only replaced. An input the caller does not set (`readOnly`, `number`) counts with its stored value. Records stored before this rule are not repaired: one that differs from what its input gives counts as the user's own.
- **A form that shows the relation without previewing it** sends it empty when its input changed and the user did not pick a record in this edit, so that the write decides; the stored record sent back would read as a pick.
- **No match** leaves the relation as it is.

::: info Normative
`follows:` is valid on a same-model `manyToOne` / `oneToOne` that is not `function: EntityStatus`, a composition, `personal`, `partner`, `owner`, calculated, `dependsOn`, `fixedAfterCreate`, `fixedWhenReferenced`, `init`-ed or a subset, as one of the three shapes above: the text field a string field of the entity, the compared target field a string field (`longestPrefix`) or a string or integer field (`lookup`), `substring` counting from 1 and taking at least one character, and in `<to-one>.<to-one>` the first relation another to-one of the entity and the second a to-one of its target that ends at the relation's own target. Anything else is an authoring error. A write MUST store the found record when the relation arrives empty, MUST NOT replace a record the caller sent, MUST leave the relation as it is when no record or several records match, and MUST evaluate the lookups by text before the `<to-one>.<to-one>` relations, and each of those after the relation it reads through. On an update in which the relation arrives empty or is left out, a write MUST keep the stored record when the input is unchanged and when the stored record differs from what the stored input gives at the time of the write (its `otherwise` record included), and MUST store what the changed input gives - the match, the `otherwise` record or none - in every other case; a `required` relation left without a record MUST be refused as a missing required value; a `longestPrefix` MUST consider proper prefixes only. A generated form that edits the relation MUST recompute it when an input changes while it is empty or holds the record the form last computed, and MUST NOT change it once it holds another. A generated form that does not preview a following relation MUST send it empty on an update that changes its input, unless the user picked the record in that edit; it MUST send a record the user picked, and SHOULD send the stored one while the input is unchanged.
:::

**A fallback, and a read-only following relation.** "The parent's class, else None" and "the category is always the one the first digit names" are the same lookup with one more rule each:

```yaml
- { name: SettlementClass, kind: manyToOne, to: SettlementClass, required: true,
    follows: { of: Parent.SettlementClass, otherwise: None } }       # the parent's class, else None
- { name: Category, kind: manyToOne, to: Category, required: true, readOnly: true,
    follows: "lookup(id, substring(number, 1, 1))" }                 # derived on every write
```

- **`follows: { of, otherwise }`** is the scalar form plus the record taken when there is nothing to follow - no match, several matches for a `lookup`, an empty input. `otherwise` is a record of the relation's target, by key or by the name of a seeded row, as `init:` names one. Everything else is unchanged: a record the caller sends is stored, an update that leaves the relation out keeps or follows it as above, and in the form a record the user picks stays. A relation with a fallback is never written empty, so it may be `required`.
- **`readOnly: true` beside `follows:`** makes the relation *derived*. The form shows its picker disabled, recomputes it on every change of the input and shows nothing when nothing matches. Every write - a create and an update, by any writer: a form, an import, a document created from another, a posting, a workflow - stores what the expression gives for the record as written and never a value the caller sent, so a renumbering moves the category. It may be `required`: when nothing matches and no `otherwise` is named, the write is refused as a validation error about the field it follows (for a path, the relation it goes through), in the reader's language. An optional one that finds nothing is stored empty.
- The two combine: a derived relation with an `otherwise` never refuses.

::: info Normative
`follows:` on a to-one relation is an expression or a mapping `{ of: <expression>, otherwise: <key or seeded name> }`; any other key in the mapping, a mapping without `of`, a name that is no seeded row of the target and a key the model's own seeds of the target do not hold are authoring errors. A write that would store the relation empty MUST store the `otherwise` record instead, and a following relation that names one MAY be `required`. `follows:` MAY stand beside `readOnly: true`; such a relation MAY be `required`, and the field it follows MUST NOT be `readOnly` or numbered. Every write of the record MUST store for a read-only following relation what its expression gives for the record as written, or the `otherwise` record when it gives nothing, and MUST NOT store a value the caller sent for it or keep the stored one. When it gives nothing, no `otherwise` is named and the relation is `required`, the write MUST be refused as a validation error naming the field or relation it follows, unless that input is itself missing. A generated form MUST render a read-only following relation disabled, MUST NOT require it of the user, and - where it previews `follows:` - MUST show the `otherwise` record where the expression gives nothing and recompute a read-only relation on every change of its input.
:::

## Many-to-many

An n:m is always an **intermediate (link) entity** — one row per link, holding a `composition` to one side and a `manyToOne` to the other (which may be cross-model via `model:`). It is a real entity: it has a table, it appears as a detail grid with a dropdown under the declaring entity, and it can be seeded, reported on and referenced like any other — which is what a real n:m relationship needs anyway.

You either let `manyToMany` write that entity, or you write it yourself when the link carries data of its own.

### `manyToMany` — the link written for you

```yaml
- name: Order
  relations:
    - { name: products, kind: manyToMany, to: Product }                  # link entity OrderProduct
    - { name: tags,     kind: manyToMany, to: Tag, through: OrderTag }   # named link entity
    - { name: parts,    kind: manyToMany, to: Part, model: parts }       # cross-model target
```

`Order.products` materialises, before validation and generation:

```yaml
- name: OrderProduct                    # <Declaring><Target>, or the name given by `through:`
  fields:
    - { name: id, type: integer, primaryKey: true, generated: true }
  relations:
    - { name: Order,   kind: manyToOne, to: Order, composition: true, required: true }
    - { name: Product, kind: manyToOne, to: Product, required: true }
```

and the authored relation becomes the navigation-only `oneToMany` to the link entity, so the model holds exactly one representation of the n:m.

Rules:

- Declare an n:m on **one** side only — it is one link table, not two. Declaring it from both sides is an error naming the pair.
- The attributes that describe the **target picker** — `where`, `show`, `major`, `size`, `leafOnly` — are allowed and travel onto the link's target relation.
- The attributes that describe a hand-authored to-one — `composition`, `function`, `init`, `dependsOn`, calculated actions, `personal`, `partner` — are **rejected** on a `manyToMany` (they belong on the relations of an explicit intermediate entity), rather than accepted and ignored.
- `through:` is valid on `manyToMany` only. Use it to give the link a domain name (`Enrollment` rather than `StudentCourse`) or to keep two n:m relations between the same pair apart. A generated name that collides with a declared entity is an error, not a silent merge.
- A self-referencing n:m (both ends the same entity) is legitimate; the link's two ends are named apart.

### An explicit intermediate entity — a link with data

When the link carries **bridge fields** — a quantity, a partial amount, a valid-from date — or a lifecycle of its own, write the entity out and drop the `manyToMany`:

```yaml
- name: SalesInvoiceCustomerPayment
  fields:
    - { name: id,     type: integer, primaryKey: true, generated: true }
    - { name: amount, type: decimal, precision: 18, scale: 2, required: true }  # partial allocation
  relations:
    - { name: SalesInvoice,    kind: manyToOne, to: SalesInvoice,    composition: true, required: true }
    - { name: CustomerPayment, kind: manyToOne, to: CustomerPayment, model: customer-payments, required: true }
```

## Multi-model applications

A non-trivial domain is rarely one project. The intent layer lets you split it into **several intent projects** — one `*.intent` each — that reference each other across models, **reuse** single master-data entities instead of redefining them, and contribute their screens to one **shared shell**.

Each module can be its own repository, versioned and shipped independently as a build artefact and consumed by others as a dependency — so a `currencies` or `customers` module is published once and reused across many applications.

### Reuse, don't redefine — `uses`

Master / reference data (`Customer`, `Country`, `Currency`, `UoM`) is owned by **one** project. Every other project that needs it stores an **integer FK** and renders a dropdown sourced from the owner's service — it does **not** generate the owner's table or API.

Declare the dependencies in a top-level `uses:` block, then point a `manyToOne` / `oneToOne` relation at the alias with `model:`:

```yaml
name: customers
uses:
  - { model: countries }                        # project defaults to the model alias
  - { model: currencies, project: currencies }  # set project only when it differs from the alias
entities:
  - name: Customer
    fields:
      - { name: id,   type: integer, primaryKey: true, generated: true }
      - { name: name, type: string,  required: true }
    relations:
      - { name: Country,  kind: manyToOne, to: Country,  model: countries }
      - { name: Currency, kind: manyToOne, to: Currency, model: currencies }
```

::: info Normative
A cross-model relation must be `manyToOne` / `oneToOne`, its `model:` must be listed in `uses:`, and it **cannot** be `composition: true` — a detail cannot be owned across models. The consumer stores a projection of the owner entity so the FK dropdown resolves against the owner's live service.
:::

### A dependency that may be absent — `optional`

A model may use another for one feature only - expense lines billed to a project - while some
applications ship it without the other model. Marking the `uses:` entry `optional: true` lets the
model be generated either way: where the other model is available it means what a `uses:` entry
always meant; where it is not, the model is generated without it and without everything that
depends on it, and the generator says what it left out.

```yaml
uses:
  - { model: projects, optional: true }
```

Left out where the optional model is absent: the relations to it, every list item naming it by its
alias (an `exists` / `notExists` check, a `related` register, a `generates`, a roll-up, a schedule, a
report's union member), and every construct naming such a relation by a path from its own entity -
the entity's `order`, `list` and `subtitle` entries and checks, a form's fields, a roll-up `via` it,
and a report, which goes whole.

::: info Normative
`optional`, when present, MUST be a boolean; omitted, it is `false`. A relation whose `model:` is
an optional entry MUST NOT be `required: true`, part of a `unique` key or the `per` of a number
series. A generator MUST treat an optional model as ABSENT when, at generation, it cannot read
that model's generated definition, and MUST then generate the declaring model exactly as if it
declared none of: the `uses:` entry; every list item whose `model`, `uses` or `fromUses` names
the entry; every relation to the model; and every `order`, `list` or `subtitle` entry, check,
form field, roll-up `via` and report that names such a relation by a path walked from its own
entity over relations of the same model. A check that stays MUST keep the message translation key
it has when nothing is left out. The generator MUST report what it left out, and MUST NOT emit
anything that refers to the absent model. A model that would not be valid with its optional
entries left out this way MUST be rejected at parse time, whether or not the models are
available. Where an optional model is available, a generator MUST treat the entry as a `uses:`
entry without `optional`.
:::

### One shared shell — contributions, not app-hopping

Each project generates its own standalone shell (handy to run one domain in isolation). They **also** contribute their entities as grouped perspectives to a single **shared shell**, so the user never jumps between per-project UIs. Two pieces drive this:

**1. `group:` on an entity** places its perspective under a named navigation group:

```yaml
entities:
  - name: Customer
    group: partners        # appears under the "Partners" group in the shared shell
```

The entity references the group **id** only.

**2. A navigation project defines each group once.** Group ids are declared in one dedicated project so they are not redeclared per domain (the shell drops duplicate group ids). The domain entities then reference these ids (`group: sales`, `group: settings`, ...), and the shared shell aggregates every contributed perspective into its sidebar, ordered by each group's declared order.

### Generate leaf-first, then publish everything

Cross-model dropdowns read the **owner's already-generated model** at generation time and call the **owner's live service** at runtime, so order matters:

1. **Generate the owners (leaves) first**, then their consumers.
2. **Publish everything** — every owner must be live for a consumer's cross-model dropdown to resolve.
3. **Open the shared shell** — one grouped sidebar over every module.

Because table names are [intent-prefixed](/spec/data-and-naming#naming-and-tables), the projects share one schema without colliding.

## related

An entity page shows its own fields, and a document shows its composition items. An entity that is the **target** of associations has no way to show the records pointing at it — a project-month and its per-employee timesheet lines, a customer and its invoices, an account and its journal entries, a supplier and its purchase orders. `related:` declares that register, on the referenced entity:

```yaml
- name: ProjectTimesheet
  related:
    - entity: EmployeeTimesheet          # the referencing entity
      model: employee-timesheets         # omit when it is declared in this model
      via: projectTimesheet              # omit when it points here exactly once
      label: Employee Timesheets         # omit for the pluralised entity name
      show: [number, employee, totalHours, status]   # omit for the source's own list columns
```

The register renders on the referenced record's page, filtered to that record, and each row opens the referencing record's own page.

It is a **window, not an owner**. The listed records belong to their own entity — their own lifecycle, their own pages, their own processes — so the register lists them and stops there. That is what separates it from a composition child, which *is* edited in place as a detail or document-items collection.

**Why the referenced side declares it.** Generation is per model and leaf-first: the model being referenced is generated before, and generally knows nothing about, the models that reference it. A declaration on the referencing side could therefore never reach the page it wants to appear on.

::: info Normative
`entity` is required; a `model:` must be listed in `uses:`.

`via:` is required when — and only when — the referencing entity reaches this one through more than one relation (an invoice naming the same company as both issuer and recipient). A generator MUST reject an ambiguous register rather than choose a relation for it.

Every `show:` name MUST be a field or relation of the referencing entity.

A generator MUST NOT offer create, update or delete affordances in a register — the referencing entity's own pages own those.

A composition child MUST be rejected rather than listed: it is already rendered as an editable collection, and a second read-only rendering of the same rows is two panels over one collection.

A generator MUST resolve a cross-model register against the owner model, and MUST fail loudly when that model cannot be found, rather than emitting a register with no columns.

Field visibility rules (a role-scoped or otherwise withheld property) apply to a register's columns exactly as they apply to the referencing entity's own lists.
:::


## banners

`visibleWhen` hides what a state makes irrelevant. A banner says what a state makes urgent: a line at the top of the record page, with the action that resolves it.

```yaml
- name: Order
  related:
    - { entity: Shipment }
  banners:
    - text: "The last shipment failed: {failure}"
      variant: negative
      related: { entity: Shipment, row: latest, when: "status == FAILED" }
      action: RetryShipment
    - text: "This order is on hold."
      variant: warning
      when: "status == ON_HOLD"
```

A banner holds when its condition does: `when` over the record, `related:` over one of the entity's own [`related`](#related) registers — its newest row (`row: latest`, the highest key) or any of its rows (`row: any`) — or both, when both hold. The `{field}` placeholders of its text are read from the row the condition tested: the record, or the related row. Its `action`, an action, transition or create-from of that row's entity, is offered on the banner while that row's actions offer it.

| Key | Meaning |
| --- | --- |
| `text` | the message, translatable; `{field}` placeholders name the subject row's own fields |
| `variant` | `information` (default), `warning` or `negative` |
| `when` | a condition over the record, in the `visibleWhen` grammar |
| `related` | `{ entity, via, row, when }` - a condition over a row of one of the entity's registers |
| `action` | an action, transition or `generates:` entry of the subject's entity, offered on the banner |

On the page of an entity whose [`function`](/spec/field-behaviour#function-the-presentation-role) is `Document` the banners are shown while the document is edited as well as in preview: that page is where a document is worked on, and where its actions are offered.

::: info Normative
A conforming generator MUST render each banner whose condition holds on the entity's record page while it previews the record — and, on the page of an entity whose `function` is `Document`, also while it edits the saved record — as an alert of the banner's `variant` placed between the pending-task strip and the form or document. While a record is edited, the banners MUST be evaluated against the record as it was last read from the endpoint, not against unsaved edits, and MUST be evaluated again whenever the page reads the record again; a record that is not saved yet shows none.

A banner MUST declare `when`, `related` or both, and with both it holds only when both do. `related.row: latest` MUST test only the register's row with the highest key; `related.row: any` holds when any row satisfies `related.when`; a register without rows holds no banner, and a failed read of the register MUST show none.

The text MUST be seeded into the default-language catalog and its placeholders filled from the subject row — the record for `when`, the tested related row for `related` — a date placeholder formatted as a date. An `action` MUST be rendered on the alert only while the subject's actions offer it to that row, and running it MUST evaluate the banners again without reloading the page.

A banner is presentation only: it MUST NOT change what the endpoint accepts.

The following MUST be reported as authoring errors: a banner without `text`; a `variant` other than `information`, `warning` or `negative`; a banner with neither `when` nor `related`; a condition that is not a valid `visibleWhen` condition; a `related.entity` that is not one of the entity's registers, a match that is ambiguous without `via`, and a cross-model register; a `related` without `when`, or with a `row` other than `latest` or `any`; a placeholder that is not a field of the subject row; and an `action` that is not an action, transition or `generates:` entry whose `forEntity` is the subject's entity.
:::


## See also

- [Entities & fields](/spec/entities) — the fields and attributes a relation connects.
- [Data, seeds & naming](/spec/data-and-naming) — the physical naming that lets many models share a schema.
- [Declarative glue](/spec/glue) — roll-ups, settlements and postings that flow data along relations.
