---
title: Scoped surfaces & roles
description: Per-user and per-partner row-scoped surfaces, sensitive-field stripping, read-only scoping, and the permissions block that declares roles.
---

# Scoped surfaces & roles

## Personal and partner surfaces

On top of the regular screen (which is unaffected), an entity's records can be scoped to the **logged-in user** or to an **external business partner**. Each scope adds a second generated controller that filters rows server-side — never merely hiding them in the UI.

```yaml
entities:
  - name: Employee
    identity: email                       # the field matched against the login username
  - name: Timesheet
    relations:
      - { name: Employee, kind: manyToOne, to: Employee, personal: true }   # the record owner
      - { name: Customer, kind: manyToOne, to: Customer, partner:  true }   # an external-partner owner
    fields:
      - { name: rate, type: decimal, sensitive: true }   # hidden + ignored on the scoped surfaces
```

- **`identity: <field>`** on the owner entity names the string field (conventionally a unique e-mail) matched against the login username. With no matching record, the scoped surface is simply empty — never an error.
- **`personal: true`** on a record-owning to-one relation generates a personal controller: reads are filtered to the caller's mapped record, the owner FK is forced server-side on writes, and a foreign record is not found. At most one `personal:` relation per entity; the target must declare `identity`; never put it on a composition parent — composition children inherit the owner's scope through their parent.
- **`partner: true`** is the exact mirror for **external** parties (customers, suppliers) on a partner surface, gated by the corresponding partner roles. An entity may carry both a `personal:` (staff) owner and a `partner:` (external) owner at once.
- **`personalReadOnly: true`** makes a personal surface see-only: create / update / delete are refused and the scoped pages render without new / edit / delete. Declared **with `personal: true`** it closes the declaring entity's own surface — use it for records an owner may see but never author, a balance or a payslip. Declared on a **composition relation** it closes only that child's inherited surface while the parent stays writable: the scope still comes from the parent, the writes do not. That is the shape of a header the owner authors whose lines a generator writes — a leave request whose day rows an approval flow charges against an entitlement — where closing the parent would close the header the person must author. The child's scoped pages, the parent page's items panel and its child panels all render without a write affordance. It is an authoring error to declare it on a relation that is neither `personal: true` nor a composition, on a second composition of the same entity, or on a child whose master has no personal surface to inherit.
- **`sensitive: true`** on a field (never the PK, the identity field, or the owner FK) strips it from the scoped responses and ignores it on scoped writes — use it for billing rates and amounts the owner must not see. It is enforced server-side, not just hidden.

::: info Normative
A scope's safety is by **construction, not by a filter**: the scoped controller only ever queries the caller's own rows, and a sensitive field is on an allow-list the scoped serialiser never includes. A field hidden only in the UI is cosmetic; `sensitive` is a server-side guarantee.
:::

### owner — a Mine filter on the regular list

A to-one relation to an `identity`-declaring entity MAY declare `owner: true`. The entity's regular list then offers **All** and **Mine**, Mine showing the rows whose relation names the caller's identity record — a sales rep's own quotations, an agent's own tickets — beside the rows the rep's role already lets them read:

```yaml
- { name: SalesRep, kind: manyToOne, to: Employee, owner: true }
```

Unlike `personal:`, `owner:` adds no surface: it is a filter on the regular one, not a scope. The regular surface's roles decide what the caller may read, and Mine narrows that. A relation may carry both keys, when the owner also needs the personal surface.

::: info Normative
`owner: true` MUST be accepted only on a `manyToOne` or `oneToOne` relation whose target declares `identity`, at most once per entity; on a `subset`, a `manyToMany`, a second owner relation and a target without `identity` it MUST be reported as an authoring error (for a target owned by another model, at generation). A conforming generator MUST let the regular list, its count and its search be narrowed to the rows whose owner relation is the caller's identity record, resolved as the personal surface resolves it; a caller whom no identity record maps owns no row, so the narrowed list MUST be empty and its count 0. The narrowing MUST apply after the regular surface's role gate and MUST NOT widen what it lets through. The regular list page MUST offer the choice between all rows and the caller's own, all rows being the default. `owner` MUST NOT scope a write or add a surface, and an entity without an owner relation MUST generate byte-identical output.
:::

A user task can also be routed to the record owner's inbox with the literal `assignee: personal`, which resolves the owner through the `personal:` relation, or to whoever a relation walk off the record names — `assignee: { path, fallback }`, whose walk likewise ends at an `identity`-declaring entity (see [processes](/spec/processes#task-assignment)).

## permissions

