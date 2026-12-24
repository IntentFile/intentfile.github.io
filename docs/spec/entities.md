---
title: Entities & fields
description: The data model - entities, fields, logical types, calculated values, document numbering, labels, presentation roles, attachments and snapshots, checks, immutability and tree hierarchies.
---

# Entities & fields

This chapter is published as 4 pages, one per area of the specification:

| Page | Sections |
| --- | --- |
| [Entities and fields](/spec/fields) | [fields](/spec/fields#fields) · [generated: { from } — where generated keys start](/spec/fields#generated-from-where-generated-keys-start) · [normalize — the stored form](/spec/fields#normalize-the-stored-form) · [label / countryLabels — what a field is called](/spec/fields#label-countrylabels-what-a-field-is-called) · [labels — what a boolean reads as](/spec/fields#labels-what-a-boolean-reads-as) · [emptyText — what an empty value reads as](/spec/fields#emptytext-what-an-empty-value-reads-as) |
| [Checks](/spec/checks) | [checks — declarative validations](/spec/checks#checks-declarative-validations) |
| [Immutability, lifecycle, history and hierarchy](/spec/lifecycle) | [immutableWhen / immutable — user-write immutability](/spec/lifecycle#immutablewhen-immutable-user-write-immutability) · [lifecycle — the legal status graph](/spec/lifecycle#lifecycle-the-legal-status-graph) · [phases — a moment an enrichment announces](/spec/lifecycle#phases-a-moment-an-enrichment-announces) · [locksWithMaster — a child collection that outlives its master's lock](/spec/lifecycle#lockswithmaster-a-child-collection-that-outlives-its-masters-lock) · [history — the change trail](/spec/lifecycle#history-the-change-trail) · [hierarchy / leafOnly — tree entities](/spec/lifecycle#hierarchy-leafonly-tree-entities) |
| [Visibility, keys, defaults, calculated fields, numbering and sharing](/spec/field-behaviour) | [unique: ignoreCase — a key in any letter case](/spec/field-behaviour#unique-ignorecase-a-key-in-any-letter-case) · [unique — a business key over more than one field](/spec/field-behaviour#unique-a-business-key-over-more-than-one-field) · [renamedFrom / dropped — evolving a table that already holds data](/spec/field-behaviour#renamedfrom-dropped-evolving-a-table-that-already-holds-data) · [defaultValue — field defaults](/spec/field-behaviour#defaultvalue-field-defaults) · [Calculated fields](/spec/field-behaviour#calculated-fields) · [Document numbering](/spec/field-behaviour#document-numbering) · [label — a stored display name](/spec/field-behaviour#label-a-stored-display-name) · [function — the presentation role](/spec/field-behaviour#function-the-presentation-role) · [Attachments and snapshots](/spec/field-behaviour#attachments-and-snapshots) · [share — an issued document through a link](/spec/field-behaviour#share-an-issued-document-through-a-link-1) · [share — an issued document through a link](/spec/field-behaviour#share-an-issued-document-through-a-link-1) · [Setting entities](/spec/field-behaviour#setting-entities) · [Role-scoped field visibility — `visibleTo`](/spec/field-behaviour#role-scoped-field-visibility-visibleto) |

## See also

- [Relations & multi-model](/spec/relations) — how entities reference one another, within and across models.
- [Data, seeds & naming](/spec/data-and-naming) — how the physical table and column names are derived.
- [DSL reference](/reference) — one-line lookup for every construct.
