package rezics.search;

import java.io.IOException;
import org.apache.lucene.index.DocValuesType;
import org.apache.lucene.index.IndexOptions;
import org.apache.lucene.index.IndexReader;
import org.apache.lucene.index.LeafReader;
import org.apache.lucene.index.PostingsEnum;
import org.apache.lucene.index.SortedSetDocValues;
import org.apache.lucene.index.Term;
import org.apache.lucene.search.DocIdSetIterator;
import org.apache.lucene.util.BytesRef;

/** Test a positive keyword necessity only on documents in the bounded title stream. */
final class BookKeywordTitleBound {
    private BookKeywordTitleBound() { }

    static boolean within(IndexReader reader, Term title, Term exact, int exclusions,
                          BookTagPostingBound.TitleWork budget) throws IOException {
        if (exclusions <= 0) return true;
        Term complete = BookTagPostingBound.COMPLETE_KEYWORDS;
        for (var context : reader.leaves()) {
            var leaf = context.reader();
            var titles = leaf.postings(title, PostingsEnum.NONE);
            if (titles == null) continue;
            var coverage = keywordValues(leaf, complete.field());
            var statements = keywordValues(leaf, exact.field());
            if (coverage == null || statements == null) continue;
            var live = leaf.getLiveDocs();
            while (budget.canVisitTitle()) {
                int doc = titles.nextDoc();
                if (doc == DocIdSetIterator.NO_MORE_DOCS) break;
                if (!budget.visitTitle()) return false;
                if (live != null && !live.get(doc)) {
                    if (--exclusions == 0) return true;
                    continue;
                }
                // Missing document evidence cannot certify an exclusion.
                if (!coverage.advanceExact(doc) || !statements.advanceExact(doc)) continue;
                if (!budget.take(coverage.docValueCount())) return false;
                if (!contains(coverage, complete.bytes())) continue;
                if (!budget.take(statements.docValueCount())) return false;
                if (!contains(statements, exact.bytes()) && --exclusions == 0) return true;
            }
            if (!budget.canVisitTitle()) return false;
        }
        return false;
    }

    private static SortedSetDocValues keywordValues(LeafReader leaf, String field) throws IOException {
        var info = leaf.getFieldInfos().fieldInfo(field);
        // The installed keyword mapping writes the same term to DOCS postings and sorted-set doc values.
        if (info == null || info.getIndexOptions() != IndexOptions.DOCS
                || info.getDocValuesType() != DocValuesType.SORTED_SET) return null;
        return leaf.getSortedSetDocValues(field);
    }

    private static boolean contains(SortedSetDocValues values, BytesRef term) throws IOException {
        for (int i = 0, count = values.docValueCount(); i < count; i++) {
            int compared = values.lookupOrd(values.nextOrd()).compareTo(term);
            if (compared >= 0) return compared == 0;
        }
        return false;
    }
}
