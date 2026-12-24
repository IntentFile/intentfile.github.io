---
title: Entities & fields
description: The data model - entities, fields, logical types, calculated values, document numbering, labels, presentation roles, attachments and snapshots, checks, immutability and tree hierarchies.
---

# Entities & fields

Every entity becomes a table, a generated data-access layer + API, and a UI page. Primary keys are integers; composition is opt-in.

```yaml
entities:
  - name: Customer          # PascalCase entity name
    description: Buyer account
    icon: user              # an icon name for the generated navigation
    group: master-data      # navigation group in a shared shell
    audit: true             # adds CreatedAt / CreatedBy / UpdatedAt / UpdatedBy
    fields: [ ... ]
    relations: [ ... ]
```

## fields

```yaml
fields:
  - { name: id,     type: integer, primaryKey: true, generated: true }
  - { name: name,   type: string,  required: true, length: 200 }
  - { name: total,  type: decimal }
  - { name: active, type: boolean, defaultValue: "true" }
```

| Key | Meaning |
| --- | --- |
| `name` | field name, camelCase (PascalCased in the generated model) |
| `type` | logical type (see below) |
| `primaryKey` | marks the PK; must be an integer type |
| `generated` | auto-increment (integer PKs only); `{ from: N }` sets the first generated value, the floor a seed import never moves the counter below (see [generated: { from }](#generated-from-where-generated-keys-start)) |
| `required` | NOT NULL; the generated required-value validation keys on this. A field that also carries a default (`defaultValue`, or `init` on a relation) is NOT demanded from the caller - the default satisfies it |
| `length` | column length for string types |
| `pattern` | an input-format regular expression the value must match (string / text fields only) |
| `normalize` | the transforms that bring a `string` / `text` value to its stored form before the length check, `pattern` and `checks` read it - `trim`, `strip: "<characters>"`, `upper`, `lower`, `emptyToNull`, `phone: { default: "+<code>" }` (see [normalize](#normalize-the-stored-form)) |
| `patternMessage` | what a value off the field's `pattern` is refused with, instead of the generic sentence quoting the regex: written in the default language and translated like a check message, `{label}` (the field's caption) and `{pattern}` interpolated; shown on the server's refusal, which names the field, and as the form input's hint. Requires `pattern` |
| `format` | a named input format instead of a `pattern`: `email`, `iban` or `url` (see [format](#format-a-named-input-format)) |
| `defaultValue` | the field's default: the column default, the reason a `required` field is not demanded from the caller, and the value a **new** row is seeded with in the UI (see [Field defaults](#defaultvalue-field-defaults)) |
| `unique` | a UNIQUE constraint (e.g. a code or business key); `{ ignoreCase: true }` on a `string` / `text` field refuses a value another record holds in any letter case (see [unique: ignoreCase](#unique-ignorecase-a-key-in-any-letter-case)) |
| `single` | on a `boolean`: at most one row holds `true`, among every row or per a to-one relation's value (`single: { per: <relation> }`); a write taking the flag demotes the holder, or is refused with `onConflict: refuse` (a conflict naming the field, in the reader's language, with the entity, the field and the scope named by their translated labels). With `required: true` the flag never leaves a scope that has rows without a holder: the holder can be neither written `false` nor deleted until another row takes the flag (invalid input naming the field, in the reader's language, with the entity and the field named by their translated labels); a scope's first row may be created without it, and its last row may be deleted |
| `label` | what the field is called in the UI, replacing the humanized name (see [what a field is called](#label-countrylabels-what-a-field-is-called)) |
| `countryLabels` | label variants resolved from the tenant's country rather than the reader's language (see [what a field is called](#label-countrylabels-what-a-field-is-called)) |
| `labels` | on a `boolean` field, the words its two values read as (see [what a boolean reads as](#labels-what-a-boolean-reads-as)) |
| `emptyText` | the text an empty value reads as wherever the field is shown (see [what an empty value reads as](#emptytext-what-an-empty-value-reads-as)) |
| `visibleTo` | an allow-list of roles that may read the field, enforced where the data leaves the server (see [Role-scoped field visibility](#role-scoped-field-visibility-visibleto)) |
| `precision` / `scale` | override the decimal default (16, 2) |
| `roundTo` | round a money amount to its currency's minor units: a to-one path ending in an integer field (see [roundTo](#roundto-an-amount-in-its-currency-s-minor-units)) |
| `follows` | on a `date` field, follow another date plus a number of days until the user sets it: `addDays(<date field>, <days>)` (see [follows](#follows-a-date-that-follows-another-date)) |
| `readOnly` | rendered read-only in the UI (e.g. a calculated total) |
| `major: false` | keep the column off the compact list table (still on the detail page) |
| `size` | form control width on a 12-column grid |
| `calculatedOnCreate` / `calculatedOnUpdate` | an expression assigned to the property on insert / update |
| `calculatedActionOnCreate` / `calculatedActionOnUpdate` | a server-side action call-out (see [Calculated fields](#calculated-fields)) |
| `number` | turn a string field into a platform-numbered document field (see [Document numbering](#document-numbering)) |
| `sensitive` | strip this field from scoped (personal / partner) surfaces (see [Scoped surfaces](/spec/surfaces)) |
| `renamedFrom` | the field's former name: applying the file renames the stored column, so the values keep up with the rename (see [renamedFrom / dropped](#renamedfrom-dropped-evolving-a-table-that-already-holds-data)) |

### Logical types

`string`, `text`, `integer`, `int`, `long`, `decimal`, `double`, `boolean`, `date`, `timestamp`, `uuid`, `month`, `week`.

Generators map each logical type to a physical column type. `text` is a large-object column; `uuid` is a 36-character string. `month` (a `YYYY-MM` value) and `week` (a `YYYY-Www` ISO-week value) are stored as short strings and render as month / week pickers.

::: info Normative
A generator MUST refuse, as invalid input naming the field, a `month` value that is not `YYYY-MM` with a month from `01` to `12`, and a `week` value that is not `YYYY-Www` with a week from `01` to `52`, or `53` in a year that has a 53rd ISO week. A blank value on an optional field is no value, and nothing is normalised into the shape (`2026-5` is refused, not rewritten). The type fixes the shape, so `pattern` and `format` stay authoring errors on these types.
:::

::: info Normative
**Primary keys must be an integer type** (`integer` / `int` / `long`). A non-integer auto-increment column is invalid, so a `uuid` or string primary key is rejected. `uuid` is valid for non-PK fields.
:::

A `uuid` field is the record's stable external identity — the value prints, exports and integrations match on — so its value is the server's to issue: a client never chooses it.

::: info Normative
On a create through the generated application's API, on every surface that accepts one, a conforming generator MUST ignore a value the client sends for a non-key `uuid` field, without refusing the create, and MUST store a freshly drawn UUID. An update MUST keep the stored value. A writer inside the application that creates the record — a create-from, a posting, an import, an inbound message, hand-written code — MUST receive a drawn UUID unless its declaration maps a value into the field, and data loaded below the application, such as seed data or a migration, MUST keep the UUID it carries. The field MUST need no declaration beyond `type: uuid`.
:::

### format: a named input format

A `string` field may name its format instead of writing a `pattern`:

```yaml
fields:
  - { name: email, type: string, length: 320, format: email }
  - { name: iban,  type: string, length: 34,  format: iban, normalize: [strip: " ", upper] }
  - { name: requestUrl, type: string, length: 2000, format: url }
```

- `email` - an e-mail address: the canonical address shape, and an e-mail input on the form.
- `iban` - an IBAN (ISO 13616): its shape in the electronic form (two letters, two digits, 11 to 30
  letters and digits) **and** its check digits. A regular expression sees only the shape, so
  `BG00BNBG96611020345678` would pass a `pattern`. Its check digits fail ISO 7064 MOD 97-10, so
  `format: iban` refuses it.
- `url` - an absolute `http` or `https` address with a host. The input is a URL input, and wherever
  the value is shown rather than edited - a record's page, a list cell, a panel's rows, a task form's
  read-only field - it is a link that opens in a new tab. Only a value of that shape becomes a link:
  a stored value of any other shape, written before the format was declared or imported, is shown
  as text, so a `javascript:` value never becomes a link.

The value is checked as stored, after the field's `normalize` transforms. An IBAN typed in its
printed form (`BG80 BNBG 9661 1020 3456 78`) is accepted when the field declares
`normalize: [strip: " ", upper]`. A refusal names the field and is translated like the other
refusals of one field's value. A blank value of an optional field is not checked.

::: info Normative
A conforming generator MUST refuse, on a create and on an update, a non-blank value of a field
declaring `format: iban` unless it matches `^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$` and the number formed
by moving its first four characters to the end and replacing every letter by its position plus 9
(`A` = 10 ... `Z` = 35) leaves a remainder of 1 when divided by 97. The value MUST be checked after
the field's `normalize` transforms, and the refusal MUST name the field. `format` on a field that is
not a `string`, or beside `pattern`, is an authoring error reported at parse time.

A conforming generator MUST refuse, on a create and on an update, a non-blank value of a field
declaring `format: url` unless it is an absolute address whose scheme is `http` or `https`, followed
by `://`, a non-empty host and no whitespace; the refusal MUST name the field. Every generated surface
that shows the field's value rather than editing it MUST render a value of that shape as a link to it
that opens in a new browsing context with `noopener` and `noreferrer`, and MUST render any other
stored value as text. Following such a link from a row MUST NOT also open the row.
:::

### Entity-level attributes

| Attribute | Effect |
| --- | --- |
| `audit: true` | adds the four standard audit columns, populated automatically |
| `history: true` | records every write as field-level deltas in a shadow history table (see [history](#history-the-change-trail)) |
| `multilingual: true` | makes string properties translatable (see [multilingual data](/spec/data#multilingual-data)) |
| `label:` | a stored, read-only display name (see [label](#label-a-stored-display-name)) |
| `function:` | an explicit presentation role (see [function](#function-the-presentation-role)) |
| `order:` | sequences form controls and list columns |
| `duplicable:` | adds a *Duplicate* button that clones a document through the normal create path (see [what a copy does not carry over](#what-a-copy-does-not-carry-over)) |
| `createItems:` | creating a record with a source document picked copies that document's lines (see [createItems](#createitems-a-plain-create-copies-the-sources-lines)) |
| `imports:` | injects import lines into the generated data-access layer (pairs with calculated actions) |
| `aggregate: true` | on a document master's numeric field, keeps it equal to the sum of the items' same-named field |
| `kind: setting` | marks the entity as nomenclature / configuration (see [Setting entities](#setting-entities)) |
| `dropped:` | former field / to-one relation names whose columns applying the file removes, data included (see [renamedFrom / dropped](#renamedfrom-dropped-evolving-a-table-that-already-holds-data)) |

### Control order

By default the generated UI controls follow declaration order - all fields first, then to-one relations last. Give an entity an `order:` list of property names to sequence them explicitly, interleaving fields and relations for a better layout:

```yaml
- name: OrderItem
  order: [Id, Order, Product, Name, Quantity, UoM, Price, Total]
  fields: [ ... ]
  relations: [ ... ]
```

Names match field / relation names (case-insensitive). A partial order is fine - any property not listed keeps its default position and is appended after the listed ones.

### What a copy does not carry over

`duplicable: true` adds a *Duplicate* button to a document entity. It clones the current document - header plus line items - into a new draft and opens it, through the normal create path, so the document number, the initial status, the audit columns and every calculated or aggregate field are reassigned. Everything else is copied.

Copying everything else is wrong for the fields a business rule says must be fresh - the date of an invoice, its due date, its tax-event date. A create-time rule cannot correct them, because such a rule fills an **empty** value and respects a present one, which is exactly what makes the copied value stick. The object form of `duplicable` states which fields the copy does not carry over:

```yaml
- name: SalesInvoice
  duplicable:
    defaults: { date: now }        # constants written into the clone
    reset: [due, taxEventDate]     # dropped, so the entity's own create-time rule refills them
```

`reset:` is for a field that has a create-time rule (`calculatedActionOnCreate`, `defaultValue`): each name is dropped from the clone, so the create fills it exactly as it would on a hand-made document. `defaults:` is for a field that has none: each entry is assigned into the clone after the resets. `now` is today in the field's own shape - `YYYY-MM-DD` for a `date` field, `YYYY-MM` for a `month` field, `YYYY-Www` for a `week` field - and any other value is a literal coerced to the property's declared type. Both keys name the entity's own fields and to-one relations.

The clone is built in this order: the built-in drops (primary key, audit columns, the `function: EntityStatus` relation, the `number:` field, every `readOnly` and `aggregate` property), then the `reset:` names, then the `defaults:` assignments, then every remaining property copied from the source. `now` resolves against the acting user's local calendar, never UTC - east of Greenwich a UTC-derived date is yesterday for the last hours of every day. `duplicable: true` alone behaves as it always did.

Invalid, and reported when the model is read: a `reset` or `defaults` name that is not a field or a to-one relation of the entity; a name that is one of the built-in drops, which the *Duplicate* decided long before reading this block; the same name in both keys; `now` on a property that is not a `date`, `month` or `week`; a `reset` of a required value the create cannot fill on its own - a field with neither a `defaultValue` nor a create-time rule, or a to-one relation that declares no `init:` - which would make every copy fail; and a `duplicable` value that is neither `true`, `false` nor a mapping.

### createItems — a plain create copies the source's lines

A document that a [create-from](/spec/glue#generates-create-from) makes from a source document is usually also created on its own - from its own form, or by a client - with the source picked in a to-one relation. A create-from copies the source's lines only through its button on the source; `createItems` says which lines the plain create copies:

```yaml
- name: VatProtocol
  function: Document
  relations:
    - { name: PurchaseInvoice, kind: manyToOne, to: PurchaseInvoice }
  createItems:
    via: PurchaseInvoice          # the to-one of this entity that names the source document
    from: PurchaseInvoiceItem     # the source document's line entity
    to: VatProtocolItem           # this entity's own line entity
    map: { name: name, quantity: quantity, price: price }
    defaults: { note: copied }    # optional
```

`from`, `to`, `map` and `defaults` have the meaning they have in a create-from's mirrored `items:` block; the source document is the record `via` points at, in another model when that relation is cross-model.

The record and its copied lines are created as one unit: a line the `to` entity refuses means no record is created, and the refusal names the source line it was mapped from. A copied line is an ordinary line - it counts in the record's aggregates and is edited and deleted like one typed by hand. A line the caller adds after the create is one more line beside the copied ones.

::: info Normative
When a record of an entity declaring `createItems` is created with its `via` relation set, a conforming generator MUST create, as one unit with the record, one `to` row for each `from` row of the record `via` names, filled by `map` and `defaults` and pointing at the created record; if a row is refused, the record MUST NOT be created, and the refusal MUST identify the source row. The copy MUST apply to every create a client makes of the entity, not only to the generated form, and each copied row MUST pass the rules a row created by hand passes. A create with `via` empty, an update of the record, a record created by a create-from, and a Duplicate MUST NOT copy.
:::

Invalid, and reported when the model is read: a `via` that is not a to-one relation of the entity, or is its composition; a `from` that holds no to-one to the source document's entity; a `to` that is not a composition child of the entity; an empty `map`; a `map` or `defaults` key that `to` does not declare; a `map` value that `from` does not declare; and a `map` key naming the `to` row's reference to the record, which the copy sets. `where`, `refuse`, `backLink` and `fromReport` are keys of a create-from's `items:` and are not keys of `createItems`.

## generated: { from } — where generated keys start

A primary key whose seed rows take their keys from an outside code range - a municipality keyed by
`ISO-numeric x 10^9 + national code` - declares where the keys the application generates start, so
a record a user creates never takes a key the seed may still need.

```yaml
fields:
  - { name: id, type: long, primaryKey: true, generated: { from: 1000000000000 } }
```

The first record created gets the floor. Importing a seed whose keys lie below it, once or again with
more rows, leaves the next generated key at or above the floor; the seed's own rows keep their keys.

::: info Normative
`generated` MUST be `true` or a mapping whose only key is `from`. `from` MUST be a positive whole
number, MUST be declared only on the primary key, and MUST NOT exceed 2147483647 on an `integer` /
`int` key. The first key a conforming generator's application generates for the entity MUST be
`from`, and no generated key may be below it. Writing rows with explicit keys - a seed import -
MUST leave the next generated key at the larger of `from` and one above the highest key stored. A
floor added to an entity whose storage already exists MUST apply from the next application of the
file, under the same rule.
:::

## normalize — the stored form

A `pattern` judges the value it is given. Where people type one value several ways - a phone number
with spaces or dashes, an IBAN in lower case - declare the form it is stored in, and the pattern
judges that:

```yaml
- { name: phone,     type: string, length: 20, normalize: [strip: " -()"], pattern: '^\+[1-9][0-9]{6,14}$' }
- { name: iban,      type: string, length: 34, normalize: [strip: " ", upper] }
- { name: code,      type: string, length: 10, normalize: lower }
- { name: vatNumber, type: string, length: 20, unique: true, normalize: [trim, emptyToNull] }
- { name: mobile,    type: string, length: 50, normalize: [strip: " -.()", { phone: { default: "+359" } }], pattern: '^\+[1-9][0-9]{6,14}$' }
```

`normalize` is one transform or a list of them. `trim` removes leading and trailing whitespace;
`strip` removes every occurrence of each character it lists; `phone` gives a national phone number
its international form; `upper` and `lower` fold the case; `emptyToNull` stores a blank result as no
value. They apply in that order - trim, strip, phone, the case fold, `emptyToNull` - whatever order
they are written in. A form applies the same step when the input
loses focus, so the user sees the stored form before saving.

An optional `unique` field needs `emptyToNull`. A uniqueness key lets any number of rows hold no
value, but it compares an empty string like any other value, so without it the second record saved
without a value is refused as a duplicate.

`phone` takes the dial prefix of a national number, quoted (a bare `+359` is a number). A value
that starts with `00` gets `+` in its place, and a value that starts with a single `0` gets the
prefix in its place, so `0898 123-456`, `00359898123456` and `+359898123456` are all stored as
`+359898123456`. Any other value - `+49 30 1234567`, `12345`, an empty one - is left for the
`pattern` to judge.

::: info Normative
`normalize` MUST be accepted on a `string` or `text` field only. A conforming generator MUST apply
its transforms in the fixed order trim, strip, phone, case fold, `emptyToNull`, on every write of the record
through the generated application, so that every writer stores the same form, and MUST apply them
before the length check, `pattern` and `checks` read the value: each of them judges the value as it
will be stored. A value the transforms leave non-matching is still refused by `pattern`. A generated
form MUST apply the same transforms when the input loses focus.
`emptyToNull` MUST store a blank result - empty, or made only of whitespace, Unicode space separators
or zero-width characters - as no value (null), and the uniqueness key, `pattern` and `checks` MUST
read that no value.
`phone` MUST replace a leading `00` by `+`; otherwise it MUST replace a leading `0` by its `default`;
any other value MUST be left unchanged.
A generator MUST reject as an authoring error: `normalize` on any other type; an empty list; a
transform listed twice; `upper` together with `lower`; a `strip` with no characters; an argument on
`trim`, `upper`, `lower` or `emptyToNull`; an unknown transform; `emptyToNull` on a `required`
field; and a `phone` without an argument, with any key but `default`, or whose `default` is not `+`
followed by one to four digits, the first not `0`. A field declaring no `normalize` MUST generate byte-identical output.
:::

## label / countryLabels — what a field is called

A field's caption is the humanized form of its name, which is right most of the time and cannot
produce an acronym, a unit or a term of art: `nationalId` reads as "National Id". State it instead:

```yaml
fields:
  - { name: nationalId, type: string, label: National ID }
  - { name: iban,       type: string, label: IBAN }
```

The label is what every surface renders - the form caption, the list column header, the read-only
details block - and it seeds the field's entry in the default-language catalog, so it is translated
like any other label.

Some terms are fixed by the **company's country**, not by the language its users read the interface
in. A national identification number is called ЕГН in Bulgaria and Steuer-ID in Germany; an
English-reading accountant at a Bulgarian company needs the Bulgarian term, and a Bulgarian-reading
user at a German company does not. Declare such a label per country and let the tenant's country
resolve it:

```yaml
- name: nationalId
  type: string
  label: National ID
  countryLabels:
    BG: ЕГН
    DE: Steuer-ID
```

Keys are ISO 3166-1 alpha-2 country codes. Which country a deployment serves is a property of the
tenant, not of the model - the intent declares which term applies where, and nothing else.

::: info Normative
A field's `label:` MUST replace the humanized field name wherever the field is rendered, and MUST
seed its entry in the default-language catalog so it is translated like any other label.
`countryLabels:` declares label variants keyed by ISO 3166-1 alpha-2 country code, resolved from the
tenant's country and applied in **every** language: a label resolved by country is not a
translation, and MUST NOT be treated as one.
A country that declares no variant MUST fall back to `label:`, and a field that declares no label to
the humanized name, so a model declaring neither behaves as before.
A `countryLabels` key that is not a country MUST be rejected - it can never match a tenant, and
would leave the base label rendering with nothing reported. A blank `label:`, and a variant with no
label, MUST be rejected for the same reason.
:::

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

## labels — what a boolean reads as

A boolean value is shown as words, never as `true` / `false`. Without a declaration they are the
application's shared Yes / No, translated like any other label. Many fields are not a yes/no
question, and name their own:

```yaml
fields:
  - { name: active, type: boolean, labels: { true: Active, false: Inactive } }
  - { name: base,   type: boolean, labels: { true: Base,   false: Additional } }
```

The words are written in the default language, as `label:` is, seed the default-language catalog
next to the field's label, and are translated by the language catalogs the same way. A word YAML
reads as a boolean itself - `Yes`, `No`, `On`, `Off`, `True`, `False` - is quoted.

::: info Normative
A boolean value MUST NOT be shown as its raw `true` / `false`: wherever it is shown - a list cell, a
record's details, a filter's options and its applied-filter text, a form's value options, an export -
it MUST read as words. A field's `labels: { true: <word>, false: <word> }` gives the words; without
it they are the application's shared Yes / No. The words MUST seed the default-language catalog next
to the field's label, and resolve from the reader's language catalog, then the declared word, then
Yes / No.
`labels:` on a field that is not a `boolean`, a `labels:` missing `true` or `false` or carrying any
other key, and an unquoted word that YAML loads as a boolean MUST be rejected. The words never change
what is stored or filtered on, and a field declaring no `labels:` MUST generate as before, apart
from its values reading as Yes / No.
:::

## emptyText — what an empty value reads as

For many fields an empty value means something: a loan limit with no value is *no limit*, a
membership with no expiry date *never* expires, a nickname nobody chose is *not set*. Shown as a
placeholder mark, or left out of a details block that lists only filled values, the meaning is lost -
a reader cannot tell "no limit" from "not loaded" - and a sentinel value (`-1`, `9999-12-31`) has to
be known by every rule, check and report. State it instead:

```yaml
fields:
  - { name: maxLoans,  type: integer, readOnly: true, label: Loan limit, emptyText: No limit }
  - { name: expiresOn, type: date, label: Membership expires, emptyText: Never }
  - { name: nickname,  type: string, length: 40, emptyText: Not set }
```

The text is what the record page, its details, the list cells and record sheet, collection panels,
related-records registers and the subtitle or summary line print for an empty value; a details block
always shows the field's row. On the create and edit forms it is the placeholder of the field's
free-text or number input, telling the editor what leaving it empty means. It is written in the
default language, as `label:` is, and translated the same way. Nothing is stored: the data, the REST
answers, exports and prints are unchanged.

::: info Normative
Wherever a conforming generator shows a field's value as a value - a record's page and its details,
a list cell, a list's record sheet, a collection panel or related-records register, a record's
subtitle or summary line - an empty value (none, a blank text, an empty list) of a field declaring
`emptyText: <text>` MUST read as that text. A details block that otherwise shows only filled values
MUST show the row of such a field. The text MUST be the placeholder of the field's free-text or
number input on the create and edit forms, and MUST NOT be stored. It MUST seed the default-language
catalog next to the field's label and resolve from the reader's language catalog, then the declared
text. A field the reader may not see MUST NOT show its text. The text MUST NOT change what is stored,
served, exported or printed.
A blank `emptyText:`, and `emptyText:` on a `boolean`, a `uuid`, the primary key, a `required`
field, a document `number:`, a `placement: hidden` field, an `aggregate` field, the document title or
a chat message body, MUST be rejected when the model is read. A model declaring no `emptyText:` MUST
generate as before.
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

A calculated action is part of the record a write would store, so the write's [checks](#checks-declarative-validations) see what it derives - a `duplicate` over a field an action fills is asked on a create that left the field out. The action is therefore a computation, not a side effect.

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
- **On a write**, the field is filled only when it arrives empty: a create that leaves it out stores the computed date, and a date that is sent is stored as sent. An update that leaves the field out keeps the stored date, and computes one only for a record that holds none.
- **A missing input** - no date, no customer, a customer without days - leaves the field as it is.

::: info Normative
`follows:` is valid on a `date` field, as `addDays(<date field>, <days>)`: the first operand another `date` field of the same entity, the second an integer field of the entity or `<to-one relation>.<integer field>`. Any other expression, an operand of another type, and `follows:` on the primary key, on a generated field, or beside `readOnly`, `aggregate`, a calculated expression or action, `dependsOn`, `defaultValue`, `stampOn` or `fixedAfterCreate` are authoring errors. A write MUST store the date plus the days when the field arrives empty and both inputs have a value, MUST NOT replace a date the caller sent, and on an update that leaves the field out MUST keep the stored date. The write's checks read the completed record. A generated form that edits the field MUST recompute it when an input changes while it is empty or holds the date the form last computed, and MUST NOT change it once it holds another date.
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
- **`stampOn`** — `create` stamps the real number on insert; `issue` puts a placeholder on the field at create and stamps the real number when the process reaches the wired step, or when a transition declaring [`stamp: number`](/spec/glue#stamp-the-transition-issues-the-document-number) moves the record. Stamping is **idempotent** - re-issuing after an amend keeps the same number.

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

**A `DocumentTitle` is not necessarily platform-assigned.** Paired with [`number`](/spec/entities#document-numbering) the platform assigns the value and presents the field read-only. WITHOUT a `number` the title is authored by the user — the counterparty's own reference on an incoming document, for instance — and the create page must offer it as an editable control like any other field. Treating every title as assigned leaves a required field with no way to fill it, and the record cannot be created at all.

## Attachments and snapshots

Two `function` roles attach **files** to a record. Both are composition children of the record they belong to.

**`function: Attachment`** gives the master a *Files* panel — upload, download, delete. The entity's rows carry the file metadata; the binary content lives in the platform's document store:

```yaml
- name: CaseAttachment
  function: Attachment
  relations:
    - { name: Case, kind: manyToOne, to: Case, composition: true, required: true }
```

**`function: Snapshot`** is the immutable, **versioned printed copy** of a document master — the frozen artefact regulations and audits want. Each generation renders the master through its [print template](/spec/presentation#printable-documents) and stores the result as the next version; the copies appear in the same panel, download-only (never uploaded or deleted by the user):

```yaml
- name: SalesInvoiceCopy
  function: Snapshot
  relations:
    - { name: SalesInvoice, kind: manyToOne, to: SalesInvoice, composition: true, required: true }
```

A snapshot requires a **document** master (only a document has a print template to render from). Minting a copy is wired into the workflow: bind the generated snapshot handler (named `<Master>SnapshotGenerator`) as the `delegate:` of a [service task](/spec/processes#service-tasks) at the step that finalises the document — typically right after *issue*. Re-issuing after an amendment keeps the document's number and mints the next version, which pairs naturally with [`immutableWhen`](#immutablewhen-immutable-user-write-immutability) and an issue-stamped [document number](#document-numbering).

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
| `roles` | required - the roles, declared under [`permissions`](/spec/surfaces#permissions), that may create and revoke links; an empty list admits nobody, the administrator included |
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
[personal](/spec/surfaces#personal-and-partner-surfaces) entity (one that carries a `personal: true`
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
| `roles` | required - the roles, declared under [`permissions`](/spec/surfaces#permissions), that may create and revoke links; an empty list admits nobody, the administrator included |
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
[personal](/spec/surfaces#personal-and-partner-surfaces) entity (one that carries a `personal: true`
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

A rule about the moment a [create-from](/spec/glue#generates-create-from) runs is not a rule about a save. "Generate invoice" on a project month whose period has not ended is legitimate — the company decides when it invoices — but the person should be told first. A warning gated on the status the create-from moves its source to is asked of the person who invokes it, before anything is created:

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

A guard compares a keyed [aggregate](/spec/glue#aggregates-keyed-cross-entity-totals) against a minimum and decides what a violating write does:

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
the format records a field-level [history](/spec/entities#history-the-change-trail), a restricted property's
entries are withheld from a caller who may not read it. A derived value fed by a restricted field
(a [roll-up](/spec/glue#rollups-denormalised-parent-totals), an aggregated master total, a
[keyed aggregate](/spec/glue#aggregates-keyed-cross-entity-totals)) inherits the same allow-list unless it
declares its own — a sum of hidden figures is that figure one entity out. The generated UI SHOULD
omit the column or input for a caller who cannot read the field, and MUST derive that from what
the server actually withheld, not from a role list evaluated in the client.
:::

Edge rules: every listed role must be granted by the file's [`permissions`](/spec/surfaces#permissions) (a role
nothing grants hides the field from everybody, which is a typo far more often than an intention);
an empty list is rejected rather than read as "no restriction"; the primary key, the entity's
`identity` field and a document-title field cannot be restricted (hiding them breaks the page, not
the figure); a restricted field cannot be a [`label`](/spec/entities#label-a-stored-display-name) token. A
**report** over a restricted field is a warning, not a rejection — a report carries no field-level
scoping, so the author is told which report re-serves which figure and scopes the report's own
roles accordingly. `sensitive` and `visibleTo` are independent and compose: the first is about a
surface, the second about a role. A relation (a foreign key) cannot be restricted this way.

## immutableWhen / immutable — user-write immutability

```yaml
- name: JournalEntry
  immutableWhen: "Status == 2"   # while POSTED, user update / delete are rejected (join terms with ||)
- name: InvoiceSnapshot
  immutable: true                # append-only: a frozen copy stored when a record is finalised
```

`immutableWhen` requires a `function: EntityStatus` relation; `immutable: true` needs none and is mutually exclusive with it. System / workflow writes stay possible — corrections to an immutable record are flow-generated reversals, never edits.

The lock also covers the entity's **composition children**. A child declares no immutability of its own, but its writes maintain the master's derived values — a line resums the document's totals — so a line write on a locked document reaches exactly what the lock protects: the totals a stamped number, a frozen copy and a posted ledger entry were all taken from. [`locksWithMaster`](#lockswithmaster-a-child-collection-that-outlives-its-masters-lock) is how a collection opts out.

::: info Normative
A generator MUST refuse a user create, update or delete of a composition child whose master is currently immutable, unless that child declares `locksWithMaster: false`. The refusal MUST cover every user surface it generates, not only the affordances it renders — permitting the write through a different door undoes the lock as surely as removing it. It MUST NOT extend to system / workflow writes, which are what corrects an immutable record.
:::
## lifecycle — the legal status graph

Everything else about statuses is stated one edge at a time: `init:` says where a record starts, a [`transitions`](/spec/glue#transitions-guarded-status-flips) button guards the flips a user performs *through that button*, a workflow step sets a status, a [check](#checks-declarative-validations) files a rejected record in another. Nowhere does the file say which moves are legal *at all* — so any writer that is not a transition button (a workflow branch, a glue action, an API call) can move a document from any status to any other, and nothing notices.

`lifecycle:` states the whole graph, once:

```yaml
- name: SalesInvoice
  lifecycle:
    edges:
      - { from: DRAFT,  to: [ISSUED, CANCELLED] }
      - { from: ISSUED, to: [PAID, VOIDED] }
```

- One entry per **source** status, listing every status reachable from it. Both sides accept a [seeded status name or its id](/spec/data#status-references-name-not-number).
- The graph is always over the entity's `function: EntityStatus` relation, so it names no column; the nomenclature must be seeded in the same file (a status entity owned by another model is seeded there, and so is its lifecycle).
- A status not listed as any `from` is **terminal**; a status listed nowhere is simply unreachable through this entity.

::: info Normative
A conforming generator MUST validate every status write against the graph — user, workflow, glue, transition button alike — and reject a move no edge declares, with a message naming both statuses. Enforcement therefore belongs to the layer every writer passes through (the generated persistence layer), never to the transition endpoints alone, which would leave every other writer unguarded. Where the status relation declares `init:`, a record MUST also be *created* in that status - with `init: { from, valueFrom }`, in the status its related record names, when it names one: entering the lifecycle anywhere else skips the graph rather than travelling it.
:::

::: info Normative
With a lifecycle declared, `transitions` become **presentation over its edges**: each `from` status of a transition MUST reach its `setStatus` along a declared edge, and a status written by a workflow step or forced by a check's rejection MUST be one that some edge reaches. A conforming generator reports the disagreement when the file is read, not when the button is pressed — a reject path transiting through an approved status is exactly the mistake the graph exists to catch.
:::

It composes with the [`stage:` classification](/spec/data#stage-what-a-status-means-to-the-lifecycle): a stage says what a status *means* (draft, live, cancelled, void) and scopes reports by it; the lifecycle says how a record may *move* between statuses.

## phases — a moment an enrichment announces

Not everything a record needs is known when its row is inserted. An inventory ledger values stock at a moving average: the movement row is created when a goods document posts, and a listener on that create event reads the pool, computes the movement's cost, and writes it back.

That write-back must not raise an update event. An enrichment is not a user's edit, and publishing it as one re-fires every consumer that reacts to an edit. So the enrichment is silent — and a declarative consumer of the enriched value has no moment to bind. Bound to the create event it runs as a **sibling** of the enriching listener, with nothing ordering the two: it may read the row before the value is there and produce a perfectly balanced journal entry for a null amount, with the parse, the generation and the deployment all green.

`phases:` declares the moments an entity announces, giving that silent write a channel of its own:

```yaml
entities:
  - name: StockMovement
    phases: [costed]
    fields:
      - { name: id,        type: integer, primaryKey: true, generated: true }
      - { name: costValue, type: decimal, precision: 18, scale: 2 }
```

For each declared phase the generated data-access layer exposes an operation that **applies the enriched values and announces the phase in one write**. The enriching listener calls it instead of a plain silent write, so a consumer can never observe the announcement without the values, nor the values without an announcement.

A glue consumer then binds the phase instead of the insert:

```yaml
postings:
  - name: cogsPosting
    event: { onPhase: StockMovement, phase: costed }
    creates: JournalEntry
    backReference: StockMovement
    rule: { entity: PostingRule, match: { documentType: "Goods Issue" } }
    items:
      - { Account: rule(costOfSalesAccount), debit: "CostValue" }
      - { Account: rule(inventoryAccount),   credit: "CostValue" }
```

A phase-bound consumer receives the record exactly as a lifecycle-bound one does: the same payload, the same recipient paths, the same placeholders, the same optional `when:` guard. Only the moment differs — and the guard is optional here, because a phase already names one moment where a status transition is any status write.

**Rules.** A phase name is a lower-camel identifier, unique within its entity, and may not be named after a channel the platform itself publishes (an update, a delete, a status transition) — announcing one would re-fire that channel's consumers. An `onPhase` binding must name a declared phase of the bound entity; an undeclared one is rejected, since it would bind a channel nothing publishes to and the consumer would simply never fire. A `phase:` key on a binding of another axis is rejected rather than ignored. When the bound entity is owned by another model its phases are declared there, so the name is not resolvable from the consumer's side — the same limit a cross-model status nomenclature has.

Declare a phase only for what a listener adds **after** the insert. A calculated expression, a calculated action, a stamped document number and a document's own totals are already in the row the create event carries.

## locksWithMaster — a child collection that outlives its master's lock

An entity's immutability covers that entity **and the collections composed into it**. For some children that is wrong — a master that freezes its content says nothing about a collection recording what happens to the document afterwards:

```yaml
- name: Invoice
  immutableWhen: "Status == 3"        # ISSUED: the document's own content freezes
- name: InvoiceAllocation
  locksWithMaster: false              # ...but money keeps being recorded against it
  relations:
    - { name: Invoice, kind: manyToOne, to: Invoice, composition: true, required: true }
```

The canonical case is settlement: an issued invoice's lines are frozen — that is the audit trail — while payment allocations against it go on being recorded for months. Content and settlement are different lifecycles on the same document.

::: info Normative
`locksWithMaster` defaults to **true**, so a child that says nothing keeps freezing with its master — in the affordances a generator renders for that collection AND in the writes it accepts for it.

A generator MUST NOT extend a master's user-write immutability to a child collection declared `locksWithMaster: false` — including the **affordances it renders** for that collection, not merely the writes it accepts. A read-only rendering that the server would have permitted is the same defect as a refused write. One declaration governs both halves, so a generator's screen and its server can never disagree about a given collection.

The declaration is only meaningful on a composition child whose master actually declares immutability; a generator MUST reject it elsewhere rather than ignore it, since an inert declaration is indistinguishable from a working one until someone needs it. It does not apply to a document's own line items, which ARE the document's content.
:::

## history — the change trail

`audit: true` records only the **last** writer and time, in four columns of the row itself. Where a domain has to answer *what changed, from what to what, by whom, when* — for every write, for years — declare a history:

```yaml
- name: Contract
  audit: true
  history: true                  # every write is recorded as field-level deltas
  fields:
    - { name: id,     type: integer, primaryKey: true }
    - { name: amount, type: decimal }
```

The entity gains a **shadow history table** — a sibling of its own table, like the [multilingual](/spec/data#multilingual-data) language table — carrying one entry per property whose value actually changed on a write: the property, its old value, its new value, who wrote it, when, and whether the write came from a **user** or from the **system** (a roll-up total, a workflow write-back, a recomputed document total). A create is recorded as `null -> value` and a delete as `value -> null`, so the trail alone reconstructs the row at any point in its life. The record's own form shows it as a read-only **History** panel.

The source matters as much as the delta. Once a total the application recomputed and an amount a person typed sit in the same column, nothing downstream can tell them apart — and "who changed this" is the first question asked of a trail.

::: info Normative
The shadow table is **append-only by construction**: a generator MUST NOT emit any create, update or delete path to it — not a service, not an endpoint, not a UI affordance. Append-only enforced by policy is not append-only.

Every write path the generated data-access layer offers MUST append, including the targeted single-column and multi-column writes the system uses; a path that writes silently is worse than no trail, because the trail then reads as complete.

An entry MUST record whether the write was a user write or a system write.

Only properties whose value actually changed are recorded. Values that differ solely in representation (a decimal of a different scale, a translated overlay of a stored value) are NOT changes, and a generator MUST NOT record them as such.

The primary key and the audit columns are NOT tracked — the key never changes and the audit columns restate what the entry already carries.

A [scoped surface](/spec/surfaces#personal-and-partner-surfaces) that hides `sensitive:` fields MUST NOT be given a history it cannot filter: either the trail it exposes excludes those properties, or it exposes none. Leaking a hidden field's old and new values defeats the scoping exactly.

Rows written outside the generated data-access layer — [seeds](/spec/data#seeds), direct database writes — have no history, and a conforming tool documents that rather than implying completeness.
:::

## hierarchy / leafOnly — tree entities

```yaml
- name: Account
  hierarchy: Parent                                     # the tree edge (a self-relation)
  relations:
    - { name: Parent, kind: manyToOne, to: Account }
# elsewhere - only leaf accounts are referenceable (server-enforced):
- { name: Account, kind: manyToOne, to: Account, model: accounts, leafOnly: true }
```

The list renders as an expandable tree; the server rejects cycles and leaf-only references to a node that has children.

A self-reference that is a tree but wants none of the tree list - a task's parent task - declares the edge alone with `tree: true`. Optional `treeMessage:` replaces the refusal text:

```yaml
- name: ProjectTask
  relations:
    - { name: Parent, kind: manyToOne, to: ProjectTask, tree: true, treeMessage: "A task cannot sit under itself" }
```

The edge never closes a cycle, and neither does the `hierarchy:` edge, which is a tree edge without the key. A reference that landed on a leaf keeps it one: a node that leaf-only references point at cannot gain a child.

::: info Normative
For a relation declaring `tree: true`, and for the relation an entity names as its `hierarchy:`, a generator MUST refuse a create or an update whose value for the relation is the row itself or one of its descendants, as invalid input naming the relation, carrying `treeMessage:` where one is declared. The refusal MUST hold for every writer of the entity and under concurrency: two writes that would together close a cycle MUST NOT both commit. A cycle already in the stored data MUST end the walk rather than loop it, and an update MUST be asked only when it changes the relation. `tree: true` on anything but an optional, non-composition `manyToOne` onto the declaring entity in the same model, `treeMessage:` without `tree: true` and a blank `treeMessage:` are authoring errors.

A generator MUST refuse a create of a row of a `hierarchy:` entity, and an update that changes its edge, whose new parent is referenced through any `leafOnly: true` relation - whatever model declares it - as invalid input naming each referencing entity and the number of its rows. A child and a leaf-only reference written to the same node concurrently MUST NOT both commit.
:::

## See also

- [Relations & multi-model](/spec/relations) — how entities reference one another, within and across models.
- [Data, seeds & naming](/spec/data) — how the physical table and column names are derived.
- [DSL reference](/reference) — one-line lookup for every construct.
