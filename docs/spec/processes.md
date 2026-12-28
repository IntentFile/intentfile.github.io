---
title: Processes
description: Workflows with user tasks, decisions, service tasks, waits, boundary timers and abort-on-status; the triggers that start them; task forms; and custom action buttons.
---

# Processes

## processes

```yaml
processes:
  - name: OrderApproval
    trigger: { onCreate: Order, when: "total > 0" }
    steps:
      - { name: managerReview, kind: userTask,    args: { assignee: manager, form: ApproveOrder } }
      - { name: bigOrder,      kind: decision,    args: { if: "customer.creditLimit > 10000", then: cfoReview, else: activate } }
      - { name: cfoReview,     kind: userTask,    args: { assignee: cfo, form: ApproveOrder } }
      - { name: activate,      kind: serviceTask, args: { setRelationField: Status, value: 2, next: done } }
      - { name: done,          kind: end }
```

Generates one process definition per `processes[]` entry (a standard workflow model plus its diagram layout, so a modeller renders it).

Step kinds: `userTask`, `serviceTask`, `decision`, `script`, `wait`, `parallel`, `end`.

### Step routing — the linear chain and `next:`

Steps flow **linearly in declaration order**. Any step may override its successor with `args: { next: <step | end> }` — this is how two decision branches **converge** instead of the first falling through into the second (an `activate` branch routes to `done` so it never falls into the `cancel` branch declared after it). `next` must name a declared step or the literal `end`.

### Service tasks

