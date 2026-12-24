---
title: Data, seeds & naming
description: Seed data (inline rows, CSV-backed sets and translation seeds), multilingual data and UI, and the physical table / column naming rules.
---

# Data, seeds & naming

## seeds

```yaml
seeds:
  - name: order-statuses
    entity: OrderStatus
    rows:                                   # inline rows: small nomenclatures
      - { id: 1, name: DRAFT, stage: draft } # what the status MEANS to the lifecycle
      - { id: 2, name: ISSUED, stage: live }
      - { id: 8, name: CANCELLED, stage: cancelled }
      - { id: 9, name: VOIDED, stage: void }
  - name: cities
    entity: City
    rows:
      - { id: 1, name: Sofia, Country: 34 } # a foreign key by the relation's authored name (case-sensitive)
  - name: countries
    entity: Country
    file: data/countries.csv                # large sets: a developer-owned CSV in a subfolder
  - name: uoms-bg
    entity: UoM
    language: bg                            # a translation seed for a multilingual entity
    rows:
      - { id: 8, name: "Килограм" }
```

Generates a seed-import descriptor + CSV per seed. Two shapes:

- **`rows:`** — inline seed data, right for small nomenclatures whose values are part of the flow (statuses, methods).
- **`file: data/<name>.csv`** — an authored CSV under a `data/` subfolder, right for bulk nomenclatures and prepopulated demo data. A foreign key is set by the relation name (`Country: 34`).

