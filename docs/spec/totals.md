---
title: Roll-ups, aggregates and settlements
description: Denormalised parent totals, keyed cross-entity totals and payment allocation.
---

# Roll-ups, aggregates and settlements

Part of the chapter [Declarative glue](/spec/glue).

## rollups — denormalised parent totals

```yaml
rollups:
  - { name: memberLoanCount, entity: Loan, via: member, field: loanCount }        # count
  - { name: invoicePaid, entity: Allocation, via: SalesInvoice, field: paid,      # sum + balance + status
      op: sum, of: amount, capacity: total, balance: balance,
      status: Status, statusWhenFull: 7, statusWhenPartial: 6 }
```

A count roll-up keeps a counter on a parent current as its children change. With `op: sum` the roll-up keeps `field` equal to the sum of the children's `of` field, can maintain a `balance` (= `capacity - sum`), and can drive a `status` relation: `statusWhenFull` once the sum reaches the capacity, `statusWhenPartial` while it is positive but below it - and, when the sum returns to zero, back to the status the roll-up displaced. The first move into one of the roll-up's two statuses records the status the parent held until then; a sum back at zero restores it, so a document whose only allocation is deleted, amended to zero or moved to another parent returns to where the allocation found it - not to a declared constant, which is wrong for every document that entered from another status. Only a status the roll-up itself set is relinquished; a status set by hand (a void, a cancellation) is never touched. A parent that already held `statusWhenPartial` when the sum first moved (an asset whose initial ACTIVE is the partial seed) displaced nothing, so with both seeds declared a sum back at zero moves `statusWhenFull` to `statusWhenPartial` - a full status never outlives its sum. Either seed may be left out: naming only `statusWhenFull` (an asset fully depreciated) makes the roll-up own just the full band, naming only `statusWhenPartial` just the partial one, and a sum outside the named band gives the status back as a zero sum does; naming neither is an authoring error. Sum roll-ups **compose transitively** across a multi-level composition (a leaf edit updates the mid total, then the top total); recomputation stops when values stop changing.

The roll-up moves the parent's status only from a status its author lets it move from. `statusKeeps: [<seed id>, ...]` lists the ones it leaves alone - a void, a cancellation: while the parent stands in one of them, the sum and the balance follow the children and the status stays, at zero too. When the parent's lifecycle declares an edge from another status into `statusWhenFull` or `statusWhenPartial`, the roll-up moves into the status the sum picks only along such an edge, and needs no list; a lifecycle with no such edge restricts nothing. A process step writing a status the roll-up leaves alone writes that status, not the one restored at zero.

::: info Normative
A roll-up MUST NOT change the parent's status while it stands in a status listed in `statusKeeps`. When the parent's lifecycle declares an edge into `statusWhenFull` or `statusWhenPartial`, the roll-up MUST move the parent into the status the sum selects only from a status with a declared edge into that status. `statusKeeps` on a roll-up without `capacity` and `status`, or listing `statusWhenFull` or `statusWhenPartial`, MUST be rejected.
:::

Money a kept status holds is not lost when the parent moves on. A parent moved from a status the roll-up leaves alone into one it may move from - a prepaid draft issued, a voided invoice reopened - is moved into the status its sum selects at once, not at the next change of a child, and the status it was moved into is remembered as the one to restore at zero. Any other move of the parent - out of or into `statusWhenFull` or `statusWhenPartial`, such as a paid order shipped - is left as the author made it: money leaving is decided by the children's changes.

::: info Normative
When the parent's status changes from a status the roll-up leaves alone into a status the roll-up may move from, and the sum selects `statusWhenFull` or `statusWhenPartial`, the roll-up MUST move the parent into the selected status without waiting for a change of a child, and MUST remember the status it displaced. A roll-up MUST NOT change the parent's status because the parent moved out of `statusWhenFull` or `statusWhenPartial`, nor move it out of them because the parent itself moved.
:::

Two or more roll-ups may move one status relation of a parent, such as payments and credit notes on an invoice's status, with statuses of their own or sharing one. They decide the status together, from the parent: each roll-up's sum against its capacity, and the status the parent held before them. A full band goes before a partial one, and among equals the roll-up declared first wins. When none is in its band, the earlier status comes back. The result is the same whichever child changed first.