```yaml
permissions:
  - { role: Sales,   can: [Customer:read, Order:create] }
  - { role: Manager, can: [Order:approve] }
```

Generates a deduplicated set of **roles**. It deliberately does **not** emit URL-shaped access rules — those belong to whichever downstream template materialises the UI, because only that template knows the paths it publishes. The `can: [Resource:action]` tokens are an authoring hint to those downstream generators about which actions each role may invoke.

The roles a file authors are the roles its people are given. The roles a downstream generator derives for a resource that no grant names are not.

::: info Normative
A conforming generator MUST declare every role a `permissions:` entry authors as one a person may be given, with its `description`, and MUST NOT mark so a role it derives for a resource that no grant names. A deployment that manages the roles of its people MUST offer the marked roles, MAY add roles of its own, and MUST refuse any other role it is asked to give. The mark grants nothing: what a role may reach is still decided by its `can:` tokens. A role of the deployment itself is never offered to a person through the application.
:::

A resource a grant names is gated by the roles the file authors for it, in place of the roles a generator derives for a resource that no grant names. A grant that only adds a role, and leaves the gate otherwise as it is, is declared `additive`:

```yaml
permissions:
  - { role: Employee, can: [LeaveType:read], additive: true }
```

`LeaveType` is then read by its derived read and write roles and by `Employee`, and written by its derived write role. Only `Employee` is a role the file authors, so only it is offered to a person; the derived roles keep working for the machine clients that hold them. Without the key the file would have to author the derived role names itself to keep them, which turns them into roles offered to people.

An additive entry never removes a role from a gate: whether a resource keeps its derived roles, and whether it takes the roles a deployment adds to every gate (an entry declaring `exclusive: true` keeps those off the resources it binds), is decided by the other entries alone. A resource a generator derives no role for (an export) has nothing to keep, so the roles of the entries naming it are its gate, additive or not.

::: info Normative
A `permissions` entry declaring `additive: true` MUST add its role to the gates of every resource it binds - the read gate for a read action, the write gate and the read gate for a write action - and MUST NOT remove a role from them. A resource that only additive entries bind MUST keep the roles a generator derives for it as its gate, declared and not marked as roles a person may be given. A resource that another entry also binds is gated by that entry's roles and the additive role; a resource an `exclusive` entry binds stays closed to the roles a deployment adds to every gate. A composition child with no grants of its own follows its master's gate, the added roles included, and an additive entry binding the child itself adds to that gate. Every generated surface that reads the resource's gate MUST admit the added role. An entry declaring both `additive: true` and `exclusive: true` MUST be reported as an authoring error.
:::

## tools — what an application offers to assistants

An AI assistant acting for a person reaches an application through **tools**: named operations, each with a description the assistant's model reads to decide when to call it. `tools:` declares the ones an application offers. Nothing is offered without it - a tool is a decision about one task, not a switch that opens an entity.

```yaml
tools:
  - name: customer
    description: Reads one customer by its id.
    read: Customer
  - name: find_customers
    title: Find customers
    description: Finds customers by their city, their country or a part of their name.
    search: Customer
    by: [city, country]
    text: [name]
    fields: [name, city, country]
  - name: customers_by_city
    description: How many customers each city has.
    report: CustomersByCity
  - name: top_customers
    description: The customers worth a call this week.
    endpoint: custom.tools.TopCustomers
```

| Key | Meaning |
| --- | --- |
| `name` | required - the tool's name: lower snake case, at most 64 characters, unique among the file's tools |
| `title` | what a person reads for the tool where their assistant lists it or asks to use it - a few words, in the language of the application's people; absent, the `name` written as words |
| `description` | required - what the tool answers and when to use it, written for the model that chooses it |
| `read` | an entity of the file: the tool answers one of its records, found by its key |
| `search` | an entity of the file: the tool answers a page of its records |
| `aggregate` | an entity of the file: the tool answers its records counted, summed and averaged, grouped by what the call chooses |
| `report` | a report of the file: the tool answers its rows, the report's parameters as arguments |
| `endpoint` | hand-written code of the application that answers the tool |
| `create` | an entity of the file: the tool proposes one new record of it, with values for its `fields` |
| `update` | an entity of the file: the tool proposes new values for some of its `fields` on one record, named by its key |
| `action` | a transition of the file: the tool proposes that transition of one record, named by its key, with values for its `prompt` fields |
| `by` | on a `search` - the fields and to-one relations a caller may narrow the records by, each an optional exact-match argument |
| `text` | on a `search` - the `string` / `text` fields a caller's `query` argument is looked for in, whatever its letter case |
| `fields` | on a `read` or a `search` - the fields and to-one relations a record is answered with beside its key; absent, every one not kept out of tools. On a `create` and an `update` - required: the members the tool may carry a value for |
| `dimensions` | on an `aggregate` - required: the entity's members a call may group by |
| `measures` | on an `aggregate` - what is computed over a group besides the number of its records: `sum(<field>)`, `avg(<field>)` |
| `date` | on an `aggregate` - the date or timestamp field a call's window of days narrows the records by |
| `minGroup` | on an `aggregate` - the fewest records a group is answered with; a generator-defined minimum when absent |
| `scope` | on an `aggregate` over an entity with a lifecycle - the stage whose records count: `live` when absent, as on a report |

