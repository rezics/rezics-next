package rezics.search;

import static rezics.search.RankGrantGate.refuse;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.PriorityQueue;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.tokenattributes.TermToBytesRefAttribute;
import org.apache.lucene.index.IndexOptions;
import org.apache.lucene.index.LeafReader;
import org.apache.lucene.index.NumericDocValues;
import org.apache.lucene.index.PostingsEnum;
import org.apache.lucene.index.SortedNumericDocValues;
import org.apache.lucene.index.SortedSetDocValues;
import org.apache.lucene.index.Term;
import org.apache.lucene.search.BooleanClause;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.DocIdSetIterator;
import org.apache.lucene.search.IndexSearcher;
import org.apache.lucene.search.ScoreMode;
import org.apache.lucene.search.TermQuery;
import org.apache.lucene.util.BytesRef;
import org.opensearch.OpenSearchStatusException;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.index.IndexService;
import org.opensearch.index.mapper.SeqNoFieldMapper;
import org.opensearch.index.mapper.Uid;
import org.opensearch.index.query.MatchPhraseQueryBuilder;
import org.opensearch.index.query.MatchQueryBuilder;
import org.opensearch.index.query.Operator;
import org.opensearch.index.query.TermQueryBuilder;

/** One authenticated, replayable interval in a retained Subject PIT. No query supplied by the caller. */
record SubjectLiteralStep(String index, String uuid, String pit, String binding, String literal,
                          String mode, List<String> types,
                          int after, int limit, String attempt, long expires) {
    private static final Pattern INDEX = Pattern.compile("[a-z0-9][a-z0-9-]{0,47}subjects-g([1-9][0-9]{0,15})");
    private static final Pattern ID = Pattern.compile(
        "[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");
    private static final Set<String> CATALOGUE = Set.of("schema:Book", "schema:BookSeries", "bf:Instance");
    private static final long MAX_SAFE = 9_007_199_254_740_991L;
    private static final long MAX_AGE = 60_000;

    SubjectLiteralStep {
        var name = INDEX.matcher(index);
        if (!name.matches() || Long.parseLong(name.group(1)) > MAX_SAFE || !uuid.matches("[A-Za-z0-9_-]{22}")
                || !binding.matches("[a-f0-9]{64}") || !Set.of("score", "term", "types").contains(mode)
                || types.isEmpty() || !CATALOGUE.containsAll(types) || Set.copyOf(types).size() != types.size()
                || literal.isBlank() || !StandardCharsets.UTF_8.newEncoder().canEncode(literal)
                || literal.getBytes(StandardCharsets.UTF_8).length > 4096)
            throw refuse("invalid_subject_literal", RestStatus.BAD_REQUEST);
    }

    static OpenSearchStatusException lost() {
        return refuse("unproven_subject_literal", RestStatus.CONFLICT);
    }

    void checkTime() {
        long remaining = expires - System.currentTimeMillis();
        if (remaining <= 0 || remaining > MAX_AGE) throw lost();
    }

    /** Burn the nonce before reading. Retrying the same SQL frontier requires a new signed attempt.
     * Keep spent IDs for the whole admission interval, with bounded cleanup even after idling. */
    static final class Admission {
        private record Spent(String attempt, long until) {}
        private final PriorityQueue<Spent> order = new PriorityQueue<>(Comparator.comparingLong(Spent::until));
        private final Set<String> used = new HashSet<>();
        private int active;
        private long latest;

        synchronized void enter(SubjectLiteralStep step) {
            long now = System.currentTimeMillis();
            if (now < latest || step.expires <= now || step.expires - now > MAX_AGE) throw lost();
            latest = now;
            for (int i = 0; i < 4 && !order.isEmpty() && order.peek().until <= now; i++)
                used.remove(order.remove().attempt);
            if (active >= 4 || order.size() >= 8192)
                throw refuse("literal_capacity", RestStatus.TOO_MANY_REQUESTS);
            if (!used.add(step.attempt)) throw lost();
            order.add(new Spent(step.attempt, step.expires));
            active++;
        }

        synchronized void leave() { active--; }
    }

    record Page(String driver, int examined, int next, boolean eof, List<Map<String, Object>> hits, int leaves, int steps) {}

    // A mutable field override must never switch the mandatory posting between two advances.
    private boolean singleToken(Analyzer analyzer, Term term) throws IOException {
        if (analyzer == null) return false;
        try (var stream = analyzer.tokenStream(term.field(), literal)) {
            var bytes = stream.getAttribute(TermToBytesRefAttribute.class);
            stream.reset();
            if (!stream.incrementToken() || !term.bytes().equals(bytes.getBytesRef()) || stream.incrementToken())
                return false;
            stream.end();
            return true;
        }
    }

    /** Empty Optional is a signed shape refusal before any posting read. An absent posting is successful EOF. */
    Optional<Page> read(IndexService service, IndexSearcher searcher) throws IOException {
        checkTime();
        var reader = searcher.getIndexReader();
        var leaves = reader.leaves();
        if (leaves.size() > 64) return Optional.empty();
        if (after >= reader.maxDoc()) throw lost();

        var context = service.newQueryShardContext(0, searcher, System::currentTimeMillis, null);
        var selections = new ArrayList<Term>();
        for (String type : types) {
            if (!(new TermQueryBuilder("type", type).toQuery(context) instanceof TermQuery selection)
                    || !new Term("type", type).equals(selection.getTerm())) return Optional.empty();
            selections.add(selection.getTerm());
        }
        if (mode.equals("types")) return nominate(searcher, selections, "types");
        var required = new MatchQueryBuilder("search_text", literal).operator(Operator.AND).toQuery(context);
        Term anchor = required instanceof TermQuery term ? term.getTerm() : null;
        if (required instanceof BooleanQuery tree) {
            for (var clause : tree.clauses()) {
                if (clause.isRequired() && clause.query() instanceof TermQuery term) {
                    anchor = term.getTerm();
                    break;
                }
            }
        }
        // An OR, a phrase or an analyzer with no provably mandatory token can always use
        // the union of the selected type postings. Never intersect long postings here.
        if (anchor == null || !anchor.field().equals("search_text"))
            return nominate(searcher, selections, "types");
        if (!mode.equals("score") || selections.size() != 1 || !(required instanceof TermQuery text)
                || !(new MatchPhraseQueryBuilder("names", literal).toQuery(context) instanceof TermQuery name)
                || !(new TermQueryBuilder("names.exact", literal).toQuery(context) instanceof TermQuery exact)
                || !name.getTerm().field().equals("names") || !exact.getTerm().field().equals("names.exact")
                || !name.getTerm().bytes().equals(text.getTerm().bytes())
                || !singleToken(service.getIndexAnalyzers().get("cjk_bigram_v2"), text.getTerm())
                || !singleToken(service.getIndexAnalyzers().getNormalizer("name_key"), exact.getTerm())) {
            String key = Base64.getUrlEncoder().withoutPadding().encodeToString(
                anchor.bytes().utf8ToString().getBytes(StandardCharsets.UTF_8));
            return nominate(searcher, List.of(anchor), "term:" + key);
        }

        // The Type filter has no score. The zero-score named probes and nested highlights are fetched
        // separately for the exact signed winners. The held searcher supplies shard-local statistics.
        var scoring = new BooleanQuery.Builder()
            .add(text, BooleanClause.Occur.MUST)
            .add(new BoostQuery(exact, 10f), BooleanClause.Occur.SHOULD)
            .add(new BoostQuery(name, 3f), BooleanClause.Occur.SHOULD)
            .build();
        var weight = searcher.createWeight(searcher.rewrite(scoring), ScoreMode.COMPLETE, 1f);
        var hits = new ArrayList<Map<String, Object>>();
        int examined = 0;
        int next = after;
        for (var part : leaves) {
            checkTime();
            LeafReader leaf = part.reader();
            int start = Math.max(0, after + 1 - part.docBase);
            if (start >= leaf.maxDoc()) continue;
            var posting = leaf.postings(text.getTerm(), PostingsEnum.NONE);
            if (posting == null) continue;
            var live = leaf.getLiveDocs();
            var rows = new ParentValues(leaf, selections.getFirst());
            var scorer = weight.scorer(part);
            if (scorer == null || scorer.twoPhaseIterator() != null) throw lost();
            var matches = scorer.iterator();
            for (int doc = posting.advance(start); doc != DocIdSetIterator.NO_MORE_DOCS; doc = posting.nextDoc()) {
                next = part.docBase + doc;
                examined++;
                if (live == null || live.get(doc)) {
                    String id = rows.parent(leaf, doc);
                    if (rows.selected(doc)) {
                        if (matches.advance(doc) != doc) throw lost();
                        float score = scorer.score();
                        if (!Float.isFinite(score) || score <= 0) throw lost();
                        hits.add(Map.of("doc", next, "id", id, "partition", number(rows.partition, doc, 4095),
                            "securityRevision", number(rows.revision, doc, MAX_SAFE), "score", score));
                    }
                }
                // Never spend an extra posting to look ahead. A full final batch needs an empty EOF turn.
                if (examined == limit) return page("score", examined, next, false, hits, leaves.size());
            }
        }
        return page("score", examined, next, true, hits, leaves.size());
    }

    /** Advance the union once in absolute doc order. The caller scores precisely these IDs
     * against the retained query on this PIT. A term is a superset, never match evidence. */
    private Optional<Page> nominate(IndexSearcher searcher, List<Term> terms, String driver) throws IOException {
        var leaves = searcher.getIndexReader().leaves();
        var hits = new ArrayList<Map<String, Object>>();
        int examined = 0;
        int next = after;
        for (var part : leaves) {
            checkTime();
            var leaf = part.reader();
            int start = Math.max(0, after + 1 - part.docBase);
            if (start >= leaf.maxDoc()) continue;
            var streams = new ArrayList<PostingsEnum>();
            for (var term : terms) {
                var docs = leaf.postings(term, PostingsEnum.NONE);
                if (docs != null && docs.advance(start) != DocIdSetIterator.NO_MORE_DOCS) streams.add(docs);
            }
            if (streams.isEmpty()) continue;
            var rows = new ParentValues(leaf, null);
            var live = leaf.getLiveDocs();
            while (true) {
                int doc = DocIdSetIterator.NO_MORE_DOCS;
                for (var stream : streams) doc = Math.min(doc, stream.docID());
                if (doc == DocIdSetIterator.NO_MORE_DOCS) break;
                next = part.docBase + doc;
                examined++;
                if (live == null || live.get(doc)) {
                    String id = rows.parent(leaf, doc);
                    boolean selected = types.contains(ParentValues.keyword(rows.types, doc).utf8ToString());
                    if (!selected && driver.equals("types")) throw lost();
                    if (selected)
                        hits.add(Map.of("doc", next, "id", id, "partition", number(rows.partition, doc, 4095),
                            "securityRevision", number(rows.revision, doc, MAX_SAFE)));
                }
                if (examined == limit) return page(driver, examined, next, false, hits, leaves.size());
                for (var stream : streams) if (stream.docID() == doc) stream.nextDoc();
            }
        }
        return page(driver, examined, next, true, hits, leaves.size());
    }

    private static Optional<Page> page(String driver, int examined, int next, boolean eof, List<Map<String, Object>> hits, int leaves) {
        // Conservative iterator reservation. Three term states and collection statistics, per-leaf
        // postings/scorers and final seeks, per-posting live/identity, singleton values and advances
        // of the required scorer and at most two optional scorers. 64 + 24*64 + 24*100 = 4000.
        int steps = 64 + 24 * leaves + 24 * examined;
        return Optional.of(new Page(driver, examined, next, eof, hits, leaves, steps));
    }

    private static final class ParentValues {
        private final NumericDocValues roots;
        private final Term selection;
        private final PostingsEnum selected;
        private final SortedSetDocValues ids, types;
        private final SortedNumericDocValues partition, revision;

        ParentValues(LeafReader leaf, Term selection) throws IOException {
            this.selection = selection;
            roots = leaf.getNumericDocValues(SeqNoFieldMapper.PRIMARY_TERM_NAME);
            selected = selection == null ? null : leaf.postings(selection, PostingsEnum.NONE);
            ids = leaf.getSortedSetDocValues("id");
            types = leaf.getSortedSetDocValues("type");
            partition = leaf.getSortedNumericDocValues("partition");
            revision = leaf.getSortedNumericDocValues("security_revision");
        }

        String parent(LeafReader leaf, int doc) throws IOException {
            var field = leaf.getFieldInfos().fieldInfo("type");
            if (roots == null || !roots.advanceExact(doc) || field == null
                    || field.getIndexOptions() != IndexOptions.DOCS) throw lost();
            String id = keyword(ids, doc).utf8ToString();
            if (!ID.matcher(id).matches()) throw lost();
            var identity = leaf.postings(new Term("_id", Uid.encodeId(id)), PostingsEnum.NONE);
            if (identity == null || identity.advance(doc) != doc) throw lost();
            return id;
        }

        boolean selected(int doc) throws IOException {
            boolean matches = selection.bytes().equals(keyword(types, doc));
            if (matches != BookTagPostingBound.at(selected, doc)) throw lost();
            return matches;
        }

        private static BytesRef keyword(SortedSetDocValues values, int doc) throws IOException {
            if (values == null || !values.advanceExact(doc) || values.docValueCount() != 1) throw lost();
            return values.lookupOrd(values.nextOrd());
        }
    }

    private static long number(SortedNumericDocValues values, int doc, long max) throws IOException {
        if (values == null || !values.advanceExact(doc) || values.docValueCount() != 1) throw lost();
        long value = values.nextValue();
        if (value < 0 || value > max) throw lost();
        return value;
    }
}