::: info Normative
Row keys must match a field name, a **to-one** relation name (a collection has no column to set), or the `stage` marker below, **exactly** (case-sensitive). A key matching none of those is an authoring error, reported with the nearest declared name — see [unrecognised keys](/spec/#unrecognised-keys). Accepting it would drop the column, and a dropped NOT NULL foreign key makes the import skip **every** row: a nomenclature that imports as zero rows, behind a fully green pipeline.
:::

::: info Normative
A `date` field takes `yyyy-MM-dd`; a `timestamp` field takes `yyyy-MM-dd HH:mm:ss`, or an ISO 8601 date and time with an offset (`2026-11-02T10:30:00Z`) for one moment everywhere. A value means the same quoted and unquoted, and the day of a `date` MUST NOT depend on the time zone of the machine that generates or imports the seed. A value that is not a valid date or timestamp for its field - a day the calendar does not have, or a date without a time on a `timestamp` - is an authoring error, reported with the seed and the field. A `file:` seed's CSV is not checked.
:::

A seed with `language: <code>` is a **translation** seed: it fills the per-language values of a `multilingual: true` entity, carrying the base row's `id` plus the translatable fields only.

An entity translated into several languages has one translation seed per language, all filling the one translation table of the entity. A translation row is the record it translates and the seed's language - not a number of its own - so the seeds of two languages fill different rows in whatever order they are imported, and importing one language again leaves the other as it is.

::: info Normative
A translation row is identified by the record it translates (its `id`) and the seed's language. An implementation MUST import the translation seeds of one entity so that a language's rows never replace another language's, in any import order, and so that importing a language's seed again updates that language's translations of the records it names (when the seed updates existing rows) and adds the missing ones. A record translated more than once into one language - within one seed or across the entity's translation seeds of that language - is an authoring error. A translation of a record the entity's inline seed rows do not declare is an authoring error where every base row is known; both are reported with the seed's name.
:::

### stage — what a status means to the lifecycle

A seed row of a **status nomenclature** (the target of a `function: EntityStatus` relation) may classify itself with `stage`, a closed vocabulary:

| Stage | Meaning |
| --- | --- |
| `draft` | Nobody has issued it yet — visible to its author, not yet economically real. |
| `live` | It counts: issued, sent, paid — anything in normal circulation. |
| `cancelled` | Withdrawn before it ever became live. |
| `void` | Deliberately retired while keeping its number — out of circulation by design. |

The classification exists because a status **id is data, but its meaning is not**: without it, "the rows that count" can only be expressed as a predicate over positional ids, repeated in every report and guard that needs it. With it, the meaning is declared once, where the nomenclature is defined, and consumers resolve it: a [report's `scope`](/spec/reports#lifecycle-scope) decides what an aggregate counts, and an [event-driven create-from](/spec/generates#a-retired-target-stops-blocking-its-source) decides whether an already generated document still blocks its source.

::: info Normative
`stage` is **metadata, not data**: it MUST NOT be emitted as a column of the seeded table. A row carrying `stage` MUST also carry the entity's primary key (the stage classifies that id). A value outside the vocabulary is an authoring error. An entity that declares its own `stage` property cannot be classified this way — the collision MUST be reported rather than resolved by guessing.
:::

### Status references — name, not number

Everywhere the file names a status — a [transition's](/spec/transitions-and-postings#transitions-guarded-status-flips) `from` and `setStatus`, a relation's `init`, a status-setting step's `value`, [`abortOn`](/spec/processes#aborton-cancel-the-instance-on-a-terminal-status)'s `status`, a [check's](/spec/checks#checks-declarative-validations) `status` / `setStatus`, [`immutableWhen`](/spec/lifecycle#immutablewhen-immutable-user-write-immutability), a [`lifecycle`](/spec/lifecycle#lifecycle-the-legal-status-graph) edge, a [posting's](/spec/transitions-and-postings#postings-source-document-to-ledger) event guard, a [report's](/spec/reports#reports-1) `filter` — the seeded **name** may be written instead of the id:

```yaml
transitions:
  - { name: VoidInvoice, forEntity: Invoice, from: [ISSUED, SENT], setStatus: VOIDED, when: "Paid == 0" }
reports:
  - { name: OverdueInvoices, source: Invoice, filter: "balance > 0 AND Status != VOIDED", measures: ["sum(total)"] }
```

A status id is **positional**. Inserting a status into the middle of a nomenclature shifts every later id, and every guard authored against the old numbering keeps producing well-formed output that now means a different status — a defect no downstream check can see, because the emitted constant is valid. A name cannot be silently retargeted.

::: info Normative
A status name is resolved against the seed rows of the nomenclature it belongs to, and the resolution happens before any other validation, so every later rule sees the resolved id. An unresolvable name is an authoring error naming the known statuses — never a silently-kept token. Numeric ids remain valid everywhere. A name has no ordering, so an ordering comparison against one (`Status >= ISSUED`) is an authoring error; express "the rows that count" as a [`scope`](/spec/reports#lifecycle-scope). A nomenclature owned by another model is seeded there, so a name cannot be resolved against it — such a reference is an authoring error directing the author to the numeric id.
:::

## Multilingual data

Two independent things get translated: the **data** in multilingual entities, and the generated **UI labels**.

### Data

Mark an entity `multilingual: true` and its string-typed properties gain per-language values in a sibling translation table. Every read overlays the translated values for the caller's requested language; untranslated content falls back to the default language. Author the translations as [seeds](#seeds) with a `language:` code.

```yaml
languages: [en, bg]        # top level: the languages THIS module provides translations for
entities:
  - name: UoM
    kind: setting
    multilingual: true
    fields:
      - { name: id,   type: integer, primaryKey: true, generated: true }
      - { name: name, type: string,  required: true, length: 100 }
```

The set of languages the whole stack supports is a platform concern, never defined per module. The top-level `languages:` only declares which languages this module provides.

A data language is named by its two-letter lower-case code, the same code everywhere: in `languages:` and in a translation seed's `language:`. It is the code a reader's requested language is reduced to (`bg-BG` reads as `bg`), so a code of another shape would either fail to load or never be matched.

::: info Normative
A `languages:` entry and a translation seed's `language:` MUST be an ISO 639-1 language code: two lower-case letters. Any other value - a locale tag, an upper-case code, a three-letter code - is an authoring error naming where it is written and the value.
:::

A module's `languages:` declares its intent; what its data holds is what its translation tables hold. Whether a multilingual entity's data is translated into a language is answered by counting its records that have no translation row in that language.

::: info Normative
An implementation that reports untranslated data MUST judge each `multilingual: true` entity by its stored translations: per supported language other than the module's base language - the first entry of its `languages:`, else the default one - the number of its records and of those with no translation in that language. A record is untranslated in a language unless its translation in that language holds a value for every translatable property. A supported language written with a region is counted as its primary subtag. It MUST NOT report an entity whose records are all translated because the module does not declare the language, nor leave one unreported because the module declares it. It MAY fall back to the `languages:` declaration only for a module whose stored translations cannot be read. The counts are given only to a reader who may read the entity.
:::

The generated application reads the translations; it never writes them. A save that changes a translated value in the language the record is translated into is therefore refused rather than answered as a success with the change lost, and a deleted record takes its translations with it.

::: info Normative
The generated application MUST NOT store a translation. A write of a `multilingual: true` record, in a language the record has a translation in, that changes a translated value MUST be refused naming the property - never answered as a success with the change lost; a write that sends the translated value unchanged MUST keep the stored base value. Deleting a record MUST remove its translations.
:::

A [report](/spec/reports#reports-1) reads the same data, so it reads it in the same language: a column bound to a translatable property is shown translated, whether the report is rooted at the multilingual entity or reaches it through a relation. A report grouping by a multilingual nomenclature therefore shows the same term as the pages beside it — before this was stated, a status column could read `DRAFT` next to a list reading the translated word, from the same record.

::: info Normative
Every read of a translatable property of a `multilingual: true` entity is served in the caller's requested language, and a report column bound to such a property is such a read. What a report **matches** is unaffected: a report's `filter:` and its [`scope`](/spec/reports#lifecycle-scope) are evaluated against the stored, untranslated values — so translating content can never change which rows a report returns, only how they read. A report parameter is the exception: its value is typed by the reader, so a parameter whose target is shown translated MUST be compared with the value the column shows - the translation in the caller's requested language, else the stored value. A property with no translation for the requested language, and a caller who requested none, both read the stored value.
:::

A record has at most one translation per language, and the language is stored as its lower-case code, the one a translation seed declares. Every read of the entity, a search in the reader's language and a report all rely on it, so it holds for whatever writes the translations, not only for the seeds. A translation loaded as `BG`, or a second `bg` translation of the same record, would otherwise read on the form and be missed or counted twice by the report beside it, with no error anywhere.

::: info Normative
A conforming generator MUST declare on the translation storage of a `multilingual: true` entity that a record has at most one translation per language and that a translation's language is stored as a lower-case code, so that the storage refuses a translation breaking either, whichever writer supplies it. An application deployed before this rule MUST NOT fail to upgrade because its stored translations break it, and its stored translations MUST NOT be changed by the upgrade: the rule is enforced once they comply, and until then the reason it is not enforced MUST be reported.
:::

A read in a translated language shows the translation, so what a reader sends back is the translation, not the record's own value. A write made in that language must not store it as the record's own value: a reader who changed only the price of a unit of measure would otherwise replace its stored name with the translation they were shown, for every reader.

::: info Normative
A write to a `multilingual: true` entity made in a language in which the record has a translation MUST keep the stored value of every property that language translates, and MUST write every other property as sent; this holds for every write that replaces the record's values, including one merged onto a read of the record. A write made in a language in which the record has no translation writes every property as sent. A write never changes a translation.
:::

#### The language of a render

A **render** — the interactive print, a versioned copy, a document or report attached to a message — has a language of its own: chosen in the print action, or declared by `language:` / `languageFrom:`. That language selects the [template](/spec/views-and-print#printable-documents), and it is also the language the render's data is read in. A document names its language in its heading and must not contradict it in its body: a Bulgarian invoice reading `ФАКТУРА` over a payment method reading `Bank transfer` is one document in two languages.

The distinction matters because a render is not a read by a caller. The interactive print has one, but the reader's browsing language is not the language they just chose to print in; a copy minted by a workflow, or a document attached by a scheduled or event-driven message, has no caller at all. Those last two are the renders nobody re-reads before they leave — the archived copy an audit is answered from, and the copy the counterparty receives with no application around it.

::: info Normative
The language a render is produced in is the requested language for every read performed to produce it, including reads made where there is no caller to ask. A render never resolves its data in a language other than the one its template was selected in.

The per-property fallback is unchanged: a property with no translation in the render's language reads its stored value, so a render language the model provides no translations for produces a document in the default language rather than an error.

What a render **selects** stays evaluated against the stored, untranslated values — a print template's row filter and an attached report's `filter:` / [`scope`](/spec/reports#lifecycle-scope) alike — so a language can change how a rendered document reads but never what it contains.

A render's language applies to that render alone: consecutive renders in different languages are each produced in their own.
:::

### Keys are not translated

Some string properties are **keys, not labels** — the column a [posting](/spec/transitions-and-postings#postings-source-document-to-ledger)'s determination rule matches on, the business key an [arrival](/spec/integration#inbound-arrivals-from-outside)'s lookup resolves a relation by, a code another model refers to. Such a value identifies a row; it is not text to be read in the reader's language. Declare it `translatable: false`:

```yaml
entities:
  - name: PostingRule
    kind: setting
    multilingual: true
    fields:
      - { name: id,           type: integer, primaryKey: true, generated: true }
      - { name: name,         type: string }                       # a label - translated
      - { name: documentType, type: string, translatable: false }  # a key - never translated
```

Without the marker the comparison is on a moving target: the read overlay shows the translated value, saving the row from the UI writes the translated value into the stored column, and from then on the literal the intent was authored with matches nothing. Nothing fails — the rule simply stops applying, in one language, for as long as it takes someone to read the data and notice.

::: info Normative
A property marked `translatable: false` carries no per-language value: no column in the entity's translation table, never overlaid on a read, read as stored in a report column, and refused in a translation seed. The default is `true`, and declaring it explicitly changes nothing. The marker must be able to mean something: on an entity that is not `multilingual: true`, or on a property that is not string-typed, it is an authoring error rather than an accepted no-op. A property a determination rule matches on, and a property a business-key lookup resolves by, must not be translated — matching on a translated property is an authoring error naming this marker.
:::

A value the implementation issues is never a label to translate: a `uuid`, a document number, or a property the implementation adds to the entity on its own.

::: info Normative
A value the implementation issues carries no per-language value, as if marked `translatable: false`: a `uuid` field, a field with `number:`, and every property the implementation adds to the entity on its own. A translation seed that sets a `uuid` or a numbered field is an authoring error.
:::

### UI labels

Generation also emits a per-project translation catalogue for every generated label: entity names (a humanised singular plus a plural form), field labels, form and report names, and report column headers. The default locale is generated for you; a translator adds a sibling locale folder with the same keys. The UI renders through these keys, falling back to the baked default label for any key a locale has not translated.

A message delivered from the catalog - a refusal or a warning - follows the catalog's two conventions for words that change with their context. When its parameters carry a whole-number `count`, the entry `<key>_<category>` is chosen by the count's plural category in the catalog's language (`zero`, `one`, `two`, `few`, `many`, `other`), and the plain `<key>` stays the fallback, so a catalog written before keeps working:

```json
{
  "checks": {
    "deleteReference_one": "{count} запис ({label, lowercase})",
    "deleteReference_other": "{count} записа ({label, lowercase})"
  }
}
```

A label that sits inside a sentence opts into lower case per phrase with `{name, lowercase}` (or `{{name, lowercase}}`): each word is lower-cased except one of more than one letter written entirely in capitals, so "Ставка ДДС" reads "ставка ДДС". A language that keeps a label's capital mid-sentence simply writes `{name}`.

::: info Normative
When the parameters of a catalog message carry a whole-number `count`, a conforming generator MUST resolve the entry `<key>_<category>`, where `<category>` is the CLDR cardinal plural category of the count in the catalog's language, before `<key>`, and MUST fall back to `<key>` when that entry is absent. It MUST insert a `{name, lowercase}` or `{{name, lowercase}}` placeholder lower-cased word by word, keeping a word of more than one letter that is entirely in capitals, and MUST leave a value whose format it does not know as it is. It MUST seed the default-language catalog with the plural forms of a message it delivers with a `count`.
:::

## Naming and tables

- The top-level `name:` is the intent's identity. Single-file outputs are named after it; the physical table prefix is its upper-snake form.
- **Physical table names are intent-prefixed**: `<INTENT>_<ENTITY>` in upper-snake (`ORDERS_ORDER`), applied consistently across the data model, reports and seed imports. This dodges reserved words and cross-project collisions in a shared schema.
- Property names are PascalCase in the generated model (`loanedOn` → `LoanedOn`); physical columns stay `UPPER_SNAKE`. You author in lower camelCase.
- A multilingual entity's translations land in a sibling `<TABLE>_LANG` table.

Because every table is intent-prefixed, many independent intent models share one schema without colliding — the foundation of a [multi-model application](/spec/relations#multi-model-applications).

## See also

- [Entities & fields](/spec/entities) — the fields a seed populates and the `multilingual` attribute.
- [Relations & multi-model](/spec/relations) — why intent-prefixing lets many models coexist.
- [Presentation](/spec/presentation) — reports and labels that localise through the catalogue.
