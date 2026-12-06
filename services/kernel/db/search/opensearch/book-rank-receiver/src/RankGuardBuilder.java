package rezics.search;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.apache.lucene.index.IndexReader;
import org.apache.lucene.index.Term;
import org.apache.lucene.search.BooleanClause;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.ConstantScoreQuery;
import org.apache.lucene.search.IndexSearcher;
import org.apache.lucene.search.MatchNoDocsQuery;
import org.apache.lucene.search.MultiPhraseQuery;
import org.apache.lucene.search.PhraseQuery;
import org.apache.lucene.search.Query;
import org.apache.lucene.search.QueryVisitor;
import org.apache.lucene.search.SynonymQuery;
import org.apache.lucene.search.TermQuery;
import org.opensearch.core.common.io.stream.StreamInput;
import org.opensearch.core.common.io.stream.StreamOutput;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.core.xcontent.XContentBuilder;
import org.opensearch.core.xcontent.XContentParser;
import org.opensearch.index.query.AbstractQueryBuilder;
import org.opensearch.index.query.InnerHitContextBuilder;
import org.opensearch.index.query.QueryBuilder;
import org.opensearch.index.query.QueryBuilderVisitor;
import org.opensearch.index.query.QueryRewriteContext;
import org.opensearch.index.query.QueryShardContext;

public final class RankGuardBuilder extends AbstractQueryBuilder<RankGuardBuilder> {
    static final String NAME = "rezics_rank_guard";
    private static final Map<String, ScoringBoundary> boundaries = new ConcurrentHashMap<>();

    enum Refusal { WINDOW, READER }

    private static final class ScoringBoundary {
        private boolean released;
        private Refusal refusal;

        synchronized void refuse(Refusal reason) {
            if (!released && refusal == null) refusal = reason;
        }

        synchronized boolean release() {
            if (refusal != null) return false;
            released = true;
            return true;
        }

        synchronized Refusal refused() {
            return refusal;
        }
    }

    static void openBoundary(String ingress) {
        if (boundaries.putIfAbsent(ingress, new ScoringBoundary()) != null)
            throw new IllegalStateException("Duplicate native rank ingress");
    }

    static Refusal closeBoundary(String ingress) {
        var previous = boundaries.remove(ingress);
        return previous == null ? null : previous.refused();
    }

    private final QueryBuilder rank;
    private final int limit;
    private final String indexUuid;
    private final String readerStamp;
    private final String ingress;

    RankGuardBuilder(QueryBuilder rank, int limit, String indexUuid, String readerStamp, String ingress) {
        this.rank = Objects.requireNonNull(rank);
        this.limit = checkedLimit(limit);
        this.indexUuid = checkedUuid(indexUuid);
        this.readerStamp = checkedReader(readerStamp);
        this.ingress = Objects.requireNonNull(ingress);
    }

    public RankGuardBuilder(StreamInput in) throws IOException {
        super(in);
        rank = in.readNamedWriteable(QueryBuilder.class);
        limit = checkedLimit(in.readVInt());
        indexUuid = checkedUuid(in.readString());
        readerStamp = checkedReader(in.readString());
        ingress = in.readString();
    }

    private static int checkedLimit(int limit) {
        if (limit < 1 || limit > 32) {
            throw new IllegalArgumentException("invalid rank guard limit");
        }
        return limit;
    }

    static void checkInput(QueryBuilder rank, int limit, String indexUuid, String readerStamp) {
        Objects.requireNonNull(rank);
        checkedLimit(limit);
        checkedUuid(indexUuid);
        checkedReader(readerStamp);
    }

    private static String checkedUuid(String indexUuid) {
        if (indexUuid == null || !indexUuid.matches("[A-Za-z0-9_-]{22}")) {
            throw new IllegalArgumentException("invalid rank guard index UUID");
        }
        return indexUuid;
    }

    private static String checkedReader(String stamp) {
        if (stamp == null || !UUID.fromString(stamp).toString().equals(stamp))
            throw new IllegalArgumentException("invalid scoring reader stamp");
        return stamp;
    }

