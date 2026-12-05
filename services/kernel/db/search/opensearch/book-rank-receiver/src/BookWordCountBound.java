package rezics.search;

import java.io.IOException;
import java.util.Arrays;
import org.apache.lucene.document.DoublePoint;
import org.apache.lucene.document.SortedNumericDocValuesField;
import org.apache.lucene.index.IndexReader;
import org.apache.lucene.index.LeafReader;
import org.apache.lucene.index.NumericDocValues;
import org.apache.lucene.index.PostingsEnum;
import org.apache.lucene.index.SortedNumericDocValues;
import org.apache.lucene.index.Term;
import org.apache.lucene.search.BooleanClause;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.ConstantScoreQuery;
import org.apache.lucene.search.DocIdSetIterator;
import org.apache.lucene.search.IndexOrDocValuesQuery;
import org.apache.lucene.search.PointRangeQuery;
import org.apache.lucene.search.Query;
import org.apache.lucene.util.NumericUtils;
import org.opensearch.index.mapper.SeqNoFieldMapper;
import org.opensearch.index.search.OpenSearchToParentBlockJoinQuery;
import org.opensearch.search.approximate.ApproximatePointRangeQuery;
import org.opensearch.search.approximate.ApproximateScoreQuery;

/** Necessary word-count membership within bounded title postings on the scoring reader. */
record BookWordCountBound(long lower, long upper) {
    private static final Term OVERFLOW = new Term("relation_facet_overflow", "schema:wordCount");
    private static final Term PROPERTY = new Term("facts.property", "schema:wordCount");
    private static final Term UNIT = new Term("facts.unit", "1");
    private static final String AMOUNT = "facts.amount";
    private static final int MAX_BLOCK_DOCS = 24;
    private static final int MAX_CHECKS = 512;

    static BookWordCountBound from(BooleanQuery union) throws IOException {
        var clauses = union.clauses();
        if (union.getMinimumNumberShouldMatch() != 1 || clauses.size() != 2
                || clauses.get(0).occur() != BooleanClause.Occur.SHOULD
                || clauses.get(1).occur() != BooleanClause.Occur.SHOULD) return null;
        Query first = clauses.get(0).query();
        Query second = clauses.get(1).query();
        if (OVERFLOW.equals(BookTagPostingBound.postingTerm(first, 4))) return nested(second);
        if (OVERFLOW.equals(BookTagPostingBound.postingTerm(second, 4))) return nested(first);
        return null;
    }

    private static BookWordCountBound nested(Query query) throws IOException {
        Query unwrapped = unwrap(query);
        // Null is the destination scope of a top-level OpenSearch nested query.
        if (!(unwrapped instanceof OpenSearchToParentBlockJoinQuery join) || join.getPath() != null) return null;
        var child = new ChildPredicate();
        child.read(join.getChildQuery());
        return child.property && child.unit ? child.range : null;
    }

    private static Query unwrap(Query query) {
        return switch (query) {
            case BoostQuery boost -> boost.getQuery();
            case ConstantScoreQuery constant -> constant.getQuery();
            default -> query;
        };
    }

    private static final class ChildPredicate {
        private int remaining = 16;
        private boolean property;
        private boolean unit;
        private BookWordCountBound range;

        void read(Query query) throws IOException {
            if (remaining-- <= 0) return;
            Query unwrapped = unwrap(query);
            if (unwrapped != query) {
                read(unwrapped);
            } else if (query instanceof BooleanQuery bool) {
                for (var clause : bool.clauses()) {
                    if (remaining-- <= 0) return;
                    if (clause.isRequired()) read(clause.query());
                }
            } else {
                Term term = BookTagPostingBound.postingTerm(query, 4);
                property |= PROPERTY.equals(term);
                unit |= UNIT.equals(term);
                if (range == null) range = exactRange(query);
            }
        }
    }

