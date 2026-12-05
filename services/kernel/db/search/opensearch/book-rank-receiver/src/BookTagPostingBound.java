package rezics.search;

import java.io.IOException;
import org.apache.lucene.index.IndexReader;
import org.apache.lucene.index.PostingsEnum;
import org.apache.lucene.index.Term;
import org.apache.lucene.search.BooleanClause;
import org.apache.lucene.search.BooleanQuery;
import org.apache.lucene.search.BoostQuery;
import org.apache.lucene.search.ConstantScoreQuery;
import org.apache.lucene.search.DocIdSetIterator;
import org.apache.lucene.search.IndexOrDocValuesQuery;
import org.apache.lucene.search.MultiTermQuery;
import org.apache.lucene.search.Query;
import org.apache.lucene.search.TermInSetQuery;
import org.apache.lucene.search.TermQuery;

/** Upper bound on parents in a positive title posting and a required Book facet. */
final class BookTagPostingBound {
    private static final int MAX_POSTINGS = 256;
    private static final String KEYWORDS = "schema:keywords";
    private int remaining = 48;
    private Term title;
    private Term exact;
    private Term overflow;
    private BookWordCountBound wordCount;

    static boolean within(IndexReader reader, Query query, int limit) throws IOException {
        var bound = new BookTagPostingBound();
        bound.findRequired(query);
        if (bound.title == null || (bound.exact == null && bound.wordCount == null)) return false;

        int titleCount = reader.docFreq(bound.title);
        return bound.withinTag(reader, titleCount, limit)
                || (bound.wordCount != null && titleCount <= MAX_POSTINGS
                    && bound.wordCount.within(reader, bound.title, titleCount - limit));
    }

    private boolean withinTag(IndexReader reader, int titleCount, int limit) throws IOException {
        if (exact == null) return false;
        long tagCount = (long) reader.docFreq(exact) + reader.docFreq(overflow);
        // Limit the positive title and tag streams before seeking any document IDs.
        if (titleCount + tagCount > MAX_POSTINGS) return false;
        if (Math.min(titleCount, tagCount) <= limit) return true;

        int matches = 0;
        for (var context : reader.leaves()) {
            var leaf = context.reader();
            var titles = leaf.postings(title, PostingsEnum.NONE);
            if (titles == null) continue;
            var exactTags = leaf.postings(exact, PostingsEnum.NONE);
            var unknownTags = leaf.postings(overflow, PostingsEnum.NONE);
            for (int doc = titles.nextDoc(); doc != DocIdSetIterator.NO_MORE_DOCS; doc = titles.nextDoc()) {
                if ((at(exactTags, doc) || at(unknownTags, doc)) && ++matches > limit) return false;
            }
        }
        return true;
    }

    static boolean at(PostingsEnum docs, int target) throws IOException {
        if (docs == null) return false;
        int current = docs.docID();
        return (current < target ? docs.advance(target) : current) == target;
    }

    private void findRequired(Query query) throws IOException {
        if (remaining-- <= 0 || (title != null && exact != null && wordCount != null)) return;
        switch (query) {
            case BoostQuery boost -> findRequired(boost.getQuery());
            case ConstantScoreQuery constant -> findRequired(constant.getQuery());
            case TermQuery literal -> {
                if (title == null && literal.getTerm().field().equals("search_text")) title = literal.getTerm();
            }
            case BooleanQuery bool -> {
                if (exact == null) findTagUnion(bool);
                if (wordCount == null) wordCount = BookWordCountBound.from(bool);
                for (var clause : bool.clauses()) {
                    if (remaining-- <= 0) return;
                    if (clause.isRequired()) findRequired(clause.query());
                }
            }
            default -> { }
        }
    }

    private void findTagUnion(BooleanQuery query) throws IOException {
        var clauses = query.clauses();
        if (query.getMinimumNumberShouldMatch() < 1 || clauses.size() != 2
                || clauses.get(0).occur() != BooleanClause.Occur.SHOULD
                || clauses.get(1).occur() != BooleanClause.Occur.SHOULD) return;
        Term first = postingTerm(clauses.get(0).query(), 4);
        Term second = postingTerm(clauses.get(1).query(), 4);
        if (isExact(first) && isOverflow(second)) {
            exact = first;
            overflow = second;
        } else if (isExact(second) && isOverflow(first)) {
            exact = second;
            overflow = first;
        }
    }

    private static boolean isExact(Term term) {
        return term != null && term.field().equals("statements") && term.text().startsWith(KEYWORDS + "=");
    }

    private static boolean isOverflow(Term term) {
        return term != null && term.field().equals("relation_facet_overflow") && term.text().equals(KEYWORDS);
    }

    static Term postingTerm(Query query, int wrappers) throws IOException {
        if (wrappers == 0) return null;
        return switch (query) {
            case TermQuery term -> term.getTerm();
            case ConstantScoreQuery constant -> postingTerm(constant.getQuery(), wrappers - 1);
            case IndexOrDocValuesQuery indexed -> postingTerm(indexed.getIndexQuery(), wrappers - 1);
            case TermInSetQuery terms when terms.getTermsCount() == 1
                    && terms.getRewriteMethod() == MultiTermQuery.CONSTANT_SCORE_BLENDED_REWRITE ->
                new Term(terms.getField(), terms.getBytesRefIterator().next());
            default -> null;
        };
    }
}