    static RankGuardBuilder parse(XContentParser ignored) {
        throw RankGrantGate.refuse("signed_rank_required", RestStatus.FORBIDDEN);
    }

    @Override
    protected void doWriteTo(StreamOutput out) throws IOException {
        out.writeNamedWriteable(rank);
        out.writeVInt(limit);
        out.writeString(indexUuid);
        out.writeString(readerStamp);
        out.writeString(ingress);
    }

    @Override
    protected void doXContent(XContentBuilder builder, Params params) throws IOException {
        builder.startObject(NAME);
        builder.field("limit", limit);
        builder.field("index_uuid", indexUuid);
        builder.field("reader", readerStamp);
        builder.field("rank");
        rank.toXContent(builder, params);
        builder.endObject();
    }

    @Override
    protected QueryBuilder doRewrite(QueryRewriteContext context) throws IOException {
        QueryBuilder rewritten = rank.rewrite(context);
        return rewritten == rank ? this : new RankGuardBuilder(rewritten, limit, indexUuid, readerStamp, ingress);
    }

    @Override
    protected Query doToQuery(QueryShardContext context) throws IOException {
        if (!context.index().getUUID().equals(indexUuid) || context.getIndexSettings().getNumberOfShards() != 1) {
            throw new IllegalArgumentException("rezics_rank_guard_identity_changed");
        }
        Query compiledRank = rank.toQuery(context);
        if (compiledRank == null) {
            throw new IllegalArgumentException("missing compiled rank guard query");
        }
        if (context.getIndexSettings().getNumberOfReplicas() != 0
                || !"none".equals(context.getIndexSettings().getSettings().get("index.search.concurrent_segment_search.mode")))
            throw RankGrantGate.refuse("unqualified_live_reader", RestStatus.CONFLICT);
        var boundary = boundaries.get(ingress);
        if (boundary == null) throw RankGrantGate.refuse("unbound_rank", RestStatus.CONFLICT);
        return new RankGuard(compiledRank, limit, readerStamp, boundary);
    }

    @Override
    protected void extractInnerHitBuilders(Map<String, InnerHitContextBuilder> innerHits) {
        InnerHitContextBuilder.extractInnerHits(rank, innerHits);
    }

    @Override
    public void visit(QueryBuilderVisitor visitor) {
        visitor.accept(this);
        rank.visit(visitor.getChildVisitor(BooleanClause.Occur.MUST));
    }

    @Override
    public String getWriteableName() {
        return NAME;
    }

    @Override
    protected boolean doEquals(RankGuardBuilder other) {
        return limit == other.limit && rank.equals(other.rank) && indexUuid.equals(other.indexUuid)
            && readerStamp.equals(other.readerStamp) && ingress.equals(other.ingress);
    }

    @Override
    protected int doHashCode() {
        return Objects.hash(rank, limit, indexUuid, readerStamp, ingress);
    }

    private static final class RankGuard extends Query {
        private final Query rank;
        private final int limit;
        private final String readerStamp;
        private final ScoringBoundary boundary;

        private RankGuard(Query rank, int limit, String readerStamp, ScoringBoundary boundary) {
            this.rank = rank;
            this.limit = limit;
            this.readerStamp = readerStamp;
            this.boundary = boundary;
        }

        @Override
        public Query rewrite(IndexSearcher searcher) throws IOException {
            IndexReader reader = searcher.getIndexReader();
            var helper = reader.getReaderCacheHelper();
            if (helper == null || !readerStamp.equals(BookRankReceiver.capturedStamp(helper))) {
                // A refresh can replace the reader between grant admission and rewrite.
                // Refuse only while no rewrite has released this attempt's rank.
                boundary.refuse(Refusal.READER);
                throw RankGrantGate.refuse("scoring_reader_changed", RestStatus.CONFLICT);
            }
            if (reader.leaves().size() > 64 || (new PostingBound(reader, limit + 1).of(rank) > limit
                    && !BookTagPostingBound.within(reader, rank, limit))) {
                boundary.refuse(Refusal.WINDOW);
                throw new IllegalArgumentException("rezics_rank_guard_refused");
            }
            if (!boundary.release()) throw RankGrantGate.refuse("closed_rank", RestStatus.CONFLICT);
            return rank;
        }