    private static BookWordCountBound exactRange(Query query) {
        ApproximatePointRangeQuery approximate = null;
        if (query instanceof ApproximateScoreQuery candidate) {
            if (!(candidate.getApproximationQuery() instanceof ApproximatePointRangeQuery point)) return null;
            approximate = point;
            query = candidate.getOriginalQuery();
        }
        if (!(query instanceof IndexOrDocValuesQuery indexed)
                || !(indexed.getIndexQuery() instanceof PointRangeQuery points)
                || !AMOUNT.equals(points.getField()) || points.getNumDims() != 1
                || points.getBytesPerDim() != Double.BYTES) return null;
        if (approximate != null && !sameRange(points, approximate.pointRangeQuery)) return null;
        long lower = NumericUtils.doubleToSortableLong(DoublePoint.decodeDimension(points.getLowerPoint(), 0));
        long upper = NumericUtils.doubleToSortableLong(DoublePoint.decodeDimension(points.getUpperPoint(), 0));
        if (!indexed.getRandomAccessQuery().equals(SortedNumericDocValuesField.newSlowRangeQuery(AMOUNT, lower, upper))) return null;
        return new BookWordCountBound(lower, upper);
    }

    private static boolean sameRange(PointRangeQuery exact, PointRangeQuery approximate) {
        return approximate != null && exact.getField().equals(approximate.getField()) && approximate.getNumDims() == 1
                && Arrays.equals(exact.getLowerPoint(), approximate.getLowerPoint())
                && Arrays.equals(exact.getUpperPoint(), approximate.getUpperPoint());
    }

    boolean within(IndexReader reader, Term title, int exclusions) throws IOException {
        if (exclusions <= 0) return true;
        var budget = new Budget();
        for (var context : reader.leaves()) {
            LeafReader leaf = context.reader();
            var titles = leaf.postings(title, PostingsEnum.NONE);
            if (titles == null) continue;
            var roots = leaf.getNumericDocValues(SeqNoFieldMapper.PRIMARY_TERM_NAME);
            var amounts = leaf.getSortedNumericDocValues(AMOUNT);
            if (roots == null || (amounts == null && leaf.getPointValues(AMOUNT) != null)) continue;
            var children = new Children(roots, amounts, leaf.postings(PROPERTY, PostingsEnum.NONE),
                    leaf.postings(UNIT, PostingsEnum.NONE), budget);
            var overflow = leaf.postings(OVERFLOW, PostingsEnum.NONE);
            var live = leaf.getLiveDocs();
            for (int doc = titles.nextDoc(); doc != DocIdSetIterator.NO_MORE_DOCS; doc = titles.nextDoc()) {
                if (!budget.take(1)) return false;
                // The term frequency includes deleted versions, which this scorer cannot return.
                boolean absent = (live != null && !live.get(doc))
                        || (!BookTagPostingBound.at(overflow, doc) && children.excludes(doc, this));
                if (absent && --exclusions == 0) return true;
            }
        }
        return false;
    }

    private static final class Budget {
        private int remaining = MAX_CHECKS;

        boolean take(int count) {
            remaining -= count;
            return remaining >= 0;
        }
    }

    private record Children(NumericDocValues roots, SortedNumericDocValues amounts, PostingsEnum property,
                            PostingsEnum unit, Budget budget) {
        private boolean excludes(int parent, BookWordCountBound range) throws IOException {
            int first = firstChild(parent);
            if (first < 0 || parent - first > MAX_BLOCK_DOCS || !budget.take(parent - first)) return false;
            if (property == null || unit == null || amounts == null || first == parent) return true;
            int child = property.docID();
            if (child < first) child = property.advance(first);
            while (child < parent) {
                if (BookTagPostingBound.at(unit, child) && amounts.advanceExact(child)) {
                    int count = amounts.docValueCount();
                    if (!budget.take(count)) return false;
                    for (int i = 0; i < count; i++) {
                        long amount = amounts.nextValue();
                        if (amount >= range.lower && amount <= range.upper) return false;
                    }
                }
                child = property.nextDoc();
            }
            return true;
        }

        private int firstChild(int parent) throws IOException {
            // OpenSearch puts _primary_term only on roots and stores their children immediately
            // before them. A missing earlier root beyond this bounded neighborhood proves nothing.
            int start = Math.max(0, parent - MAX_BLOCK_DOCS - 1);
            int root = roots.docID();
            if (root < start) root = roots.advance(start);
            int previous = -1;
            while (root < parent) {
                if (!budget.take(1)) return -1;
                previous = root;
                root = roots.nextDoc();
            }
            if (root != parent || (previous < 0 && start != 0)) return -1;
            return previous + 1;
        }
    }
}
