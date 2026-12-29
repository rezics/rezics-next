# Catalogue meaning and Schema.org serialization

[Current contract](../../capabilities/search/seo.md)

Use these vocabulary comparisons to distinguish the type of a work from the form in which it is available. [Search engine discovery](../../capabilities/search/seo.md) owns the public representation.

## What the catalogue implementations actually do

### Open Library: preserve bibliographic identity, simplify web types

At commit `37e446827465be2febad416de1bc18753b66997d`, both
[work/view.html, line 136](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/work/view.html#L136)
and [edition/view.html, line 136](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/edition/view.html#L136)
emit Schema.org `Book` **microdata**. The native work and edition remain separate.
Its [work RDF template](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/work/rdf.html)
instead emits `frbr:Work`, with edition URIs related through `rdrel:workManifested`;
the [edition RDF template](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/edition/rdf.html)
uses bibliographic properties from several vocabularies.

The [author web template, lines 3–8](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/author/view.html#L3)
selects `Organization` from explicit `entity_type == 'org'` metadata, otherwise
`Person`; its [RDF template](https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/type/author/rdf.html)
uses a FOAF agent type. This is evidence for separating web serialization from
native vocabulary, and for retaining an explicit person/organization distinction.
It is not evidence for inferring that distinction from a name.

Limit: these are executable templates with embedded type choices, not a general
declarative profile-to-JSON-LD mapping registry. Reuse the semantic separation;
the contract already chooses a more extensible transport for REZICS.

### BookWyrm: field mappings and protocol types are separate concerns

At commit `fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4`,
[models/book.py, lines 623–678](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/models/book.py#L623)
keeps edition identifiers and a `parent_work` reference on `Edition`.
[activitypub/book.py](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/activitypub/book.py)
declares different `Work`, `Edition` and `Author` protocol types. Those names are
not Schema.org classes. The
[Open Library connector, lines 27–92](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/connectors/openlibrary.py#L27)
uses lists of field-mapping descriptors, including remote names and formatters.
These descriptors are Python declarations with executable transformations, not
portable ontology-equivalence statements or a generic Schema.org type registry.

Its [book template, line 31](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/templates/book/book.html#L31)
uses Schema.org `Book` microdata, while its
[series template, line 18](https://github.com/bookwyrm-social/bookwyrm/blob/fe2fa0bd2b16f1d95030d8ac1d41139e51b8cde4/bookwyrm/templates/book/series.html#L18)
uses `BookSeries`. Native/protocol type fidelity therefore need not force a distinct
Schema.org class for each native type. This is corroboration of the book pattern,
not proof that BookWyrm implements the proposed JSON-LD transport.

### Omeka S: the direct multi-vocabulary, data-driven example

Omeka S supplies the closest mechanism at commit
`039a482a00b35cf168c9030593924ff1477c1c1e`.
Its [vocabulary documentation](https://omeka.org/s/docs/user-manual/content/vocabularies/)
and [resource-template documentation](https://omeka.org/s/docs/user-manual/content/resource-template/)
describe vocabulary classes and reusable metadata templates. A
[resource template stores a resource-class reference](https://github.com/omeka/omeka-s/blob/039a482a00b35cf168c9030593924ff1477c1c1e/application/src/Api/Representation/ResourceTemplateRepresentation.php#L22).
The generic
[resource representation, lines 55–65](https://github.com/omeka/omeka-s/blob/039a482a00b35cf168c9030593924ff1477c1c1e/application/src/Api/Representation/AbstractResourceEntityRepresentation.php#L55)
appends the resource's selected vocabulary class term to its JSON-LD types.
The [base serializer, lines 71–82](https://github.com/omeka/omeka-s/blob/039a482a00b35cf168c9030593924ff1477c1c1e/application/src/Api/Representation/AbstractResourceRepresentation.php#L71)
writes those types as `@type`. Its
[REST API documentation](https://omeka.org/s/docs/developer/api/rest_api/)
confirms that JSON-LD is the default representation.

The reusable pattern is metadata selecting an RDF class, with one generic
serializer emitting it. Omeka can use classes from different vocabularies; it does
not automatically translate an arbitrary native class into a Schema.org class.
REZICS needs the explicit presentation correspondence because its native identifiers
include BIBFRAME, Wikidata and SKOS. Omeka's multiple output types also do not change
the agreed single optional Schema.org target in this contract.

### Shared patterns and limits of the evidence

The implementations preserve resource identity while selecting types appropriate
to each representation. They keep work/edition links and distinguish agents;
metadata or mapping descriptors carry reusable choices, while serializers own
output syntax. None of these inspected paths requires declaring native classes
equivalent just to obtain a useful web type.

Only Omeka directly demonstrates vocabulary-class metadata flowing through a
generic JSON-LD serializer. Open Library and BookWyrm demonstrate the bibliographic
and presentation boundaries, using microdata for their web types. The combined
evidence supports the agreed design; it would overstate the sources to claim all
three already implement REZICS's exact profile mapping field.