        @Override
        public void visit(QueryVisitor visitor) {
            rank.visit(visitor);
        }

        @Override
        public String toString(String field) {
            return "rankGuard(" + rank.toString(field) + ", " + limit + ")";
        }

        @Override
        public boolean equals(Object other) {
            if (!sameClassAs(other)) {
                return false;
            }
            RankGuard guard = (RankGuard) other;
            return limit == guard.limit && rank.equals(guard.rank) && readerStamp.equals(guard.readerStamp)
                && boundary == guard.boundary;
        }

        @Override
        public int hashCode() {
            return Objects.hash(classHash(), rank, limit, readerStamp, boundary);
        }
    }

    private static final class PostingBound {
        private final IndexReader reader;
        private final int unknown;
        private int remaining = 96;

        private PostingBound(IndexReader reader, int unknown) {
            this.reader = reader;
            this.unknown = unknown;
        }

        int of(Query query) throws IOException {
            if (remaining-- <= 0) {
                return unknown;
            }
            return switch (query) {
                case TermQuery term -> frequency(term.getTerm());
                case PhraseQuery phrase -> smallestFrequency(phrase.getTerms());
                case MultiPhraseQuery phrase -> smallestUnion(phrase.getTermArrays());
                case SynonymQuery synonyms -> frequencySum(synonyms.getTerms());
                case BooleanQuery bool -> booleanBound(bool);
                case BoostQuery boost -> of(boost.getQuery());
                case ConstantScoreQuery constant -> of(constant.getQuery());
                case MatchNoDocsQuery ignored -> 0;
                default -> unknown;
            };
        }

        private int frequency(Term term) throws IOException {
            if (remaining-- <= 0 || !term.field().equals("search_text")) {
                return unknown;
            }
            return Math.min(unknown, reader.docFreq(term));
        }

        private int smallestFrequency(Term[] terms) throws IOException {
            int bound = unknown;
            for (Term term : terms) {
                if (remaining <= 0 || bound == 0) {
                    break;
                }
                bound = Math.min(bound, frequency(term));
            }
            return bound;
        }

        private int frequencySum(Iterable<Term> terms) throws IOException {
            int total = 0;
            for (Term term : terms) {
                total += frequency(term);
                if (total >= unknown) {
                    return unknown;
                }
            }
            return total;
        }

        private int smallestUnion(Term[][] alternatives) throws IOException {
            int bound = unknown;
            for (Term[] group : alternatives) {
                if (remaining <= 0 || bound == 0) {
                    break;
                }
                bound = Math.min(bound, frequencySum(List.of(group)));
            }
            return bound;
        }

        private int booleanBound(BooleanQuery query) throws IOException {
            int leastRequired = unknown;
            int optionalUnion = 0;
            int optionalCount = 0;
            boolean hasRequired = false;
            for (BooleanClause clause : query.clauses()) {
                if (remaining-- <= 0) {
                    return leastRequired;
                }
                if (clause.isRequired()) {
                    hasRequired = true;
                    leastRequired = Math.min(leastRequired, of(clause.query()));
                    if (leastRequired == 0) {
                        return 0;
                    }
                } else if (clause.occur() == BooleanClause.Occur.SHOULD) {
                    optionalCount++;
                    if (optionalUnion < unknown) {
                        optionalUnion = Math.min(unknown, optionalUnion + of(clause.query()));
                    }
                }
            }
            if (optionalCount > 0 && (!hasRequired || query.getMinimumNumberShouldMatch() > 0)) {
                return Math.min(leastRequired, optionalUnion);
            }
            return leastRequired;
        }
    }
}
