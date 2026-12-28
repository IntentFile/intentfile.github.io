---
title: DSL reference
description: A one-line-per-construct index of the Intent File DSL, with a minimal snippet each and links into the full specification.
---

# DSL reference

The quick lookup surface: one line and a minimal snippet per construct. For rules, edge cases and worked examples, follow the links into the [specification](/spec/).

| Construct | What it gives you |
| --- | --- |
| [`entities`](/spec/entities) | tables + CRUD UI + a generated data layer & API |
| [field / relation attributes](/spec/fields#fields) | uniqueness, layout, read-only, dropdown filtering, cascades |
| [`entities.unique`](/spec/field-behaviour#unique-a-business-key-over-more-than-one-field) | a business key spanning more than one field or to-one relation, or one to-one relation (at most one row per target) |
| [`unique: { ignoreCase: true }`](/spec/field-behaviour#unique-ignorecase-a-key-in-any-letter-case) | a field key that refuses a value another record holds in any letter case, while the stored value keeps its case |
| [`generated: { from }`](/spec/fields#generated-from-where-generated-keys-start) | the first value a generated primary key takes, and the floor a seed import never moves the key counter below, so generated keys stay out of a seeded key range |
| [`renamedFrom`](/spec/field-behaviour#renamedfrom-dropped-evolving-a-table-that-already-holds-data) | a field's former name: the stored column is renamed in place, so the values move with the new name |
| [`entities.dropped`](/spec/field-behaviour#renamedfrom-dropped-evolving-a-table-that-already-holds-data) | former field / to-one relation names whose columns are removed, data included - a field merely deleted from the file keeps its column |
| [`visibleTo`](/spec/field-behaviour#role-scoped-field-visibility-visibleto) | an allow-list of roles that may read one field, enforced on the wire |
| [`pattern`](/spec/fields#fields) | an input-format regular expression enforced in the UI and server-side |
| [`normalize`](/spec/fields#normalize-the-stored-form) | a text field's stored form - trim, strip characters, fold case, a blank stored as no value, a national phone number given its dial prefix - applied on every write before `pattern` and `checks` read it |
| [`patternMessage`](/spec/fields#fields) | what a value off a field's `pattern` is refused with, translated |
| [`format`](/spec/fields#format-a-named-input-format) | a named input format: `email`, `iban` (the shape and the ISO 7064 check digits), or `url` (an http(s) address, shown as a link) |
| [`single`](/spec/fields#fields) | a boolean at most one row holds, fleet-wide or `per` a to-one; `required: true` keeps a holder on every scope that has rows |
| [`defaultValue`](/spec/field-behaviour#defaultvalue-field-defaults) | a field default: column default, satisfies `required`, and seeds a new row in the UI |
| [`dependsOn`](/spec/relations) | link a dropdown to another (or to several - each one picked narrows it), copy a value from the referenced record, or default a line from the open document header |
| [`follows` (relation)](/spec/relations#a-to-one-that-follows-a-lookup-follows) | a to-one follows a lookup by a typed value (longest prefix, equal field, or another to-one's target) until the user picks one; `{ of, otherwise }` names the record taken when nothing matches, and beside `readOnly: true` it is derived on every write |
| [`inlineCreate`](/spec/relations#relation-attributes) | `false` keeps a to-one picker to existing rows - no create-from-the-picker |
| [`function`](/spec/field-behaviour#function-the-presentation-role) | an explicit presentation role (Document, Setting, ...) |
| [`label`](/spec/field-behaviour#label-a-stored-display-name) | a stored, read-only display name for lookups |
| [`label` / `countryLabels` (field)](/spec/fields#label-countrylabels-what-a-field-is-called) | what a field is called, and the variants the tenant's country resolves |
| [`labels` (field)](/spec/fields#labels-what-a-boolean-reads-as) | the words a boolean field's two values read as, translated like a label |
| [`emptyText` (field)](/spec/fields#emptytext-what-an-empty-value-reads-as) | the text a field's empty value reads as wherever it is shown, and its input's placeholder |
| [`number`](/spec/field-behaviour#document-numbering) | a platform-numbered, gap-free document field |
| [`checks`](/spec/checks#checks-declarative-validations) | cross-field / cross-line validations; every refusal a person reads is a [translated catalog entry](/spec/checks#every-refusal-is-a-catalog-entry) |
| [`checks: compare` `than:` formula](/spec/checks#against-another-record-a-gated-than-formula) | a gated comparison against a formula over one related record, read at the move into the gate status |
| [catalog `<key>_<category>` / `{name, lowercase}`](/spec/data-and-naming#ui-labels) | a catalog message's plural form picked by its `count`, and a label lower-cased inside a sentence |
| [`checks: severity: warn` / `duplicate` / `itemsCompare`](/spec/checks#severity-warn-warn-and-confirm-instead-of-refuse) | a check the person saving confirms instead of a refusal; with an `id`, confirmed by the stable code `<Entity>_<id>` |
| [`checks: severity: warn` + `status`](/spec/checks#severity-warn-with-a-status-gate-asked-by-a-create-from) | a warning asked of the person invoking the create-from whose `sourceStatus` is that status, before it creates anything |
| [`checks: duplicate` + `status` + `among`](/spec/checks#duplicate-with-a-status-gate-refused-at-the-move-into-a-status) | a duplicate refused at the move into a status, counting only rows in the listed statuses |
| [`checks: duplicate` + `except`](/spec/checks#duplicate-with-except-a-shared-placeholder-repeats-nothing) | the values of a duplicate's one text field that repeat nothing: a shared placeholder is neither asked about nor refused |
| [`checks: kind: guard`](/spec/checks#kind-guard-a-precondition-over-an-aggregate) | a precondition over an aggregate: block, mark for a task, or reject |
| [`checks: kind: exists`](/spec/checks#kind-exists-a-write-that-needs-a-matching-row-of-another-entity) | a write refused unless a row of another entity - of this file or a `uses:` model - carries the values `match` reads off the record; a null value skips it |
| [`checks: kind: notExists`](/spec/checks#kind-notexists-a-status-move-refused-while-a-matching-row-of-another-entity-exists) | a status move refused while a row of another entity matches - with `having`, while an aggregate of those rows (`count(*)`, `sum(<property>)`) holds; `{count}` in the message |
| [`immutableWhen` / `immutable`](/spec/lifecycle#immutablewhen-immutable-user-write-immutability) | reject user writes in a status / append-only |
| [`lifecycle`](/spec/lifecycle#lifecycle-the-legal-status-graph) | the whole legal status graph, enforced on every status write |
| [`phases`](/spec/lifecycle#phases-a-moment-an-enrichment-announces) | the enrichment moments an entity announces, so a silent write has a channel a consumer can bind |
| [`locksWithMaster`](/spec/lifecycle#lockswithmaster-a-child-collection-that-outlives-its-masters-lock) | a child collection that stays writable while its master is locked |
| [`history`](/spec/lifecycle#history-the-change-trail) | a shadow, append-only trail of every write: property, old and new value, who, when, user or system |
| [`hierarchy` / `leafOnly`](/spec/lifecycle#hierarchy-leafonly-tree-entities) | tree entities, leaf-only references; a referenced leaf cannot gain a child |
| [`tree` / `treeMessage`](/spec/lifecycle#hierarchy-leafonly-tree-entities) | a same-entity `manyToOne` that never closes a cycle, without the tree list of `hierarchy` |
| [calculated fields](/spec/field-behaviour#calculated-fields) | server + UI-evaluated expressions, date helpers, call-outs |
| [`relations` / `composition`](/spec/relations#relations) | associations and master-detail compositions |
| [`relations` / `pickable`](/spec/relations#which-target-rows-a-picker-offers-pickable) | which target rows a to-one's picker offers: a failing row listed disabled with a message, or left out |
| [`relations` / `whenMasterDeleted`](/spec/relations#deleting-the-master-whenmasterdeleted) | whether deleting a master deletes the composition children it owns, or is refused while they exist |
| [`uses`](/spec/relations#multi-model-applications) | reuse entities owned by another intent model |
| [`uses[].optional`](/spec/relations#a-dependency-that-may-be-absent-optional) | a dependency the application may not ship - where its model is absent, the relations to it and the checks, list entries, form fields, roll-ups and reports naming them are left out of the generated model and reported, instead of the generation failing |
| [`related`](/spec/relations#related) | a read-only register of the records referencing this entity, on its own page |
| [`banners`](/spec/relations#banners) | an alert on the record page while a condition over the record, or over its latest or any related row, holds - with the action that resolves it; presentation only |
| [`processes`](/spec/processes#processes-1) | workflows: user tasks, decisions, waits, boundary timers |
| [`forEach` on a `wait`](/spec/processes#foreach-on-a-wait-the-answers-of-several) | waiting for the answers of several parties, one per row of a related entity, until enough have answered (`completeWhen`) or the time is up (`expire`); the outcome is `<step>Result` (`complete` / `exhausted`) |
| [task assignment](/spec/processes#task-assignment) | route a user task to a role - or several, `assignee: [a, b]`, each a candidate group - the record owner, or a relation walk |
| [`onClaim` / `onUnclaim`](/spec/processes#onclaim-onunclaim-hold-the-record-while-its-task-is-claimed) | on a user task: the status the trigger record holds while the task is claimed, and returns to when it is unclaimed |
| [`endOn`](/spec/processes#endon-end-a-waiting-user-task-on-a-data-event) | on a user task: the data events (`onCreate` / `onUpdate` / `onTransition`, `via`, `when`) that end it while it waits, each continuing the flow at its own `next` |
| [`stamp`](/spec/processes#stamp-who-completed-the-task-and-when-on-its-record) | on a user task: who completed the task (a login field or an identity relation) and when (a timestamp field), written on the trigger record |
| [`abortOn`](/spec/processes#aborton-cancel-the-instance-on-a-terminal-status) | cancel the running instance when the document reaches a terminal status |
| [`retry` / `onError`](/spec/processes#retry-onerror-a-steps-failure-is-part-of-the-model) | a declared retry cycle and an error route for a calling step, with `{error}` recording the final attempt's message on the record |
| [`function: Attachment` / `Snapshot`](/spec/field-behaviour#attachments-and-snapshots) | a Files panel / immutable versioned printed copies |
| [`share`](/spec/field-behaviour#share-an-issued-document-through-a-link) | hands a record's issued copy to a reader without an account through a random, revocable, optionally expiring link; opt-in per entity |
| [`share.expiry`](/spec/field-behaviour#share-an-issued-document-through-a-link) | the life of a share link read from the record it is created on - the first `{ when, days }` entry the record meets, `expiresAfterDays` otherwise |
| [`share.serves`](/spec/field-behaviour#share-an-issued-document-through-a-link) | which stored copy a share link serves - the one it was created with (`created`, the default) or the record's newest on every open (`latest`) |
| [`share`](/spec/field-behaviour#share-an-issued-document-through-a-link) | hands a record's issued copy to a reader without an account through a random, revocable, optionally expiring link; opt-in per entity |
| [a print placeholder's alternative paths](/spec/views-and-print#printable-documents) | several paths in one placeholder - the first non-blank one is rendered |
| [a to-one relation's label in a print](/spec/views-and-print#what-a-relation-is-printed-by) | the relation is printed by the text the screens show it by - `label:`, `name`, `DocumentTitle`, first string field, with `show:` before the last two where the target has no name; none resolves (or only a restricted string does): left out and reported |
| [`forms`](/spec/forms-and-actions#forms) | task data-entry pages |
| [`forms[].items`](/spec/forms-and-actions#items-the-lines-of-the-record) | a task form's read-only table of the lines of its record - a composition child of `forEntity` and the child's own fields |
| [`forms[].actions[]` object form](/spec/forms-and-actions#actions-when-an-action-is-offered-what-it-is-called) | `{ name, label, help, when, primary }` - a task action's caption, its explanation, the condition over the form's record under which it is offered, and the form's primary action |
| [`actions`](/spec/forms-and-actions#actions-custom-buttons) | developer-defined buttons opening custom pages |
| [`view`](/spec/views-and-print#view-calendar-range-slots) | an additional calendar / range page, or a slot-booking page |
| [`slots.title`](/spec/views-and-print#what-a-booked-slot-reads-as) | what a booked slot on the slot picker reads as - a field's value or a to-one's label, like `calendar.title`; defaults to the one required to-one besides `resource` |
| [`documentItemsLayout: chat`](/spec/views-and-print#documentitemslayout-chat-conversation-threads) | render a document's items as a chat thread |
| [`reports`](/spec/reports#reports-1) | aggregations, charts, dashboard KPI tiles, balance and ledger reports, financial and cash-flow statements, user-set parameters, rows that open the records they count |
| [`reports.aging`](/spec/reports#aging-open-documents-by-days-past-due) | the aged receivables / payables columns - open amounts not yet due (a document due on the as-of date included) and by bands of days past due starting the day after the due date, summing to the open amount |
| [`scope`](/spec/reports#lifecycle-scope) | which lifecycle rows an aggregating report counts |
| [`widgets`](/spec/views-and-print#widgets-custom-dashboard-tiles) | custom KPI / embedded-page dashboard tiles |
| [`notify.forEach`](/spec/notify#one-message-per-related-row-foreach) | fan the block out over a related collection: one message per row, every bare path resolved against the row |
| [`attach: recordPrint`](/spec/notify#one-document-many-recipients-attach-recordprint) | in a fan-out: attach the ANCHOR record's document, rendered once, to every recipient (`{record.<field>}` addresses that record) |
| [`payload`](/spec/integration#payload-the-declared-envelope) | the declared envelope an outward-facing message carries (integrations and outbound alike), instead of the record as stored |
| [the event axis](/spec/glue-and-events#the-event-axis-lifecycle-and-process-step-events) | what a reacting glue entry binds to: an entity lifecycle event, a declared enrichment phase, or a process step reached / completed |
| [`notifications`](/spec/notify#notifications) | email on an event of the axis |
| [notify link placeholders](/spec/notify#links-back-to-the-application-recordurl-inboxurl-appurl) | `{recordUrl}` / `{inboxUrl}` / `{appUrl}` - a message that carries the way back into the application |
| [the notify block / `attach: print`](/spec/notify#the-notify-block-and-attach-print) | send a message about a record - with the record's own document attached - from a process step, a transition or a schedule; `language` / `languageFrom` set the language of the whole message - the document, the translated texts and the values they interpolate |
| [`mailLayouts` / `notify.layout`](/spec/notify#one-look-for-every-message-maillayouts) | a named mail layout declared once, with a `{content}` slot for each block's `html` and `body`; `mailLayout` names the default, `layout: none` opts a block out |
| [`{shareUrl}`](/spec/notify#a-share-link-in-the-message-shareurl) | a share link to the issued copy of the record, created when the message is sent - for the reader without an account |
| [`{#if}` in a notify text](/spec/notify#a-line-that-depends-on-the-record-if) | keeps or leaves out a sentence of a message on a value being set or on a comparison over the record |
| [`fileName`](/spec/views-and-print#naming-the-rendered-file-filename) | the name a rendered document is stored or attached under - a pattern over the record's own data |
| [`schedules`](/spec/schedules#schedules-1) | cron: notify or generate records per matching row; `where` values may be moments relative to the firing; a generation's `children` take a row rule (`where`, one relation hop) and may leave out a child the target refuses (`onRefused: skip`); `batch:` bounds one tick to a number of rows, continued by following ticks |
| [`schedules[].delegate`](/spec/schedules#delegate-a-clock-for-hand-written-code) | hand a tick's work to a hand-written handler - once per row the schedule selects, or once per firing without an `entity`; the schedule's only action. A schedule's `cron` may be `@config:KEY`, read when the job is registered |
| [`integrations`](/spec/integration#integrations-outbound-http) | outbound HTTP on a data change |
| [`inbound`](/spec/integration#inbound-arrivals-from-outside) | records arriving from outside: a webhook, a queue/topic message, a dropped file |
| [`inbound.accept` / `inbound.map`](/spec/integration#reading-an-arrival-as-an-envelope-accept-map) | read an arrival as an envelope: gate on its type and version, map its keys onto the record, resolve a business key to a relation |
| [`inbound.map` collections](/spec/integration#an-envelope-array-as-composition-children-collections) | an envelope array becomes the composition children of the created record, stored with it as one unit |
| [`imports`](/spec/integration#imports-a-file-uploaded-into-rows) | an uploaded file (CSV with locale rules, MT940, camt.053) read into rows, whole or not at all, refused when it repeats a duplicate key |
| [`outbound`](/spec/integration#outbound-departures-on-a-queue-or-a-topic) | a record emitted on a queue or a topic when an event fires |
| [`exports`](/spec/integration#exports-a-file-in-an-exacting-format-over-a-query) | a fixed-width, delimited or XML file over an entity or a report, every run recorded on a ledger entity; a delimited field may quote on its own (`quote: true \| false`), and `endOfFile:` writes a marker such as CTRL+Z after the last record |
| [`rollups`](/spec/totals#rollups-denormalised-parent-totals) | counts, sums (decimal or integral columns), balance + status maintenance with one or both status seeds |
| [`rollups[].where`](/spec/totals#which-children-count-where) | which child rows a roll-up reduces - `{ field, op, value }` terms, `eq` / `ne`, their AND; `value: null` tests for an empty property |
| [`rollups.op: latest` / the carried columns](/spec/totals#the-newest-file-and-the-columns-a-child-carries) | the `of` value of the child with the newest `by`; `of` / `by` / `where` also read a file child's metadata and an audited child's audit columns |
| [`settlements`](/spec/totals#settlements-payment-allocation) | auto-allocation of payments across open invoices |
| [`settlements` — a document moved to another payer](/spec/totals#when-a-document-moves-to-another-payer) | a document whose `match` relation changes gives back the allocations of payments that no longer match and is settled from its new payer's money on account |
| [`expansions`](/spec/generates#expansions-child-rows-from-a-date-span) | generated child rows per day / week / month |
| [`createItems`](/spec/fields#createitems-a-plain-create-copies-the-sources-lines) | on an entity: creating a record with the `via` relation set copies the lines of the document it names, as one unit with the record |
| [`generates`](/spec/generates#generates-create-from) | one-click document-from-document cloning |
| [`generates.when`](/spec/generates#who-may-run-it-when) | a condition over the source's own values the create-from must satisfy, refused with `whenMessage` |
| [`generates.items.where`](/spec/generates#which-source-rows-become-lines-where-refuse) | which of the source document's rows become target lines - and what an unqualified one costs |
| [`generates.items.backLink`](/spec/generates#consumed-rows-backlink) | mark each source row with the document it became a line of, in the same unit - a marked row never becomes a line again, and deleting the line that carries it applies the relation's delete rule to it |
| [`generates.items.fromReport` / `generates.undo`](/spec/generates#lines-read-from-a-report-fromreport-and-undo) | lines read from a balance report's result rows, refused on a second run, undone by the target's reversal |
| [`generates.fromReport` / `generates.backReference`](/spec/generates#one-record-per-report-row-fromreport-and-undo-delete) | one record per balance report row, refused on a second run, undone by deleting exactly those records |
| [`generates.prompt` / `generates.link`](/spec/generates#recorded-from-the-document-it-settles-prompt-and-link) | ask for what the source cannot supply (defaults read off the source), and write the source's link row to the new target in the same unit |
| [`generates.description` / `generates.submit` / `generates.prompt.help`](/spec/generates#the-dialog-says-what-the-action-does-description-submit-help) | say what the create-from does under its dialog's title (naming the record's properties as `{property}`), caption the run button, and explain a prompted input |
| [`generates.event`](/spec/generates#event-driven-creation-event) | mint the document on a source event - a status write, a create, or a process step |
| [`generates.event.mode`](/spec/generates#cardinality-mode-onceappend) | one target per source (`once`, default) or one per delivered event (`append`) |
| [`generates.sourceStatusOnRetire`](/spec/generates#a-retired-target-returns-its-source) | the completion hook's inverse: retiring or deleting the generated target - of this model or [of another](/spec/generates#a-target-another-model-owns) - returns the source, and the trigger re-fires |
| [`reversals`](/spec/transitions-and-postings#reversals-reverse-a-booked-document-red-storno) | a manual Reverse on a posted document - its negated twin, linked both ways |
| [`resolves`](/spec/transitions-and-postings#resolves-fill-a-relation-from-a-register-valid-on-a-date) | fill a to-one from the register row valid on the record's date |
| [`resolves[].copy`](/spec/transitions-and-postings#copy-the-values-the-covering-row-names) | scalars of the covering row written onto empty record fields on the record's own write, and shown by the form before the save |
| [`resolves[].between.asOf`](/spec/transitions-and-postings#asof-a-dated-series) | look a dated series up as of the record's date: the newest row on or before it, a tie on that date being ambiguous |
| [`transitions`](/spec/transitions-and-postings#transitions-guarded-status-flips) | guarded on-demand status flips (void / cancel / reopen) |
| [`transitions[].stamp`](/spec/transitions-and-postings#stamp-the-transition-issues-the-document-number) | the transition draws the entity's `stampOn: issue` number in the same write as its status, after its gated checks pass |
| [`transitions.prompt`](/spec/transitions-and-postings#prompt-the-transition-asks-for-input) | ask for the record's own fields before the move and write the answers with the status; a required one left out, or one its field's rules refuse, refuses the move |
| [`postings`](/spec/transitions-and-postings#postings-source-document-to-ledger) | declarative source-document to balanced-document posting - on a status transition, on create for a lifecycle-less source, or on a declared enrichment phase; a source that derives no item is not posted; a `{token}` text in `map:` is a catalog message, written in the application's language |
| [`aggregates`](/spec/totals#aggregates-keyed-cross-entity-totals) | keyed cross-entity totals materialised into their own entity |
| [`posts`](/spec/transitions-and-postings#posts-derived-rows-on-an-event) | derived ledger rows emitted idempotently on an event |
| [`personal` / `partner`](/spec/roles-and-tools#personal-and-partner-surfaces) | per-user and per-partner row-scoped surfaces |
| [`owner`](/spec/roles-and-tools#owner-a-mine-filter-on-the-regular-list) | a to-one to an `identity` entity: the regular list offers All / Mine, narrowed to the caller's own rows; no surface is added |
| [`seeds`](/spec/data-and-naming#seeds) | initial data, CSV-backed sets, translations |
| [`multilingual` / `languages`](/spec/data-and-naming#multilingual-data) | translation tables (one translation per record and language, in a lower-case code) + read-time translation overlay, on entity reads and report columns alike; untranslated data counted from the tables |
| [`translatable: false`](/spec/data-and-naming#keys-are-not-translated) | keeps a key of a multilingual entity out of the translation table, so what a rule matches on cannot be translated out from under it |
| [`permissions`](/spec/roles-and-tools#permissions) | roles - the ones a person may be given |
| [`permissions[].additive`](/spec/roles-and-tools#permissions) | `true` adds the entry's role to the gates of the resources it binds and keeps the roles those gates already hold, the derived ones included |
| [`tools`](/spec/roles-and-tools#tools-what-an-application-offers-to-assistants) | the operations an application offers to an AI assistant acting for a person - a read of one record, a search, a report's rows or a hand-written endpoint - each with a description for the model that chooses it, offered only to who may read its source |
| [`tools[].title`](/spec/roles-and-tools#tools-what-an-application-offers-to-assistants) | what a person reads for a tool where their assistant lists it or asks to use it; absent, its name written as words (`find_customers` is "Find customers") |
| [`tools: false`](/spec/roles-and-tools#tools-what-an-application-offers-to-assistants) | on a field or a to-one relation - it never leaves the application through a tool |
| [`tools[].aggregate`](/spec/roles-and-tools#aggregate-grouped-numbers) | a tool that answers an entity's records counted, summed and averaged, grouped by the dimensions the call chooses - by period, by a related record or by a value - never answering a group of fewer records than a minimum |
| [`tools[].create`](/spec/roles-and-tools#create-update-action-tools-that-propose) | a tool that proposes one new record of an entity with values for the listed fields - stored for the assistant's person, who confirms it in the application before anything is written |
| [`tools[].update`](/spec/roles-and-tools#create-update-action-tools-that-propose) | a tool that proposes new values for the listed fields of one record - confirmed by the person in the application, written as a change made by hand |
| [`tools[].action`](/spec/roles-and-tools#create-update-action-tools-that-propose) | a tool that proposes a transition of one record with its prompt values - the person's confirmation runs it, with its guards and their permission at that moment |

## Snippets

### entities

```yaml
entities:
  - name: Member
    icon: user
    group: master-data
    audit: true
    fields:
      - { name: id,   type: integer, primaryKey: true, generated: true }
      - { name: name, type: string,  required: true, length: 200 }
    relations:
      - { name: loans, kind: oneToMany, to: Loan }
```

### field / relation attributes

```yaml
- { name: code,    type: string, unique: true, length: 30 }
- { name: total,   type: decimal, precision: 18, scale: 2, readOnly: true }
- { name: net,     type: decimal, scale: 4, roundTo: SalesInvoice.Currency.rounding }   # the currency's minor units
- { name: due,     type: date, follows: "addDays(date, Customer.dueDays)" }            # follows until the user sets it
- { name: period,  type: month }
- { name: Number,  type: string, number: { series: Sales Invoice, per: Company, stampOn: create } }
- { name: Status,  kind: manyToOne, to: OrderStatus, function: EntityStatus, init: 1 }
- { name: Company, kind: manyToOne, to: Company, init: { flag: base } }   # the row holding a single flag
- { name: Status,  kind: manyToOne, to: ShopOrderStatus, function: EntityStatus, init: { from: Kind, valueFrom: StartStatus } }   # the status the related Kind names
- { name: City,    kind: manyToOne, to: City, dependsOn: { relation: Country, filterBy: Country } }
- { name: Parent,  kind: manyToOne, to: Account, follows: "longestPrefix(number)" }       # follows a lookup until the user picks one
- { name: Class,   kind: manyToOne, to: SettlementClass, follows: { of: Parent.Class, otherwise: None } }   # else the seeded row None
- { name: Category, kind: manyToOne, to: Category, readOnly: true, follows: "lookup(id, substring(number, 1, 1))" }   # derived on every write

- { name: Town,    kind: manyToOne, to: City, dependsOn: [{ relation: Country, filterBy: Country }, { relation: Region, filterBy: Region }] }   # each trigger picked narrows it
- { name: Product, kind: manyToOne, to: Product, where: { Type: 1 } }
- { name: Customer, kind: manyToOne, to: Customer, pickable: { when: [registrationNumber != null, address != null], message: "Registration data incomplete" } }
- { name: tags,    kind: manyToMany, to: Tag, through: OrderTag }   # link entity, named
```

### function

```yaml
- name: ProjectTimesheet
  function: Document           # header + line items + status pill + totals
- name: EmployeeTimesheet
  function: DocumentItem
```

### checks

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
    - { kind: compare, field: due, op: ge, than: date, message: "Due cannot be before the invoice date" }
    - { kind: requiredWhen, field: Customer.email, when: "sentMethod == 1", status: SENT,
        message: "Sent Method is E-mail but the customer has no e-mail address" }
```

### processes

```yaml
processes:
  - name: OrderApproval
    trigger: { onCreate: Order }
    steps:
      - { name: review,   kind: userTask,    args: { assignee: manager, form: ApproveOrder } }
      - { name: decide,   kind: decision,    args: { if: "action == 'approve'", then: activate, else: cancel } }
      - { name: activate, kind: serviceTask, args: { setRelationField: Status, value: 2, next: end } }
      - { name: cancel,   kind: serviceTask, args: { setRelationField: Status, value: 3, next: end } }
      - { name: end,      kind: end }
```

A calling step (a `delegate:` handler or a `notify:` send) may declare what happens when the call fails:

```yaml
- name: notifyOwner
  kind: serviceTask
  args:
    notify: { to: owner.email, subject: "...", body: "..." }
    retry: { count: 3, every: PT30S }   # three FURTHER attempts, 30s apart
    onError: recordFailure              # the exhausted failure routes here
    next: provisioned
- { name: recordFailure, kind: serviceTask, args: { setField: failureMessage, value: "{error}", next: failed } }
```

### reports

```yaml
reports:
  - name: OrdersByMonth
    source: Order
    dimensions: ["month(orderDate)"]
    measures: ["count(*)", "sum(total)"]
    filter: "total > 0"
    scope: live                    # all | draft | live | cancelled | void
    parameters:                    # user-set inputs bound into the WHERE
      - { name: fromDate, target: orderDate, op: ge }
      - { name: minTotal, target: total, op: ge, initial: "0" }
    chart: bar
    widget: { value: "sum(total)", at: { "month(orderDate)": now }, label: Revenue (this month) }
```

### generates / transitions / reversals

```yaml
generates:
  - { name: invoice-from-order, from: Order, to: Invoice, map: { Customer: Customer }, sourceStatus: 3 }
  # ...or minted with no click at all, at most once per source:
  - name: delivery-from-order
    from: Order
    to: Delivery
    event: { onTransition: Order, when: "Status == CONFIRMED" }
    map: { Order: id }

transitions:
  - { name: VoidInvoice, forEntity: Invoice, from: [ISSUED, SENT], setStatus: VOIDED, when: "Paid == 0", label: Void, icon: ban,
      prompt: [ { field: voidReason, required: true } ] }   # asked before the move, written with it

reversals:
  - { name: reverseEntry, forEntity: JournalEntry, when: "Status == POSTED", link: Storno, backLink: ReversedBy, negate: [debit, credit] }
```

### seeds

```yaml
seeds:
  - name: statuses
    entity: OrderStatus
    rows:
      - { id: 1, name: DRAFT, stage: draft }
      - { id: 2, name: POSTED, stage: live }
  - name: countries
    entity: Country
    file: data/countries.csv
  - name: holidays
    entity: Holiday
    rows:
      - { id: 1, day: 2026-12-24 }   # a date as written, quoted or not
  - name: statuses-bg           # one translation seed per language, each record once
    entity: OrderStatus
    language: bg
    rows:
      - { id: 1, name: "Чернова" }
```

## Planned — recognised but not yet implemented

The following are parsed (or reserved) but not yet materialised by a generator; a conforming tool rejects or ignores them with a clear message rather than failing obscurely:

- Reserved `function` values for upcoming presentations (`Board`, `Gantt`, `Timeline`).
- **Cross-model status names and stage scopes** — a nomenclature owned by another model is seeded there, so its stages and names cannot be resolved from the referencing file; such references are rejected with the numeric-id fallback named.
- **Bridge fields on a generated `manyToMany` link** — the [materialised link entity](/spec/relations#many-to-many) carries only its key and the two foreign keys; a link with data of its own is authored as an explicit intermediate entity.