::: info Normative
When two or more roll-ups move the same status relation of the same parent, the parent's status MUST be one of these, in order:
- the `statusWhenFull` of the first-declared roll-up whose sum is at or above its capacity and which does not leave the authored status alone (a roll-up whose own status the parent holds is never kept from its other one);
- otherwise, the `statusWhenPartial` of the first-declared such roll-up whose sum is above zero;
- otherwise, the authored status, the status the parent held before any of them moved it.

The remembered status MUST hold only an authored status. A remembered value that is one of these roll-ups' statuses MUST be cleared and MUST NOT be restored.
:::

The summed field and the parent's columns may be counts as well as amounts - seats booked against a session's seat count, hours against an hour budget: `of`, `field`, `capacity` and `balance` may each be `integer`, `long` or decimal, in any combination, and the total, the balance, the capacity check and its refusal placeholders behave the same on all of them. A total is written in its column's type and compared with the stored value in that type, so a recompute that changes nothing writes nothing.

Roll-ups are recompute-on-event (self-healing), so they are **eventually consistent, not transactionally exact** under heavy concurrency. The capacity check is the exception: it is decided against the children committed together with the write it judges, so two child writes that each fit alone but not together never both commit (a check gated on a child status is not covered).

Every roll-up recomputes on the child's **create, update and delete**, whatever its `op` reduces the children to - the event set belongs to the construct, not to the aggregation. The update pass is what a plain counter needs most: a child changes parents by an ordinary edit of its own parent relation. Moving a child to another parent - an edit of its `via` relation and nothing else - leaves BOTH parents right: the parent that received the child recomputes, and so does the parent it left, which does not go on counting a child that is no longer its own. That holds however the relation was written, including by a process step's field setter or a task form, which write one column and raise no ordinary change event.

The capacity check holds for the child that LEAVES a parent as well as for the one that enters it. A cash desk whose opening of 100 funds payments through a receipt of 50 (an outflow of -50) has paid out 140 of 100 the moment that receipt is deleted or moved to another desk - the very effect lowering the receipt to 0 is refused for. Only a removal that moves the sum towards the ceiling is refused: a negative amount taken out. Taking a payment out lowers the sum and always goes through, and a child deleted together with its parent is never refused, since the whole set goes with it.

::: info Normative
A capacity check not gated by `guardAt:` MUST also hold for a child that leaves its parent - deleted, deleted together with a record that owns it, or moved to another parent: when the child counts in that parent, its amount is negative and the sum of the children left exceeds the capacity, the delete or the move MUST be refused with the refusal the check defines - `{sum}` the total with the child, `{requested}` what taking it out adds - decided together with the removal, and MUST write nothing. A child whose amount is zero or positive MUST NOT be refused for leaving, nor a child deleted together with its parent. A check gated by `guardAt:` is not evaluated on a removal.
:::

The parent may be owned by **another model**. When the roll-up's `via` relation is a cross-model reference, the child stays local - it owns the event that drives the recompute - while the parent's coordinates come from the owner's model, so a time-tracking model can maintain an `actualHours` total on a project the projects model owns. The referenced model must be declared in `uses`, and the parent's `field`, `capacity` and `balance` are validated against the owner's model at generation time; an unresolvable roll-up is reported rather than dropped silently.

`capacity` and `balance` work on a cross-model parent, overdraw check included: the capacity is read off the parent, the balance is written alongside the sum, and the check that refuses a child row overdrawing the parent belongs to the child, which is local on this direction. That is what lets both sides of an n:m allocation be guarded from the module that owns the link rows - an invoice cannot be paid past its payable, and the payment it is paid from cannot be applied past its amount. A `balance` declared without a `capacity` is refused (the balance is `capacity - sum`). Only `status` stays local-only: it moves the parent through the owner's own status values.

A child amount that fits its own column can still take its parent's total past the bound of the parent's column. The child is refused before anything is stored, whichever way the total is kept, and the refusal names the field the way the reader sees it.

::: info Normative
A child write whose parent total would exceed the bound of the parent's column MUST be refused with a validation outcome (400 where the surface is HTTP) naming the field by its label in the language of the refused request, the value it would become and the largest value the column holds - not by the entity's or the field's identifier - and MUST store nothing: a document item and its master's recalculated totals are one unit of work, and a `sum` roll-up onto a local parent is pre-checked on the child's write, `where` applied and the incoming row counted. A cross-model parent is not pre-checked.
:::

