---
title: Entities and fields
description: Entities and their fields - field attributes, logical types, the stored form, captions, and what an empty value reads as.
---

# Entities and fields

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
| `defaultValue` | the field's default: the column default, the reason a `required` field is not demanded from the caller, and the value a **new** row is seeded with in the UI (see [Field defaults](/spec/field-behaviour#defaultvalue-field-defaults)) |
| `unique` | a UNIQUE constraint (e.g. a code or business key); `{ ignoreCase: true }` on a `string` / `text` field refuses a value another record holds in any letter case (see [unique: ignoreCase](/spec/field-behaviour#unique-ignorecase-a-key-in-any-letter-case)) |
| `single` | on a `boolean`: at most one row holds `true`, among every row or per a to-one relation's value (`single: { per: <relation> }`); a write taking the flag demotes the holder, or is refused with `onConflict: refuse` (a conflict naming the field, in the reader's language, with the entity, the field and the scope named by their translated labels). With `required: true` the flag never leaves a scope that has rows without a holder: the holder can be neither written `false` nor deleted until another row takes the flag (invalid input naming the field, in the reader's language, with the entity and the field named by their translated labels); a scope's first row may be created without it, and its last row may be deleted |
| `label` | what the field is called in the UI, replacing the humanized name (see [what a field is called](#label-countrylabels-what-a-field-is-called)) |
| `countryLabels` | label variants resolved from the tenant's country rather than the reader's language (see [what a field is called](#label-countrylabels-what-a-field-is-called)) |
| `labels` | on a `boolean` field, the words its two values read as (see [what a boolean reads as](#labels-what-a-boolean-reads-as)) |
| `emptyText` | the text an empty value reads as wherever the field is shown (see [what an empty value reads as](#emptytext-what-an-empty-value-reads-as)) |
| `visibleTo` | an allow-list of roles that may read the field, enforced where the data leaves the server (see [Role-scoped field visibility](/spec/field-behaviour#role-scoped-field-visibility-visibleto)) |
| `precision` / `scale` | override the decimal default (16, 2) |
| `roundTo` | round a money amount to its currency's minor units: a to-one path ending in an integer field (see [roundTo](/spec/field-behaviour#roundto-an-amount-in-its-currencys-minor-units)) |
| `follows` | on a `date` field, follow another date plus a number of days until the user sets it: `addDays(<date field>, <days>)` (see [follows](/spec/field-behaviour#follows-a-date-that-follows-another-date)) |
| `readOnly` | rendered read-only in the UI (e.g. a calculated total) |
| `major: false` | keep the column off the compact list table (still on the detail page) |
| `size` | form control width on a 12-column grid |
| `calculatedOnCreate` / `calculatedOnUpdate` | an expression assigned to the property on insert / update |
| `calculatedActionOnCreate` / `calculatedActionOnUpdate` | a server-side action call-out (see [Calculated fields](/spec/field-behaviour#calculated-fields)) |
| `number` | turn a string field into a platform-numbered document field (see [Document numbering](/spec/field-behaviour#document-numbering)) |
| `sensitive` | strip this field from scoped (personal / partner) surfaces (see [Scoped surfaces](/spec/roles-and-tools)) |
| `renamedFrom` | the field's former name: applying the file renames the stored column, so the values keep up with the rename (see [renamedFrom / dropped](/spec/field-behaviour#renamedfrom-dropped-evolving-a-table-that-already-holds-data)) |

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
| `history: true` | records every write as field-level deltas in a shadow history table (see [history](/spec/lifecycle#history-the-change-trail)) |
| `multilingual: true` | makes string properties translatable (see [multilingual data](/spec/data-and-naming#multilingual-data)) |
| `label:` | a stored, read-only display name (see [label](/spec/field-behaviour#label-a-stored-display-name)) |
| `function:` | an explicit presentation role (see [function](/spec/field-behaviour#function-the-presentation-role)) |
| `order:` | sequences form controls and list columns |
| `orderBy:` | the default order of the rows in lists and pickers (see [row order](#row-order)) |
| `duplicable:` | adds a *Duplicate* button that clones a document through the normal create path (see [what a copy does not carry over](#what-a-copy-does-not-carry-over)) |
| `createItems:` | creating a record with a source document picked copies that document's lines (see [createItems](#createitems-a-plain-create-copies-the-sources-lines)) |
| `imports:` | injects import lines into the generated data-access layer (pairs with calculated actions) |
| `aggregate: true` | on a document master's numeric field, keeps it equal to the sum of the items' same-named field |
| `kind: setting` | marks the entity as nomenclature / configuration (see [Setting entities](/spec/field-behaviour#setting-entities)) |
| `dropped:` | former field / to-one relation names whose columns applying the file removes, data included (see [renamedFrom / dropped](/spec/field-behaviour#renamedfrom-dropped-evolving-a-table-that-already-holds-data)) |

### Control order

By default the generated UI controls follow declaration order - all fields first, then to-one relations last. Give an entity an `order:` list of property names to sequence them explicitly, interleaving fields and relations for a better layout:

```yaml
- name: OrderItem
  order: [Id, Order, Product, Name, Quantity, UoM, Price, Total]
  fields: [ ... ]
  relations: [ ... ]
```

Names match field / relation names (case-insensitive). A partial order is fine - any property not listed keeps its default position and is appended after the listed ones.

### Row order

`orderBy:` is the default order of the entity's rows, in its lists and in every picker that targets it:

```yaml
- name: Account
  orderBy: [number]                                # ascending; a single term needs no list
- name: SalesInvoice
  orderBy: [{ field: date, dir: desc }, number]    # newest first, then by number
```

A term is a field or a to-one relation of the entity. Rows with equal values follow the primary key, ascending, and so does every row of an entity that declares no `orderBy:`. A page therefore means the same rows whichever of them were edited, and a client that reads a long list page by page gets every record once.

::: info Normative
The primary key, ascending, MUST be the last criterion of the order unless a term names it already, and MUST be the whole order of an entity without `orderBy:`; this holds for every paged read of the entity's rows, one sorted by the reader included.
:::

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

A document that a [create-from](/spec/generates#generates-create-from) makes from a source document is usually also created on its own - from its own form, or by a client - with the source picked in a to-one relation. A create-from copies the source's lines only through its button on the source; `createItems` says which lines the plain create copies:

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