A tool is shown to a person too: an assistant lists the tools it may use and names the one it asks to use. `title` is what the person reads there, as `description` is what the model reads. Without it the title is the `name` written as words, the first one capitalised, so `find_customers` reads "Find customers", and an application that writes no title still shows none of its tools by a technical name. Where one connection offers the tools of several applications, the title also names the application, so two applications' tools of the same title are told apart.

A tool is governed by the permission of what it does: a person who may read the entity or the report is offered a tool that reads it, a person who may make a change by hand a tool that proposes it, and nobody else is shown the tool or answered by it. A [`visibleTo`](/spec/field-behaviour#role-scoped-field-visibility-visibleto) rule holds inside a tool as it does on a page.

A to-one relation in the answer of a `read` or a `search` comes with the label of the record it points at, so an assistant names the customer of a ticket without a second call.

A field or a to-one relation that must never leave the application through an assistant - a tax number, a birth date, a salary - is declared **`tools: false`**. It is then in no tool's result, whatever the tool lists, and the application's own pages and API are unchanged by it.

```yaml
fields:
  - { name: taxNumber, type: string, tools: false }
```

### aggregate — grouped numbers

A question about many records at once - "revenue by month", "orders by customer" - is answered by an **`aggregate`**: the application counts the records of an entity, sums and averages the declared measures, and groups them by what the call chooses among the declared dimensions.

```yaml
tools:
  - name: sales_analysis
    description: Counts invoices and sums their totals by month, customer or city.
    aggregate: Invoice
    dimensions: [issuedOn, customer, city]
    measures: ["sum(total)", "avg(total)"]
    date: issuedOn
```

A call names one dimension, two, or none - one group of every record. A date or timestamp dimension groups by a day, a week, a month, a quarter or a year, as the call asks; a to-one relation by the record it points at, named by its label, or by its key to a caller who may not read that record; any other dimension by its value. With `date`, a call may narrow the records to a window of days.

A group of fewer records than the minimum is **not answered**, so that a number is never one person's value: the answer says groups were left out, and carries no total or remainder that includes them. `minGroup` sets the minimum for one tool.

On an entity with a lifecycle only the records of the `live` stage count, unless `scope` names another stage or `all` - or the call groups by the status itself.

::: info Normative
An `aggregate` MUST name an entity the file declares that is not an extension of another model's. `dimensions` MUST be present and not empty; each entry MUST name, once, a member of that entity which is a `date` or `timestamp` field, a to-one relation to an entity of the same file, or a `string`, `integer`, `long`, `boolean`, `uuid`, `month` or `week` field that is not the primary key. Each entry of `measures` MUST be `sum(<field>)` or `avg(<field>)` over a numeric field of the entity that is not its primary key, and MUST appear once. `date` MUST name a `date` or `timestamp` field of the entity. `minGroup` MUST be a whole number of at least 1. `scope` MUST be one of `draft`, `live`, `cancelled`, `void` and `all`, and MUST obey the rules of a report's `scope`. A member declared `tools: false`, and a to-one relation whose target is labelled by such a member, MUST NOT be a dimension, a measure's field or the `date`. `dimensions`, `measures`, `date`, `minGroup` and `scope` MUST appear only on an `aggregate`, and `by`, `text` and `fields` MUST NOT appear on one. Each of these violations MUST be rejected at parse time.

An `aggregate` MUST answer, for each group, the number of its records and the measures, computed over every record that counts and not over a bounded page of records. A call MUST be able to group by one or by two of the declared dimensions, and by none, which is a single group; it MUST NOT be able to group by anything the tool does not declare. A date or timestamp dimension MUST group by a day, a week, a month, a quarter or a year as the call asks, and by a month when it does not ask; a week MUST be the ISO 8601 week. A to-one dimension MUST group by the record pointed at, so that two records with the same label are two groups, and MUST name a group by that record's label to a caller who may read the record, and by its key to any other caller; the groups and their numbers MUST be the same for both. With `date`, a call MUST be able to bound the records by a first and a last day, both included; a record MUST be in the window exactly when the day it is grouped by is.

A group of fewer records than the minimum - `minGroup`, or the generator's own when it is absent - MUST NOT be answered; the answer it is left out of MUST NOT carry a total or a remainder that includes it, and MUST state that groups were left out. A generator's own minimum MUST be greater than 1. The number of groups in one answer MUST be bounded, and the answer MUST state when there are more.

An `aggregate` MUST be offered only to a caller who may read its entity. A call that groups by, bounds by, or asks for a measure over a member withheld from the caller by `visibleTo` MUST be refused; a measure the call did not ask for and the caller may not see MUST be left out of the answer. On an entity with a lifecycle status the records counted MUST be those of the `live` stage when `scope` is absent, those of the named stage otherwise, and every record for `all`; a call that groups by the lifecycle status MUST count the records of every status.
:::

### create, update, action — tools that propose

A tool never changes data. A **`create`**, an **`update`** and an **`action`** tool *propose* a change: the call is stored as a proposal for the person the assistant works for, and that person reviews it in the application and confirms or dismisses it there.

```yaml
tools:
  - name: open_ticket
    description: Proposes a new ticket with its subject, a note and a priority.
    create: Ticket
    fields: [subject, note, priority]
  - name: change_ticket
    description: Proposes another note or priority for a ticket.
    update: Ticket
    fields: [note, priority]
  - name: close_ticket
    description: Proposes to close a ticket, with the reason.
    action: CloseTicket
```

`fields` is required on a `create` and an `update` and lists every member the tool may carry a value for - members a person could enter on the record's form, never the key, the status or a value the application computes. An `update` changes the listed fields a call carries and leaves the others as they are. An `action` names a transition, and its `prompt` fields are what the call carries.

The person reads names and not keys: the review names the record an `update` or an `action` changes, and shows a relation by the label of the record it points at, now and as proposed. A label the person may not read, and a key no record has, is shown as the key.

Only the person's confirmation writes, and it writes as the same change made by hand: with the entity's validations, events and history, a transition's guards, and the permission the person holds at that moment. A proposal they may no longer make is refused then, and one that is not confirmed in time is removed.

A text an assistant reads may carry instructions that are not its person's. That is why a call commits nothing, and why the confirmation is the person's own action in the application and not an answer given to the assistant.

::: info Normative
`create` and `update` MUST name an entity the file declares that is not an extension of another model's and whose records are not written by the application itself; `update` MUST NOT name an entity whose records are immutable. A `create` and an `update` MUST declare `fields`, not empty; each entry MUST name, once, a field or a to-one relation of the entity that is not the primary key, not computed, numbered, stamped or otherwise written by the application, not read-only, not the lifecycle status and not declared `tools: false`, and on an `update` not fixed once the record is created. `action` MUST name a transition the file declares; an action that is not a transition and a create-from MUST NOT be offered. Each of these violations MUST be rejected at parse time.

A call of a `create`, an `update` or an `action` tool MUST NOT change any record. It MUST be stored as a proposal belonging to the person the caller acts for, and MUST be answered with the statement that a proposal waits and that nothing was changed. A call MUST be refused, and nothing stored, when that person may not make the change by hand at that moment, and when it carries a value for a member the tool does not list; a generator MUST NOT drop such a value and store the rest. The description an assistant is given of such a tool MUST state that it proposes and does not change.

What the person is shown of a proposal MUST name the record an `update` or an `action` changes, by its label where it has one, and MUST show a to-one relation by the label of its target, for the value held now and for the one proposed, in the person's language where the label has translations; a label kept from tools with `tools: false` is shown there. Where the person may not read the target, and where no record has the proposed key, the key MUST be shown, and the proposal MUST still be shown. A proposal MUST be shown only to its person, and MUST be confirmed or dismissed only by its person, by an action in the application that the caller of the tool cannot make. A generator MUST NOT offer a tool that reads, changes, confirms or withdraws a proposal, and MUST NOT accept, as a confirmation, anything sent with the credentials an assistant was given to call tools. A proposal MUST be confirmed with exactly the values it was stored with, and MUST NOT be confirmed twice.

A confirmed proposal MUST be written as the same change made by the person by hand: every validation, check, guard, event and history record of that change MUST apply, and the permission MUST be the person's at the confirmation, not at the call. A confirmation the application refuses MUST change nothing and MUST answer the application's own refusal. Where the application records who changed a record, a confirmed proposal MUST be recorded under its person and MUST be distinguishable from a change they entered themselves.

A `create` MUST propose one new record, an `update` values for one record found by its key, an `action` one transition of one record found by its key; an `update` MUST leave unchanged every listed member the call does not carry. A proposal that is not confirmed within a period the generator fixes MUST stop waiting and MUST NOT be confirmable afterwards. The number of proposals waiting for one person, and the size of one, MUST be bounded.

A `create` and an `update` tool MUST be offered only to a caller who may write the entity, an `action` tool only to one who may run the transition: any other caller MUST NOT be shown the tool and MUST be refused when calling it by name.
:::

A tool answered by an `endpoint` is offered as its hand-written code declares it. A generator creates that code when it is missing, with the tool's `name` and `description`, and never rewrites it afterwards: when the code declares another description than the file, or no tool of that name, the generation reports it and leaves the code as it is.

The title of an endpoint tool is the code's as well once the code exists: when the file declares a `title` and the code declares another one, or none, the generation reports it and leaves the code as it is.

::: info Normative
A conforming generator MUST offer to an assistant exactly the tools the file declares, each under its `name` and with its `description`, and MUST offer none for a file without `tools:`. A tool answered by an `endpoint` is the exception to the description: it is offered as its hand-written code declares it; a generator MUST NOT overwrite that code once it exists, and MUST report a tool whose `name` that code does not declare or whose `description` it declares differently. `name` MUST match `[a-z][a-z0-9]*(_[a-z][a-z0-9]*)*`, be at most 64 characters and be unique among the file's tools; `description` MUST be present. A tool MUST declare exactly one of `read`, `search`, `aggregate`, `report`, `endpoint`, `create`, `update` and `action`; `by` and `text` MUST appear only on a `search`, and `fields` only on a `read`, a `search`, a `create` or an `update`. `read` and `search` MUST name an entity the file declares that is not an extension of another model's; `report` MUST name a report the file declares. Each entry of `by`, `text` and `fields` MUST name, once, a field or a to-one relation of the entity; a `text` entry MUST be a `string` or `text` field; a subset relation MUST NOT be listed in `by`. Each of these violations MUST be rejected at parse time.

A `read` MUST answer one record found by its key, and a `search` a bounded page of records: those holding exactly the value given for each `by` argument and, when a `query` is given, containing it in at least one `text` member regardless of letter case. Both MUST answer the primary key of each record, whether `fields` names it or not, and the members `fields` lists, or every field and to-one relation not declared `tools: false` when it is absent, and no other member. A to-one relation in the answer of a `read` or a `search` MUST be accompanied by the label of its target, the one the application shows for that relation, in the caller's language where the label has translations. The label MUST be left out of the result and of its description when it is, or is built from, a member declared `tools: false`, in this file or in the target's own; it MUST be answered empty to a caller who may not read the target or the member it is labelled by. A subset relation has no label. A `report` tool MUST answer a bounded page of the report's rows.

A member declared `tools: false` MUST NOT appear in the result of any tool nor in any description of a result given to an assistant; it MUST NOT be listed in `by`, `text` or `fields`; a report that reads it MUST NOT be offered as a tool; and a primary key MUST NOT be declared so. A report reads a member when it shows it, computes from it, filters on it, compares a parameter with it, or compares it to decide which of its rows are listed; a to-one relation compared by its key does not read the label of its target. `tools: false` MUST NOT change what the application's own pages and API answer.

A conforming generator MUST offer every tool with a title: its `title`, or, without one, its `name` split into words with the first letter of the first word capitalised. A `title` that is empty or blank MUST be rejected at parse time. Where the tools of several applications are offered together, each title MUST also name the application offering the tool. A `title` MUST NOT change the `name` a tool is called by. A tool answered by an `endpoint` is offered with the title its hand-written code declares, or its name as words when the code declares none; for code that exists, a generator MUST report a tool whose `title` in the file that code does not declare, and MUST NOT change the code.

A `read`, a `search` and a `report` tool MUST be offered only to a caller who may read its entity or report: any other caller MUST NOT be shown the tool and MUST be refused when calling it by name. A member withheld from a caller by `visibleTo` MUST be withheld from that caller in a tool's result as well. A generator MUST NOT offer a tool whose call changes data.
:::

## See also

- [Entities & fields](/spec/entities) — `sensitive` as a field attribute, and the entity a scope attaches to.
- [Processes & forms](/spec/processes) — `assignee: personal` and resolver-path task routing.
- [Relations & multi-model](/spec/relations) — the to-one relation a scope is declared on.