### Which children count — `where:`

`where:` is a list of `{ field, op, value }` terms over the child's own properties, `eq` or `ne`, their AND; only the children that satisfy it are reduced. A term whose `value` is `null` tests whether the property has a value at all - the one test that selects the children where it has none, since every other comparison leaves an empty property out. A posted-entry count that must leave out a reversal and the entry it reversed reads:

```yaml
rollups:
  - { name: postedEntries, entity: JournalEntry, via: CustomerPayment, field: postedEntries,
      where: [ { field: Status,     op: eq, value: POSTED },
               { field: Storno,     op: eq, value: null },
               { field: ReversedBy, op: eq, value: null } ] }
```

::: info Normative
A `where:` term with `value: null` MUST hold exactly when the property has no value under `op: eq`, and exactly when it has one under `op: ne`, on a field and on a to-one relation alike, and MUST NOT be reported as an authoring error. A roll-up MUST apply it the same way to the children it reduces and to a row its capacity check tests. `null` MUST NOT be read as a string literal or as a status name. A schedule's `where` and a create-from's `items: where` read a `null` value under `eq` / `ne` the same way.
:::

### The newest file, and the columns a child carries

With `op: latest` the roll-up keeps `field` equal to the `of` value of the child with the greatest `by` - a date or timestamp of the child - and has no value when the parent has no children.

A roll-up reads the columns its child carries as well as those the child declares: a `function: Attachment` or `function: Snapshot` child's `FileName`, `ContentType`, `FileSize`, `StoragePath` and `Uuid` (and a snapshot's `Version`), and the `CreatedAt`, `CreatedBy`, `UpdatedAt` and `UpdatedBy` of a file child or an `audit: true` entity. The newest upload mirrored onto its parent, one hop from every document that names the company:

```yaml
rollups:
  - { name: latestLogo, entity: CompanyLogo, via: Company, field: logo,
      op: latest, of: StoragePath, by: CreatedAt }
```

::: info Normative
A roll-up's `of`, `by` and `where` MUST accept, matched case-insensitively, the columns its child carries: on a `function: Attachment` or `function: Snapshot` child `FileName`, `ContentType`, `FileSize`, `StoragePath`, `Uuid` and the four audit columns, on a snapshot also `Version`, and on an `audit: true` entity the four audit columns. They MUST be typed as `FileSize` a whole number, `CreatedAt` / `UpdatedAt` timestamps, `Version` an integer and the others text, and every type rule of the roll-up MUST apply to them. On any other child they MUST be reported as authoring errors. With `op: latest`, `of` and `by` are required, `by` MUST be a date or timestamp, `field` MUST have the type of `of`, and a parent with no children MUST have no value in `field`.
:::

## aggregates — keyed cross-entity totals

A running total over one entity's rows, grouped by one or more of its to-one relations and materialised into a **separate entity** keyed by the same relations:

```yaml
aggregates:
  - name: onHand
    of: StockMovement           # the source rows
    op: sum                     # sum (default) | count
    sum: quantity               # the summed field
    by: [Product, Store]        # the grouping keys
    into: ProductAvailability   # the target entity, keyed by the same relations
    field: onHand               # the target field holding the total
```