Service-task shapes: `setField` / `setRelationField` (generated handlers that write a field or flip a status relation on a branch), `notify` (the step's work IS an outbound message — see [the notify block](/spec/notify#the-notify-block-and-attach-print)), and `delegate` (a handler referenced by name with injected `fields` — hand-written, or a generated one such as a [snapshot generator](/spec/field-behaviour#attachments-and-snapshots)). Set a status on the *branch* that reaches it, never on the shared task, so a reject path does not transit through the approved status.

A `notify` service task stands alone: it cannot carry another action (`setField`, `setRelationField`, `call`, `delegate`) on the same step. Sending is the step's whole purpose, and a step that both writes and sends hides which of the two failed.

### retry / onError — a step's failure is part of the model

A service task whose work is a **call** — a `delegate:` handler, or a `notify:` send — may declare what happens when that call does not succeed. Without it, everything about a flow is modelled right up to the first failure, at which point the model stops describing what the application does: the failure becomes an incident recorded against the *job*, and the record the process is about is untouched. A document that was issued correctly then sits in `Issued` for ever because a mail server was briefly unreachable — with no error message and no failure status. It is not visibly wrong, it is invisibly stalled.

```yaml
- name: createSchema
  kind: serviceTask
  args:
    delegate: SchemaProvisioner
    retry: { count: 3, every: PT30S }
    onError: recordFailure
    next: notifyOwner

# the same two keys on a send: its whole work is the message, and a mail
# server blinks exactly as any remote call does
- name: notifyOwner
  kind: serviceTask
  args:
    notify: { to: owner.email, subject: "Tenant {title} is ready", body: "..." }
    retry: { count: 3, every: PT30S }
    onError: recordFailure
    next: provisioned

# the error route: {error} is the FINAL attempt's message
- { name: recordFailure, kind: serviceTask, args: { setField: failureMessage, value: "{error}", next: failed } }
```

- **`retry: { count: <n>, every: <ISO-8601 duration> }`** — re-attempt the failed step `count` **further** times (an integer >= 1), spaced by `every` (the same vocabulary as a boundary timer's `after`). Each failed attempt is undone before the next runs.
- **`onError: <step | end>`** — where the exhausted failure routes, validated and routed like a decision branch. With no `retry`, the first failure is the exhausted one. Route the main flow around the error steps with `next`, as with decision branches.
- **`{error}`** — the failure message of the attempt that routed. A `setField` value of exactly `{error}` writes it onto the record the process is about.

::: info Normative
`retry` and `onError` apply to a `delegate:` and to a non-fan-out `notify:` service task. On any other step they must be an authoring error rather than an accepted key with no effect: on a `setField` / `setRelationField` step, because a status write is refused by the model's own gates and a gated one is refused to the person who acted, so routing that failure away would take the refusal out of their hands; on a `call:` or bare service task, because neither is covered; on a fan-out `notify` (one carrying `forEach`), because a fan-out must not fail its activity, so neither key could ever fire — a fan-out's deliveries are observed with the notify block's `outcome:` field and the `onNotifyFailed` axis instead; and on any step kind other than `serviceTask`.
:::

::: info Normative
A step that declares neither key keeps the platform's own failure handling, and an intent using neither is unaffected. The writes on an `onError` route must commit — the route exists so the record carries why the step failed — while the intermediate re-attempted failures must not. The message made readable as `{error}` must name the failure's cause and not only the step that failed; it is the only account of the failure the record will carry. `{error}` must be rejected on a step no `onError` route reaches, and as part of a larger value.
:::

### Decision steps

`if` + `then` are mandatory, `else` optional. `then` / `else` must name a declared step or the literal `end`; the parser validates this, so a typo fails at parse time rather than producing an invalid workflow. Without `else`, the gateway default falls through to the next step.

A decision condition may walk **one hop** off the trigger entity (`customer.creditLimit > 10000`): a resolver step is generated before the gateway to load the related entity and rewrite the condition.

### parallel — concurrent branches (fork/join)

A `parallel` step runs several branch steps **at the same time** and rejoins before the next step — two independent reviews of one order, say, instead of one after the other. It declares the `branches` to run concurrently and the `next` step to continue at once every branch is done:

```yaml
  - { name: reviews, kind: parallel, args: { branches: [techReview, commercialReview], next: consolidate } }
  - { name: techReview,       kind: userTask, args: { assignee: engineer, form: ReviewOrder } }
  - { name: commercialReview, kind: userTask, args: { assignee: sales,    form: ReviewOrder } }
  - { name: consolidate,      kind: serviceTask, args: { setRelationField: Status, value: 2, next: done } }
```

It is a **parallel-gateway fork/join**: a diverging gateway fans an unconditioned flow to each branch, and a converging gateway waits for **all** branches before continuing.

A branch is a **chain**, not a single step. It starts at the declared branch step and continues through that step's own routing — its `next`, a decision's `then` / `else`, a boundary `timeout` / `expire` branch — and it may itself be a nested `parallel`, which contributes its own fork/join pair. Everything reachable that way belongs to the branch and runs concurrently with the sibling branches:

```yaml
  - { name: reviews, kind: parallel, args: { branches: [techReview, commercial], next: consolidate } }
  # a two-step chain: the second step declares no routing, so it joins
  - { name: techReview,  kind: userTask,    args: { assignee: engineer, form: ReviewOrder, next: techSignoff } }
  - { name: techSignoff, kind: serviceTask, args: { setRelationField: TechStatus, value: 2 } }
  # a nested fork: it declares no `next`, so its join flows into the enclosing one
  - { name: commercial,  kind: parallel,    args: { branches: [pricing, legal] } }
  - { name: pricing,     kind: decision,    args: { if: "amount > 1000", then: escalate, else: join } }
  - { name: escalate,    kind: userTask,    args: { assignee: manager, form: ReviewOrder } }
  - { name: legal,       kind: userTask,    args: { assignee: legal,   form: ReviewOrder } }
```

A branch and everything it reaches are off the linear chain (like decision targets), so their declaration order carries no meaning — and inside a branch there is **no positional fall-through**. A step routes explicitly, or, declaring no routing at all, is a branch **terminal** and flows into the join. The routing literal **`join`** converges on the innermost enclosing join gateway, which is how a decision inside a branch rejoins from both arms.

Rules: at least two distinct `branches`, each a declared step other than the fork itself. `join` is valid only inside a branch, and no step may be named `join`. A branch must never route to `end` — the join would wait forever for a token that ended; end the process after the fork instead. A step may belong to only one branch: a step two concurrent tokens reach runs twice and still leaves the join waiting. A branch is entered through its fork only, so a branch converges on `join`, never on the fork's own `next` directly. A top-level fork declares `next` (a declared step or `end`); a **nested** fork may omit it, and then joins into its own enclosing join.

### wait — park the process on a data event

A `wait` step parks the process until an entity lifecycle event resumes it — a case waiting for a reply, a flow waiting for a payment, an order waiting for its goods receipt:

```yaml
steps:
  - { name: requestInfo, kind: serviceTask, args: { setRelationField: Status, value: 4, next: awaitReply } }
  - { name: awaitReply,  kind: wait, args: { onCreate: CaseMessage, via: case, when: "internal == false", next: work } }
  - { name: work,        kind: userTask, args: { assignee: agent, form: WorkCase } }
```

- `onCreate | onUpdate: <Entity>` (exactly one; `onDelete` is rejected — a deleted record cannot resume a wait) names the resuming event.
- `via: <relation>` — when the event entity is not the trigger entity itself: the event entity's to-one relation that walks back to the trigger entity (here `CaseMessage.case`). Omitted when the event entity *is* the trigger entity; same-model relations only.
- `when:` — a single-comparison guard over the **event record** (`field ==|!= literal`), so e.g. an internal note does not resume the wait.

Correlation rides an identifier the trigger listener already writes back, so a `wait` requires the process to declare a `trigger:`. It is **fail-soft**: no parked instance, or an instance already past the wait, is a no-op — never an error.

### forEach on a wait - the answers of several

A `wait` with `forEach` waits for several parties at once: a request goes to the invited suppliers, and the process goes on when three have quoted or the time is up. `forEach` names the entity whose rows are the parties, and an event of another record - or a change of the row itself - is the answer of the party that `match` finds:

```yaml
- name: quotes
  kind: wait
  args:
    forEach: InvitedSupplier
    onCreate: Quote
    via: Request
    match: { Supplier: Supplier }
    completeWhen: { count: 3 }
    timeout: { after: P3D, then: remind }
    expire: { until: answerBy, then: evaluate }
    next: evaluate
- { name: remind,   kind: serviceTask, args: { setField: reminded, value: sent, next: join } }
- { name: evaluate, kind: decision,    args: { if: "quotesResult == 'complete'", then: compare, else: tooFew } }
```

| Key | Meaning |
|---|---|
| `forEach` | the entity whose rows are waited for - those whose only to-one relation to the trigger entity points at the trigger record |
| `onCreate` / `onUpdate` / `onTransition`, `when` | the event that answers, as on an ordinary `wait`; its entity is not the trigger entity. `when` is one comparison (`==` / `!=`) of a member of the event's record with a value, or a list that has to hold as a whole; it is required when the event is on the rows themselves |
| `via` | the to-one relation of the event's entity to the trigger entity |
| `match` | which rows the event answers for: `{ <member of the event's record>: <member of the row> }`; several pairs all have to agree, and one of them at least names another member of the row than its relation to the trigger record |
| `completeWhen` | when enough have answered: `all`, `any`, `{ count: <n> }` or `{ percent: <n> }` |
| `timeout` | `{ after, then }` - steps run once for each row that has not answered after that time, beside the waiting |
| `expire` | `{ until, then }` - the date or timestamp of the trigger record at which the waiting ends |
| `next` | the step the process goes on with once enough have answered, or nobody is left to answer |

A party answers once. Rows with the same values in `match` are one party, a second answer changes nothing, and neither does the answer of somebody who is not among the rows. An answer counts when it arrives: changing or deleting its record later takes nothing back. The rows are read when the step is reached. A row added later is not waited for, and a row that is deleted counts as not answered; `all` and `percent` are of the parties the rows named when the step was reached.

An answer that arrives before the process reaches the step is kept for its party until a person completes a task, as the event of an ordinary `wait` is, provided the row that names the party exists by then. One that arrives once the step is over belongs to that round: should the process come back to the step, it is not counted there. That holds until a person completes a user task of the process, on any branch, also one parallel to the step: an answer after that is one to the next round, even a second one of a party that has answered.

The values a pair of `match` compares are of one kind: two relations to the same entity, a relation to the entity of the rows and the row's key, the two keys when the row itself is what changes (`onUpdate: InvitedSupplier`, `match: { id: id }`), or two fields of the same type, `string`, `integer` or `long`. A `uuid` cannot be matched: every record gets one of its own, and a value that is sent is replaced.

When the event is on the rows themselves, `when` says what a row holds once its party has answered, because other writes of the row are events too. Choose a member that no step of `timeout` writes: a reminder that leaves the row meeting `when` can count as the answer.

The steps that `timeout` leads to are about the row, like the chain of a step of `kind: forEach`, and end at `join`. They do not end the waiting, and what is left of them is dropped when the party answers.

How the step ended is the variable `<step>Result`: `complete` when enough have answered, `exhausted` when they have not - nobody was left to answer, there were no rows, or the time was up.

::: info Normative
A `wait` that declares `forEach` MUST wait for the parties named by the rows of that entity whose relation points at the trigger record when the step is reached. An event of the declared kind on a record whose `via` relation points at the trigger record, and which meets `when`, MUST count as the answer of the party whose row has equal values in every pair of `match`, and MUST change nothing when there is no such row, when a value is missing, or when that party has answered. Of answers of several parties arriving at the same moment none MUST be lost, and the steps after the wait MUST run once each time the step is reached. An answer that arrives once the step is over MUST NOT count when the process reaches the step again, unless a person has completed a user task of the process in between, on any branch: from then on an answer MAY count in the next round, whichever party it is from. The deletion of a row while the instance is suspended MUST take effect once it is resumed; an answer arriving while an operator has suspended the instance MAY be refused. The step MUST go on to `next` when `completeWhen` is met or when no party is left to wait for, and to the `then` of `expire` when that moment comes first. `count` and `percent` are of the parties named when the step was reached, `percent` rounded up; a party whose rows are all deleted counts as not answered. An answer that arrives before the process reaches the step, for a row that exists, MUST be treated as the event of an ordinary `wait` is, and MUST be kept for the party, whichever of its rows are deleted meanwhile. The steps of `timeout` MUST be run at most once for each row still waited for, under the rules of a chain run per row, and MUST NOT end the waiting. `<step>Result` MUST be `complete` when `completeWhen` was met and `exhausted` otherwise. An abort, the deletion of the trigger record and the suspension of a tenant act on the step as a whole. An implementation MAY limit the number of rows, and MUST then fail the step rather than wait for a part of them. These MUST be reported as authoring errors: a `forEach` that names no entity of the model, or one with no to-one relation to the trigger entity or with several; a missing `match`, `completeWhen` or, outside of a parallel branch, `next`; an event on the trigger entity; an event on the entity of the rows without `when`; a `when` that is empty, is not a comparison or a list of them, names an unknown member, or compares it with a value it can never hold; `after` together with `forEach`; `match`, `completeWhen`, `timeout` or `expire` on a `wait` without `forEach`; an `action` in `completeWhen`; a pair of `match` naming an unknown member or comparing values of two kinds or a `uuid`; a `match` whose pairs name only the relation of the rows to the trigger entity; an `expire` whose `then` is the step itself; a step named `end`; a `timeout` whose `then` is not a declared step; such a step inside a chain run per row; and a comparison of `<step>Result` with another value.
:::

### timeout / expire — boundary timers on a user task

Two optional attributes on a `userTask`'s args give a flow a notion of time. Both route `then` like a decision branch:

```yaml
steps:
  - name: approve
    kind: userTask
    args:
      assignee: approver
      form: ApproveQuotation
      timeout: { after: P3D, then: remind }              # non-cancelling: the task STAYS claimable
      expire:  { until: validUntil, then: markExpired }  # cancelling: the task is WITHDRAWN
      next: done
```

- **`timeout: { after: <ISO-8601 duration>, then: <step> }`** — a non-cancelling boundary timer (`PT4H`, `P3D`): after the duration the `then` branch runs (a reminder / escalation) while the task stays claimable.
- **`expire: { until: <field>, then: <step> }`** — a cancelling boundary timer driven by a `date` / `timestamp` field of the trigger entity: when the moment passes, the task is withdrawn and the flow continues at `then`. The date is **re-read at task entry**, so editing it mid-flow moves the timer. A `date` names the last valid day (the timer fires at the start of the next day); a `null` arms a far-future date so the timer never effectively fires.

### endOn — end a waiting user task on a data event

A user task waits for a person, but a person is not always the only way a matter gets decided: the requester withdraws the request, or it is decided elsewhere and the record is updated from there. `endOn:` on a `userTask` lists the data events that **end** the waiting task, each with the step the flow continues at:

```yaml
steps:
  - name: review
    kind: userTask
    args:
      assignee: approver
      form: ReviewRequest
      endOn:
        - { onTransition: PurchaseRequest, when: "Status == WITHDRAWN", next: closeRequest }
        - { onCreate: RequestNote, via: request, when: "Kind == DECISION", next: end }
      next: approved
```

- `onCreate | onUpdate | onTransition: <Entity>` (exactly one per entry) names the event, and `via: <relation>` walks from the event entity to the trigger entity when they differ — both as for [`wait`](#wait-park-the-process-on-a-data-event). `onDelete` is rejected: a deleted record already retires its instance.
- `when:` — a guard over the **event record**, in the grammar of a trigger's `when` (a seeded name resolves against its relation's nomenclature). An `onUpdate` entry must carry one: without it, any save of the record — the assignee's own edit included — would end the task.
- `next: <step | end>` — where the flow continues once the task has been ended, routed like a decision branch.

A status set by a `transitions` button or by a workflow step is announced as a transition, not as an update, so an entry that means a status change binds `onTransition`. An ended task leaves every inbox and is never completed. Like `wait`, `endOn` requires the process to declare a `trigger:` and is **fail-soft**: an event that finds no waiting task is a no-op.

::: info Normative
`endOn` must be accepted on a `userTask` only, as a non-empty list. Each entry must declare exactly one of `onCreate`, `onUpdate` and `onTransition` naming a declared entity, and a `next` naming a declared step or `end`; `onDelete`, an unknown key, and a `via` that breaks the rule of `wait` must be rejected at authoring time, the report naming the step and the entry. An `onUpdate` entry without `when` must be rejected, and so must a process declaring `endOn` without a `trigger:`. A conforming generator must end the task when a matching event concerns the record of the instance while the task waits — withdrawing it from every assignee and candidate, without completing it — and must continue the flow at the entry's `next`. An event that arrives while the task does not wait must not end it, then or on a later pass through the task.
:::

### abortOn — cancel the instance on a terminal status

A running process should not outlive its document. `abortOn:` on the process cancels the **whole in-flight instance** — pending user tasks withdrawn, parked waits and armed boundary timers cancelled — the moment the trigger entity **transitions into** any of the listed status ids (the same transition event a [`transitions`](/spec/transitions-and-postings#transitions-guarded-status-flips) button or a workflow status set publishes):

```yaml
processes:
  - name: QuotationFollowUp
    trigger: { onCreate: Quotation }
    abortOn: { status: [3, 4, 6], then: markVoid }   # accepted / rejected / expired
    steps:
      - { name: followUp, kind: userTask, args: { assignee: sales, form: FollowUp } }
      - { name: done,     kind: end }
      # abort-only cleanup - never routed to from the main flow:
      - { name: markVoid, kind: serviceTask, args: { setRelationField: Status, value: 6 } }
```

- `status:` — one or more status ids of the trigger entity's `function: EntityStatus` relation; reaching any of them aborts.
- `then:` (optional) — a single cleanup `serviceTask` (`setField` / `setRelationField`) that runs **only** on the abort path; it must not be reachable from the main flow. Omitted (or `end`) means terminate with no cleanup.

Like `wait`, `abortOn` requires the process to declare a `trigger:` (correlation rides the instance identifier stamped on the record) and is **fail-soft** — no running instance is a no-op. This is the structural answer to orphaned inbox tasks: cancel a review the moment its document is voided elsewhere.

### trigger

`trigger: { onCreate | onUpdate | onDelete: <Entity>, when: "<expr>" }` starts the process on that entity's lifecycle event:

- the parser validates at most one event kind, and that the target is a declared entity;
- the entity gains a back-reference column so the process starts at most once;
- a generated listener loads the entity, applies the `when` guard (a single `field ==|!= literal`), starts the process, and writes the instance identifier back.

The business key defaults to the entity PK but is configurable:

```yaml
trigger: { onCreate: Order, businessKey: orderNo, businessKeyStrategy: timestamp }
```

`businessKey` names which field becomes the started instance's business key; `businessKeyStrategy: timestamp` mints a `yyyyMMddHHmmss` value into that field when it is blank (the field must be `string` / `text`).

### Task assignment

A user task's `assignee` is a role / candidate-group name, or the literal **`assignee: personal`** to route the task to the **record owner's** inbox (requires the trigger entity to declare a `personal:` relation — see [scoped surfaces](/spec/roles-and-tools)), or a **relation walk** off the trigger record:

```yaml
- name: approve
  kind: userTask
  args:
    assignee: { path: employee.manager, fallback: manager }
    form: ApproveRequest
```

Every segment of `path` is a **to-one relation** — the first of the trigger entity, each further one of the previous target — and the walk ends at an entity that declares `identity`, which is what maps a record to a login. A **cross-model** relation may only be the **last** segment: a projection carries the target's own properties but not its relations, so there is nothing to walk on from there. A conforming generator validates every hop when the file is read, so a dangling segment is reported then rather than when the process runs.

`fallback` is **required** and names the candidate group. The walk is resolved when the task is reached, not when the process starts — so a relation an earlier step of the same process set is visible — and when it resolves to nobody (a null hop, a missing record, a blank identity) the task is created **unassigned** and the fallback group can still claim it. That is what makes the unresolvable case total: a resolver path can never mint a task nobody can see.

### Separation of duties - nobody approves their own work

A user task whose form offers the `approve` action cannot be claimed or completed by the user who completed another user task of the same process instance - the user who submitted what it approves. `separateFrom:` names the steps it is separated from instead (`separateFrom: submit`, or a list), `separateFrom: []` turns the separation off, and `separateFrom: personal` keeps the record's owner - the trigger entity's `personal:` relation - off the task, for a record that is submitted by being created.

```yaml
- { name: approve, kind: userTask,
    args: { assignee: approver, form: ApproveLeave, separateFrom: personal } }
```

The refused user holds the task's role; the rule refuses this one instance to them. So the refusal is a refused move, not a missing permission, and it says what the user attempted: "You cannot take this task: it is about your own leave request." when they claim it, "You cannot reject your own leave request." when they complete it with `reject` - in their language, the document and the action named by their labels.

::: info Normative
The refusal MUST be a conflict (409 where the surface is HTTP), not an authorization failure. Its message MUST name what the user attempted - taking the task, or completing it with the action they chose, named by that action's label - and the document the task is about, by its label, and MUST be resolved in the language of the refused request, the labels included. A completion naming no action the task offers MAY be refused in general terms.
:::

A task that more than one role may decide names them as a list: each name is a candidate group of the task, so a user holding any of the roles may claim it, and nobody needs a third role made for both groups' people. A walk's `fallback` takes the same list.

```yaml
- { name: review, kind: userTask, args: { assignee: [approver, moduleAdmin], form: ReviewRequest } }
```

::: info Normative
An `assignee` - or a walk's `fallback` - may be a list of role names. Each name must become a candidate group of the task, resolved as a single name is, and a user holding any of the roles must be able to claim and complete the task as a user holding a single-name assignee's role can. An empty `assignee` list, and a list entry that is not a role name - `personal`, a relation walk, or a blank - must be reported as authoring errors. The report of a role-literal `assignee` that no `permissions` entry declares must cover each name of the list.
:::

### onClaim / onUnclaim - hold the record while its task is claimed

A process started when a document is created reaches its first user task while the document is still in the status it was created in, so a `forbidWhen: "SalesOrder.Status != DRAFT"` on its lines freezes nothing while the approver decides. `onClaim` and `onUnclaim` move the trigger record while the task is claimed:

```yaml
- { name: confirm, kind: userTask,
    args: { assignee: approver, form: ConfirmSalesOrder,
            onClaim:   { setRelationField: Status, value: SUBMITTED },
            onUnclaim: { setRelationField: Status, value: DRAFT } } }
```

When the task is claimed, by whatever path, the record moves to the `onClaim` value; when it is unclaimed, back to the `onUnclaim` value, and the author can change it again. A task created already assigned counts as claimed from its creation. Each move happens only from the other value, so a task passing from one claimant to another does not move the record, and a record another writer has moved meanwhile is left as it is. The record's lifecycle judges both moves, and a refused move fails the claim. A task that holds its record cannot be completed while nobody has claimed it.

The two are declared together, each `{ setRelationField, value }` on the same to-one relation of the trigger record, with different values (a seeded name or a record id). On the lifecycle status, the lifecycle must declare both edges - here DRAFT to SUBMITTED and back. A task that leaves without completing (a boundary timer, a cancelled instance) does not move the record back.

### stamp - who completed the task, and when, on its record

Nearly every approval wants its decision's author and time on the record it decided - on its page ("approved by, approved at"), in a list, a report or a notification body. `stamp` writes both when the task is completed:

```yaml
- { name: review, kind: userTask,
    args: { assignee: approver, form: ReviewRequest,
            stamp: { by: decidedBy, at: decidedAt } } }
```

`by` names a string field of the trigger record, which receives the completer's login, or a to-one relation of it to the entity that declares `identity`, which receives the completer's record. `at` names a timestamp field, which receives the moment of completion. Either may stand alone. Both are written as part of the completion, by whatever path it comes, and by the implementation rather than through a form - so the stamped fields can be `readOnly: true`. The stamp does not re-fire update reactions, and a task completed again stamps again.

::: info Normative
A user task declaring `stamp` MUST, when it is completed by any path and as part of that completion, write the moment of completion into the `at` field and who completed the task into the `by` member of the process's trigger record: the completer's login into a string field, or, into a to-one relation, the record of the identity entity whose identity value is that login. A stamp that cannot be written MUST fail the completion. When no identity record maps to the completer, the relation MUST be left unchanged and the rest of the stamp written. The completer MUST be the one the implementation recorded at completion, never taken from the request's data. A `stamp` that is not a map naming `by`, `at` or both, any other key, a process without a trigger entity, a `by` that is neither a string field nor a to-one relation of the trigger record, a relation whose target declares no `identity`, an `at` that is not a timestamp field of the trigger record, and a `stamp` on a step that is not a user task MUST be reported as authoring errors.
:::

## See also

- [Declarative glue](/spec/glue) — event-driven glue (`wait`, `timeout`, triggers) is generated as integration code alongside the process.
- [Presentation](/spec/presentation) — the document view a process's status pill and inline task list appear on.
- [Scoped surfaces & roles](/spec/roles-and-tools) — `assignee: personal`, the `identity` a walk ends at, and the roles a candidate group maps to.
