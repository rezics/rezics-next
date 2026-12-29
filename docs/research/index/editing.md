# How editors identify a work before making a change

[Current contract](../../capabilities/catalogue/catalogue-editing.md)

Compare the way catalogues handle duplicate names, source choice and identity changes. The [editing guide](../../capabilities/catalogue/catalogue-editing.md) defines the actual REZICS flow.

## Primary-source patterns and what they change

### Claims, references, ranks and collision handling

Wikidata models a statement as a property/value assertion with optional qualifiers, references and rank. Multiple
assertions can coexist; an unknown value differs from an assertion that there is no value. Its references identify
support for an individual assertion, rather than making an item's entire page uniformly sourced.
[Statements](https://www.wikidata.org/wiki/Help:Statements),
[references](https://www.wikidata.org/wiki/Help:References).

Wikidata's normal, preferred and deprecated ranks select among values for reading and querying. Rank does not
replace the reference or settle a dispute by itself. Historically correct time-qualified information need not be
deprecated merely because a newer value exists. This supports explicit competition and an explanation of the
selected value; it does not justify turning a citation into a truth badge.
[Ranking](https://www.wikidata.org/wiki/Help:Ranking/en).

The official Wikibase REST specification offers statement collection reads/additions and individual
GET/PUT/PATCH/DELETE. Conditional requests use the containing entity's revision ETag; failed preconditions return 412. PATCH can fail because a patch cannot apply or because its result is invalid. The implementation checks edit
permission, validates the resulting statement and rejects changes to its ID or property.
[REST OpenAPI](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/f04124242a234a3c37f96d4be3b6ace69aebde17/repo/rest-api/src/openapi.json),
[preconditions](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/f04124242a234a3c37f96d4be3b6ace69aebde17/repo/rest-api/src/Middleware/RequestPreconditionCheck.php),
[patch use case](https://github.com/wikimedia/mediawiki-extensions-Wikibase/blob/f04124242a234a3c37f96d4be3b6ace69aebde17/repo/domains/crud/src/Application/UseCases/PatchStatement/PatchStatement.php).

**REZICS implication:** retain immutable candidates and append a replacement proposal when correcting a value,
qualifier or reference. Reuse native `expected_head` for decisions and adoption; a Wikibase entity ETag is not an
equivalent editorial head. Present acceptance, selected rank and visibility separately. There is no justification
for a second mutable statement store, confidence score or dispute-ticket engine.

### Edit the described object at the right grain

Open Library distinguishes work-wide information from edition publication information. Its actual editor labels
Work Details separately from the selected publisher/date edition; its edition form contains publisher, publication
date, language, identifiers and pagination. Its history page links individual revisions, changes and comparison
against the current version. These are useful navigation patterns, not a reason to import its permissions or schema.
[Official editing guide](https://openlibrary.org/help/faq/editing),
[editor source](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/books/edit.html),
[edition source](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/books/edit/edition.html),
[history source](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/history.html).

**REZICS implication:** before editing or creating, identify the actual work, edition or release and show that choice
through submission and review. A correct page count on the wrong work remains an incorrect catalogue contribution.
The existing generic relation model and release classes suffice; do not create a vertical-specific backend.

### Definitions are compiled data, not an editor execution language

Official LinkML documentation treats annotations as extension metadata, with arbitrary tags allowed by default;
declaring their structure with `instantiates` does not itself provide the documented validation enforcement.
Its inheritance documentation distinguishes authored and induced class attributes.
[Annotations](https://linkml.io/linkml/schemas/annotations.html),
[pinned inheritance documentation](https://github.com/linkml/linkml/blob/ae3df7a455031d49f62b802d484a6c9e73f57b4c/docs/schemas/inheritance.md).

**REZICS implication:** the restricted compiler and release validator remain essential. A generic editor consumes
the emitted effective Type properties, datatypes, targets, cardinalities, units and localized descriptions. It must
not evaluate arbitrary LinkML annotations, Python, functions or client-side ancestry rules. The existing Bun/kernel
runtime consumes the immutable release; upstream generator tooling is not a new runtime dependency.

Schema.org describes Recipe cooking time as a duration and allows several recipe-instruction representations.
SKOS separately models concepts and concept schemes, multilingual preferred/alternative labels and mappings;
its preferred-label integrity condition is one preferred label per language.
[Recipe](https://schema.org/Recipe), [SKOS reference §§3–5,10](https://www.w3.org/TR/skos-reference/).

**REZICS implication:** external vocabulary alignment does not replace native value contracts. Keep Recipe's native
minute quantity, Content document and diet Concept targets, with explicit serialization codecs. Public classification
Concepts, actual subject Types and private Library Labels have different purposes. A label or mapping match never
authorizes a Type conversion. The accepted `foaf:focus` convention links a Concept to its referent; this report does
not derive that convention from SKOS alone.

The shared pattern is a stable described identity, structured field-specific evidence, explicit selection and a
recoverable explanation of change. REZICS already separates these concerns more finely than the external editors.
The repair is to make those distinctions usable and connected, while retaining native Access and Content custody.
