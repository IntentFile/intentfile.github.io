---
title: Transitions, postings, reversals and lookups
description: Guarded status flips, source-document to ledger postings, reversals, derived rows and register lookups.
---

# Transitions, postings, reversals and lookups

Part of the chapter [Declarative glue](/spec/glue).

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

**Normative.** A reversal is a [create-from](/spec/generates#generates-create-from) whose source and target are `forEntity`. It MUST create the twin, its lines and the back-link write as one atomic unit, through the same write path as any create of that entity, so its validations, its document numbering, its initial status, its processes and any date-based period lock all apply: a twin dated into a closed period MUST be rejected with nothing written. The twin MUST start at the entity's initial status rather than the original's.

**Normative.** Every field and to-one of the header and of its line items MUST be copied as it stands, except the primary key, `unique` fields, numbered fields, calculated and aggregated fields, the status relation, a personal owner, `link`, `backLink`, the line's composition reference (which points at the twin) and every `defaults:` key. Each `negate` name MUST be a decimal field of the header or its lines and is copied negated, on the same side; a rate or a quantity that multiplies an amount is not negated.

**Normative.** `link` and `backLink` MUST be to-ones of `forEntity` to itself. The back-link MUST be written on the original as a system write that a user-write immutability rule (`immutableWhen`) does not refuse; nothing else of the original changes.

**Normative.** `when` MUST compare the entity's status relation with one status (a [status name](/spec/data-and-naming#status-references-name-not-number) or its id); the action is offered in that status only and MUST be rejected in any other. Each `refuse` entry is a condition over the original's own fields and to-ones — one comparison or an ANDed list, `<field> ==|!= <value | null>` — and MUST reject the reversal with its `message`. Refusals MUST be decided under exclusive access to the original, so two concurrent reversals of one document cannot both pass them.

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

**Normative.** All three outcomes are first-class and MUST be distinguished. Exactly one covering row fills the relation. No covering row (`notFound`) and more than one covering row (`ambiguous`) MUST both leave the relation unset: a conforming generator MUST NOT choose between candidate rows. Each outcome MAY carry a `setStatus` routing the record, which requires the record to declare a `function: EntityStatus` relation and accepts a [status name](/spec/data-and-naming#status-references-name-not-number) as well as an id.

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

When the entity declares a [`lifecycle`](/spec/lifecycle#lifecycle-the-legal-status-graph), a transition is presentation over its edges: its `from`/`setStatus` pair must be one, and the graph — not the button — is what every other writer is held to as well.

A transition may carry a [notify block](/spec/notify#the-notify-block-and-attach-print) — "on Void, tell the customer" — attempted after the flip has committed, and unable to fail it.

The guards and the status write are one unit: the same transition fired twice at once moves the record once, and the second request is refused as a flip from the new status would be. A create-from guarded by the statuses its source may stand in holds the same way - four clicks on one confirmed proforma create one invoice.

### stamp — the transition issues the document number

A transition MAY declare `stamp: number`. It is then the document's Issue: the entity's [`number: { stampOn: issue }`](/spec/field-behaviour#document-numbering) is drawn and written together with the status, so a draft holds no number and a draft deleted before it is issued leaves no gap in the series.

```yaml
transitions:
  - { name: IssueProtocol,  forEntity: VatProtocol, from: [DRAFT], setStatus: ISSUED, stamp: number }
  - { name: CancelProtocol, forEntity: VatProtocol, from: [DRAFT], setStatus: CANCELLED }
```

::: info Normative
`stamp` MUST be refused with any value other than `number`, and on a transition whose entity declares no `stampOn: issue` number field. A conforming generator MUST check the move — its lifecycle edge and the checks gated on the target status — before it draws a number, MUST write the number and the status in one write, and MUST return a drawn number when that write is refused, so that a refused move spends no value of the series. A document whose number field already holds a number MUST keep it. Only the transition that declares `stamp: number` draws the number.
:::

### prompt — the transition asks for input

A transition may declare `prompt:` — the input a move must carry, asked when the button is pressed: the reason an issued invoice is voided, which the record's `immutableWhen` lock does not let anyone type on it first. Each entry names a field or a to-one relation of the record being moved, with the [`generates` prompt](/spec/generates#recorded-from-the-document-it-settles-prompt-and-link) grammar: `field`, and `required`.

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

The button opens an input form instead of the plain confirmation. The answers are written in the same write as the status, so the lock — a rule about user edits — does not refuse them, and a [check](/spec/checks#checks-declarative-validations) gated on the target status reads them. A required answer left out refuses the move, naming the field; an optional one left out leaves the field as stored. An answer is held to its field's rules, as an update of the record is: one that is not of the field's type, is longer than its `length`, is off its `pattern`, or names a to-one target that does not exist refuses the move naming the field — the lock does not stop the answers, but the field's own rules do, so a voided invoice can never be left pointing at an invoice that is not there. Declare a field only the move writes `readOnly: true`; a date stamped with the move is a `stampOn: { status }` field, not a prompt.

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

Compare with [`generates`](/spec/generates#generates-create-from): that creates ONE document from a user action, while `posts` emits N mapped rows automatically and idempotently on an event.

## Guardrails

- **Curated vocabulary, not a general DSL.** Real logic is a `script` step or a hand-written hook — the escape hatch is non-negotiable.
- **Every generated glue artefact has an override switch**, so a hand-written class can replace any single generated one.
- **Secrets and endpoints via `@config:`**, never inline.
- **Bindings validated at parse** — a dangling `customer.namez` fails fast, not at runtime.
- **The boundary is stated, not discovered.** What deliberately lives outside the format — protocol, algorithm, statutory form — and the hand-off each one takes is specified in [the scope boundary](/spec/#the-scope-boundary), and an authoring assistant is required to say when a requirement crosses it.
