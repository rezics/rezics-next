package rezics.search;

import java.io.IOException;
import java.util.List;
import java.util.Objects;
import org.apache.lucene.search.IndexSearcher;
import org.apache.lucene.search.Query;
import org.apache.lucene.search.QueryVisitor;
import org.opensearch.core.common.io.stream.StreamInput;
import org.opensearch.core.common.io.stream.StreamOutput;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.core.xcontent.XContentBuilder;
import org.opensearch.core.xcontent.XContentParser;
import org.opensearch.index.query.AbstractQueryBuilder;
import org.opensearch.index.query.IdsQueryBuilder;
import org.opensearch.index.query.QueryShardContext;

final class BookWinnerReadBuilder extends AbstractQueryBuilder<BookWinnerReadBuilder> {
    static final String NAME = "rezics_book_winner_read";
    private final String indexUuid;
    private final String read;
    private final List<String> ids;

    BookWinnerReadBuilder(String indexUuid, String read, List<String> ids) {
        this.indexUuid = indexUuid;
        this.read = read;
        this.ids = List.copyOf(ids);
    }

    BookWinnerReadBuilder(StreamInput in) throws IOException {
        super(in);
        indexUuid = in.readString();
        read = in.readString();
        ids = List.copyOf(in.readStringList());
    }

    static BookWinnerReadBuilder parse(XContentParser ignored) {
        throw RankGrantGate.refuse("publisher_readback_required", RestStatus.FORBIDDEN);
    }

    @Override protected void doWriteTo(StreamOutput out) throws IOException {
        out.writeString(indexUuid);
        out.writeString(read);
        out.writeStringCollection(ids);
    }

    @Override protected void doXContent(XContentBuilder builder, Params params) throws IOException {
        builder.startObject(NAME).field("index_uuid", indexUuid).field("read", read).array("ids", ids.toArray()).endObject();
    }

    @Override protected Query doToQuery(QueryShardContext context) throws IOException {
        if (!context.index().getUUID().equals(indexUuid) || context.getIndexSettings().getNumberOfShards() != 1
                || context.getIndexSettings().getNumberOfReplicas() != 0) {
            throw RankGrantGate.refuse("unqualified_winner_copy", RestStatus.CONFLICT);
        }
        var query = new IdsQueryBuilder().addIds(ids.toArray(String[]::new)).toQuery(context);
        return new WinnerQuery(query, indexUuid, read);
    }

    @Override public String getWriteableName() { return NAME; }

    @Override protected boolean doEquals(BookWinnerReadBuilder other) {
        return indexUuid.equals(other.indexUuid) && read.equals(other.read) && ids.equals(other.ids);
    }

    @Override protected int doHashCode() { return Objects.hash(indexUuid, read, ids); }

    private static final class WinnerQuery extends Query {
        private final Query query;
        private final String indexUuid;
        private final String read;

        WinnerQuery(Query query, String indexUuid, String read) {
            this.query = query;
            this.indexUuid = indexUuid;
            this.read = read;
        }

        @Override public Query rewrite(IndexSearcher searcher) {
            BookRankReceiver.recordWinnerRead(read, indexUuid, searcher.getIndexReader().getReaderCacheHelper());
            return query;
        }

        @Override public void visit(QueryVisitor visitor) { query.visit(visitor); }
        @Override public String toString(String field) { return NAME; }
        @Override public int hashCode() { return Objects.hash(classHash(), query, indexUuid, read); }
        @Override public boolean equals(Object other) {
            if (!sameClassAs(other)) return false;
            WinnerQuery winner = (WinnerQuery) other;
            return query.equals(winner.query) && indexUuid.equals(winner.indexUuid) && read.equals(winner.read);
        }
    }
}
