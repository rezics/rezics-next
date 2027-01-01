# Record a dated or fictional event

Create a `schema:Event` for one identifiable occurrence. A conference and one of its
lectures can each have their own identity, date, participants and sources. Use
`schema:MusicEvent` for a musical event. Both appear in [the saved Event scope](../filters/event.yaml)
and inherit the [same fields](../catalogue/event.yaml). A Zone can narrow that scope or
curate a Collection without copying any statements.

## Civil dates

Use `wdt:P585` for a point in time. Use `schema:startDate` for the beginning of a period and
`schema:endDate` for its last known endpoint. A single occurrence has one clock. A creation
with a point and a span, an end without a start, or a definitely reversed span is invalid.
Leave the dates absent if unknown.

| What the source says | Native time | Precision |
| --- | --- | --- |
| About 300 BCE | `-0300-00-00T00:00:00Z` with `rezics:approximate` set to `circa` | 9 |
| May 1995 | `+1995-05-00T00:00:00Z` | 10 |
| 1 May 1995 | `+1995-05-01T00:00:00Z` | 11 |

Keep the [source calendar and precision](authoring.md#portable-input-validation).
A missing month or day stays zero. Native dates use historical numbering with no year zero.
The shared calendar filter uses astronomical numbering, where 1 BCE is 0. Its civil date
reader accepts Gregorian values with a zero or omitted timezone. Unsupported calendars and
offsets remain available on the Subject and cannot establish a timeline match. A century
can be selected as a range of years.

A measured uncertainty belongs in the time value. At precision 9, `before: 2` and
`after: 1` extend the possible interval by two years before and one year after. Use
`circa` for an approximation without a known margin. A guessed January 1 or a made-up
margin would change the filter result.

## Story chronology and disclosure

Use one `rezics:storyWork` statement pointing to the CreativeWork that tells this story.
Choose the work whose chapters, episodes or other ordered parts define progress. A different
adaptation can reveal the same incident at a different point. Give its occurrence a separate
identity if the two accounts need independent chronology and disclosure.

| Qualifier on the work | Meaning |
| --- | --- |
| `rezics:revealAt` | Required first completed unit after which the reader can see the event |
| `rezics:storyPosition` | Optional chronological order, including across fictional years or calendars |
| `rezics:storyDate` | Optional month and day in `MM-DD` form, including `02-29` |
| `rezics:storyPeriod` | Optional `morning`, `day`, `evening` or `night` on a stated story date |

The two ordinal values are exact positive integer quantities, with unit `1` and a maximum
of 2,147,483,647. If the work reveals an earlier event in episode 19, record 19 even when
that event appears first in chronological order. The release date of the episode belongs
on the episode. Keep publication time independent of the fictional clock.

The following [statement proposal](authoring.md#portable-input-validation) uses illustrative
identifiers and a reserved example URL. Supply the actual work ID and episode source.

```json
{
  "statement": {
    "property": { "id": "rezics:storyWork" },
    "value": { "type": "value", "content": "019a1b2c-3d4e-7f00-8a00-5b0000000061" },
    "qualifiers": [
      { "property": { "id": "rezics:revealAt" }, "value": { "type": "value", "content": { "amount": "+19", "unit": "1" } } },
      { "property": { "id": "rezics:storyPosition" }, "value": { "type": "value", "content": { "amount": "+7", "unit": "1" } } },
      { "property": { "id": "rezics:storyDate" }, "value": { "type": "value", "content": "08-30" } }
    ],
    "references": [
      { "parts": [{ "property": { "id": "schema:url" }, "value": { "type": "value", "content": "https://example.org/episodes/19" } }] }
    ]
  }
}
```

The work and all qualifiers share one editorial slot. Replacing the work replaces the
whole clock. A suppressed or concealed story cannot become undated public history.

## Describe what happened

| Property | Value and evidence |
| --- | --- |
| `rezics:eventKind` | A Concept such as discovery, publication or battle |
| [`wdt:P921`](https://www.wikidata.org/wiki/Property:P921) | A topic Concept such as geometry |
| [`wdt:P710`](https://www.wikidata.org/wiki/Property:P710) | A Person, Organization or fictional character who participated |
| `wdt:P3831` | A role Concept on that participant statement. Add separate assertions for distinct roles. |
| `rezics:eventWork` | A work directly involved, such as the paper announced at a lecture |
| `schema:location` | The place where it happened |
| [`schema:superEvent`](https://schema.org/superEvent) | The enclosing event, such as the conference containing a lecture |
| `rezics:previousEvent` | The preceding event in a documented sequence |
| [`wdt:P1542`](https://www.wikidata.org/wiki/Property:P1542) | A resulting event, with evidence of causation. Sequence alone establishes only order. |

Attach references to the assertion they support. An article used as evidence belongs
in a reference group. Add it as an involved work only if the occurrence concerns that
article. A community can publish a [Context relation](authoring.md#term-extensions)
for a narrower purpose. Declare `schema:Event` as a domain and choose specific target
Types. The [selected Event reader](../../../services/kernel/src/semantic/docs/search.md#selected-events)
checks the current Context and vocabulary for every requested local property.
