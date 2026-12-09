package rezics.search;

import java.util.List;
import java.util.regex.Pattern;
import org.opensearch.OpenSearchStatusException;
import org.opensearch.action.search.CreatePitRequest;
import org.opensearch.action.search.CreatePitResponse;
import org.opensearch.action.search.DeletePitAction;
import org.opensearch.action.search.DeletePitRequest;
import org.opensearch.action.search.SearchContextId;
import org.opensearch.action.search.SearchTransportService;
import org.opensearch.action.search.TransportCreatePitAction.CreateReaderContextRequest;
import org.opensearch.common.unit.TimeValue;
import org.opensearch.common.util.concurrent.ThreadContext;
import org.opensearch.core.action.ActionListener;
import org.opensearch.core.common.io.stream.NamedWriteableRegistry;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.rest.BaseRestHandler;
import org.opensearch.rest.RestRequest;
import org.opensearch.rest.action.RestStatusToXContentListener;
import org.opensearch.transport.TransportInterceptor;
import org.opensearch.transport.TransportRequest;
import org.opensearch.transport.TransportRequestHandler;
import org.opensearch.transport.client.node.NodeClient;

/** Opens the stock native PIT only for the expected Discovery index on every serving shard. */
final class BoundBookPit extends BaseRestHandler {
    private static final String EXPECTED_INDEX = "rezics.book_pit.expected_index";
    private static final Pattern INDEX = Pattern.compile("(?:[a-z0-9][a-z0-9_-]{0,220})?discovery-g[1-9][0-9]{0,14}");
    private static final Pattern UUID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
    private final NamedWriteableRegistry registry;

    BoundBookPit(NamedWriteableRegistry registry) {
        this.registry = registry;
    }

    @Override public String getName() {
        return "rezics_book_bound_pit";
    }

    @Override public List<Route> routes() {
        return List.of(new Route(RestRequest.Method.POST, "/_rezics_book_pit/{index}"));
    }

    static TransportInterceptor guard(ThreadContext thread) {
        return new TransportInterceptor() {
            @Override public <T extends TransportRequest> TransportRequestHandler<T> interceptHandler(
                String action, String executor, boolean force, TransportRequestHandler<T> handler
            ) {
                if (!SearchTransportService.CREATE_READER_CONTEXT_ACTION_NAME.equals(action)) return handler;
                return (request, channel, task) -> {
                    String expected = thread.getHeader(EXPECTED_INDEX);
                    if (expected != null && (!(request instanceof CreateReaderContextRequest create)
                        || !expected.equals(create.getShardId().getIndexName() + " " + create.getShardId().getIndex().getUUID()))) {
                        throw changed();
                    }
                    handler.messageReceived(request, channel, task);
                };
            }
        };
    }

    @Override protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) {
        String name = request.param("index");
        String uuid = request.param("index_uuid", "");
        int keepAlive = request.paramAsInt("keep_alive_ms", 0);
        if (name == null || !INDEX.matcher(name).matches() || !UUID.matcher(uuid).matches() || keepAlive < 1 || keepAlive > 300_000)
            throw new IllegalArgumentException("Invalid bound Book PIT request");
        var open = new CreatePitRequest(TimeValue.timeValueMillis(keepAlive), false, name);
        return channel -> {
            var response = new RestStatusToXContentListener<CreatePitResponse>(channel);
            var thread = client.threadPool().getThreadContext();
            try (var ignored = thread.newStoredContext(false)) {
                thread.putHeader(EXPECTED_INDEX, name + " " + uuid);
                client.createPit(open, ActionListener.wrap(pit -> {
                    if (matches(pit, name, uuid)) {
                        response.onResponse(pit);
                        return;
                    }
                    // Only the exact locator returned to this failed operation can be removed.
                    client.execute(DeletePitAction.INSTANCE, new DeletePitRequest(pit.getId()),
                        ActionListener.wrap(deleted -> response.onFailure(changed()), response::onFailure));
                }, response::onFailure));
            }
        };
    }

    private boolean matches(CreatePitResponse response, String name, String uuid) {
        try {
            var shards = SearchContextId.decode(registry, response.getId()).shards();
            return response.getTotalShards() > 0 && response.getTotalShards() == shards.size()
                && response.getSuccessfulShards() == shards.size() && response.getSkippedShards() == 0
                && response.getFailedShards() == 0 && shards.entrySet().stream().allMatch(entry ->
                    entry.getValue().getClusterAlias() == null && name.equals(entry.getKey().getIndexName())
                    && uuid.equals(entry.getKey().getIndex().getUUID()));
        } catch (IllegalArgumentException malformed) {
            return false;
        }
    }

    private static OpenSearchStatusException changed() {
        return new OpenSearchStatusException("Bound Book PIT index changed", RestStatus.CONFLICT);
    }
}
