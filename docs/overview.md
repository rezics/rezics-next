# Product vision

[How REZICS works](README.md)

REZICS aims to be the shared centre for **all knowledge**. People can explore a question across fields,
languages and platforms, experience the works themselves and contribute what they learn.
REZICS brings these activities together and lets people choose where to use a work.

**REZICS assumes that every work in the world and every part of it can have a place in REZICS.
Whether we can provide its audio, text or video today is a separate question.**

A reader with a print copy can add a missing chapter, discuss it and quote a passage with its edition
and page number. A listener can find a song on an album and add it to a playlist before we have the
recording. When the text or audio becomes available, people can read or listen alongside everything
that others have already contributed.

The same assumption applies to relationships. A film can show a book. An episode can use a song
twice. Several editions can include the same chapter. Name each work once when the evidence identifies
the same thing. Keep the placement, role and timing on each use. Readers can start from either end.

## Why REZICS exists

A player recognises a melody in a game. In REZICS they listen to the soundtrack, open an earlier
recording and compare the two passages. Who wrote the melody? Why do listeners in another country
know it by a different name? Did the composer borrow from that recording, or do both draw on an
older song?

A player identifies the scene. A listener supplies the original title. An editor finds a credit
that distinguishes the performer from the composer. Someone in a folk music Realm disputes the
claimed influence and cites an earlier recording. Years after saving that song, a listener opens
their Library in REZICS and discovers the game. They can follow the evidence in both directions,
compare the explanations and add a recording the players had never heard.

**Each discovery can change what people know about things already in the index.** That is the
reason to bring so many fields together in REZICS. The musician and the player may never meet,
speak the same language or use the same service. Their contributions can still answer a question
neither one thought to ask. Adding games to an index of music can make an existing music
collection more valuable, even to someone who has never played a game.

AI could enable exponential growth in creative output, including more work of exceptional quality.
Even if every new work were excellent, a person would still have one evening to spend. Finding
something that matters to them depends on which connections they can follow, whose judgment they
trust and what they have already explored. A small community's explanation of an obscure work
can be more useful to that person than the most popular recommendation.

The same process applies to knowledge that has no publisher. A regional name for a plant
can connect a field observation, an identification guide, a scientific dispute and the history
of a place. People should be able to start from the plant or the question itself.

## Providing the works

Works carry knowledge in their own right. Hearing the performance can settle a question
that a description of the song leaves open. Providing the work is a core part of REZICS.
Our ambition is to secure the rights to offer every work directly, across languages and
platforms. As AI changes creation and distribution, our long-term goal is to cover **90% of
works and eventually 100%** through licences or copyright ownership. Actual availability
depends on the rights secured for each use, version, language and territory.

Finding and obtaining a work are closely connected for a person. Acquiring and delivering it
can operate almost independently of the knowledge index. A reader can open an authorised
translation in REZICS, follow a note to the original, compare the wording and cite the
passage in a discussion. A reader with a print copy can join that same discussion. The
translation, the original, the note and the claim about them each have a place here.

A writer publishes an essay as a Post. Two editors include the same revision in different
Books, one as a preface and one halfway through a collection. Each editor names and places
the chapter and can choose a translation. The essay keeps its author and revision history.
A correction can reach one edition while the other keeps its original citation. The shared
content and the two editorial decisions are all knowledge worth preserving.

A reader can [compare model releases](capabilities/benchmarks.md) or rate a work for REZICS Judgment. Later models can
try to predict that audience from the same text, and the reader can inspect how each prediction fared.

A researcher publishes a [Conversation](capabilities/knowledge/conversations.md) with two different answers to one question.
Each answer links to the model that produced it. A reader can open the exact exchange from a model's
Subject page, cite one reply in a Knowledge document and continue that branch in private.

An [agent](../examples/agents/README.md) can help a researcher check a model's identity and draft a
note that cites a particular answer. The author decides what to share. The note and the Conversation
have separate publication controls.

## One centre of knowledge

REZICS connects the work, the people around it and what they know. A platform listing is
one fact about a work. A change in distribution leaves the work's identity, the discussion
around it and its place in someone's life intact. Even with universal availability, the
recording someone chose, the passage they cited and what they made of it still matter.

A person should be able to start with a Chinese character name, recognise the Japanese title,
follow a credit published under an English stage name and bring a discovery back to their own
community. Preserve the language and evidence behind each claim. A shared identity allows
different communities to disagree about meaning, choose their own sources and help each other
correct factual errors.

The Wiki records what people can substantiate. Realms give communities a place to interpret and
debate it. Zones bring different parts of the index together for an audience. A Library lets a
person build their own history across all of them. Any of these can be the starting point.
Someone who changes where they listen to music should still have the same collection, reviews,
references and communities in REZICS.

Judge growth by what becomes possible as people contribute. Can a newcomer find a work from
a clue in another field? Can they see why two recommendations differ? Can a correction help
readers in several languages? Can someone return years later and discover what others have
learned since? These are the outcomes that [guide the architecture](architecture/scale.md#scaling-the-index).

### A simple check for every work

Imagine every external site goes offline and remove everything REZICS cannot provide today.
**Is this work still worth visiting, exploring and contributing to in REZICS?**

Start with the smallest useful example. From the table of contents of a print book, open a chapter,
follow a reader's quotation to its source and join a discussion of that chapter. From an album without
audio, open a track, follow an artist and save the track in a playlist. Return to the same entry.
Can a contributor add the missing part using only its identity and what they know about its placement?
Repeat the visit after adding or withdrawing the text or recording. Existing references, contributions
and personal choices must still lead to the same things, subject to their own access rules.

Check a second journey in reverse. Start at the song and find the episode and the exact scene where
it plays. Give the same recording two different positions. Hide one as a spoiler. A reader should
be able to distinguish the two uses without revealing the hidden one. Repeat with an ordinary
contributor creating the missing entry, returning to the draft and supplying the source.

Use internal destinations for the things people explore. Keep outside links with the evidence or
the explicit choice to use another service. The [architecture](architecture/scale.md#providing-content-at-scale)
separates the knowledge we can share from the content we can deliver.

## The shared index

The same index spans every kind of knowledge. People can start with a work, a person, a tool, a place, an idea
or a relationship. They give things stable identities, describe them with evidence and connect
them to other things. A new field can add its own detail, such as software compatibility or
recording credits, while drawing on the same knowledge and community tools.

The Wiki, Zones, Realms and personal libraries use those identities in different ways. Books and software
both belong here. A shared taxonomy lets people refer to the same concept across languages and communities.
Ratings and reviews let people share judgments about the exact thing they used.

Consider a screen reader. An editor classifies the application under assistive technology in the Wiki.
A Zone helps people find it. A Realm member reviews version 3 and rates that release. Another member
replies to the review. Someone saves version 3 in their private Library. When version 4 appears, the
review, rating and saved copy still refer to version 3. A visitor can learn about the software without
learning who owns a copy.

This example describes the [architecture we need](architecture/scale.md#reusing-the-common-index).
REZICS will grow over successive releases. A shared capability can work for many kinds before each has
a polished interface or opens to the public. [First public scope](products/scope.md#what-a-release-promises)
identifies what people can expect at launch.