Where [`rollups`](#rollups-denormalised-parent-totals) denormalise a total onto the *parent* of a composition - one key, the child's own parent relation - an aggregate is keyed by **several** relations and lands in **its own entity**. That makes the result a first-class row: other records can reference it, lists can show it, and a picker can point at it. On-hand stock per product and store, open exposure per customer, remaining allowance per employee and year.

Every name in `by` must be a to-one relation of both the source and the target. On each create, update and delete of a source row the target row for that row's key-tuple is upserted and the total recomputed from every source row sharing the tuple, so a re-delivered event converges instead of accumulating. A source row with a grouping key unset belongs to no tuple and is ignored.

Aggregates are recompute-on-event, so like roll-ups they are **eventually consistent, not transactionally exact**. The recompute writes only the aggregate column, so it never reverts a concurrent edit to another column of the target row. An aggregate of a `sensitive` field is itself sensitive wherever its target carries a personal surface - hiding a value and publishing its total would be a distinction without a difference.

Changing a grouping key MOVES a source row between tuples, and both sides are repaired: the tuple it joined is recomputed, and so is the tuple it left, so no tuple keeps a contribution from a row that is no longer in it - whichever write moved the key, a form submit or a targeted one that raises no change event. The previous keys cannot be recovered after the write, so a conforming generator observes them before it. A tuple whose last contributing row leaves keeps its target row with a zero total rather than disappearing.

## settlements — payment allocation

Auto-allocate payments across open invoices — the accounts-receivable pattern. Pair it with a `rollups` sum entry that maintains `paid` / `balance` / status.

```yaml
settlements:
  - name: autoAllocate
    junction: SalesInvoiceCustomerPayment
    invoice: SalesInvoice
    payment: CustomerPayment
    amount: amount
    total: total
    paid: paid
    pot: amount
    order: date                       # allocate oldest first
    match: [Customer, Currency]
    status: Status
    payableStatuses: [3, 4, 6]
```

A payment is rarely final the moment it is typed in: one booked for the wrong amount is corrected the next day, one entered from a bank statement is completed once the counter-party is identified. Allocation therefore follows the payment for its whole life, not only its arrival — and it is a recompute of what the payment has *left* to give, so the same change arriving twice settles the same invoices once.

::: info Normative
Allocation MUST run on the payment's creation and on every subsequent change to the payment record. Each run MUST allocate the payment's unallocated balance — its `pot` less every amount already allocated to it through the `junction` — rather than allocate the `pot` again: a positive balance is spread over the payer's open invoices in `order`, a zero balance MUST leave the allocation untouched, and a negative balance — the payment now covers less than it is allocated to — MUST release the excess so the allocations sum to the payment again.

The excess MUST be released from the most recently created allocations first, reducing rather than removing the last allocation it touches when only part of it is excess, so the invoices settled earliest stay settled. Releases are ordinary junction writes, so the invoice `paid` roll-up follows them down as it followed the allocation up.

Because every run recomputes, a re-delivered or replayed change MUST leave the allocation unchanged.
:::

A document's `total` can also grow after the document became payable: a debit note raises a bill, a charge is added to an issued invoice. The money its payer already has on account then settles the amount that opened, by the same rules as when the document became payable. Only the growth of the total is a reason: a lower `paid` amount, such as an allocation a person removed by hand, does not put the allocation back.

::: info Normative
A conforming generator MUST run the document-side allocation when the settled document's `total` increases while the document is in one of `payableStatuses`, by the same rules as when the document became payable: payments in `order`, matched on `match`, each contributing its unallocated balance, up to the document's open amount, the `total` less the amounts already allocated to it through the `junction`. A change of the document's `paid` amount alone MUST NOT trigger it, so an allocation removed by hand is not restored. A repeated run MUST leave the allocation unchanged, and two runs for the same document MUST NOT together allocate more than its open amount.
:::

Allocation is eventually consistent, not transactionally exact, under concurrency — like every other recompute-on-event construct here.

### When a document moves to another payer

A document can be corrected after it was settled, for example an invoice re-filed under another customer. The money of the payer it no longer belongs to is given back, and the money of the payer it now belongs to settles it. An allocation from a payment that still matches the document is kept, and an edit that moves no `match` relation changes nothing, so an allocation a person removed by hand is not put back by an unrelated edit.

::: info Normative
A conforming generator MUST run the following when a change of the settled document changes the value of one of its `match` relations. It MUST release every allocation the document holds through the `junction` from a payment that no longer matches the document on every `match` relation, from the most recently created allocation first, as ordinary junction writes, so that the document's `paid` roll-up follows the release. It MUST then run the document-side allocation by the same rules as when the document became payable: payments in `order`, matched on `match` against the document as it now stands, each contributing its unallocated balance, up to the document's open amount, while the document is in one of `payableStatuses`. An allocation from a payment that still matches MUST be kept. A change that moves no `match` relation MUST NOT trigger it. A repeated run MUST leave the allocation unchanged.
:::

The status is read when the run happens: a document whose `paid` roll-up holds it in a paid status outside `payableStatuses` is released, but not settled again in the same run; the next run that reaches it, such as the new payer's next payment, settles it. The released money stays on account and is not spread onto the former payer's other open documents. A change that lowers the `total` below the amounts already allocated is not covered.
