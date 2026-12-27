package rezics.search;

import java.io.IOException;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import org.apache.lucene.store.AlreadyClosedException;
import org.opensearch.Version;
import org.opensearch.action.ActionRunnable;
import org.opensearch.action.OriginalIndices;
import org.opensearch.action.search.SearchRequest;
import org.opensearch.cluster.block.ClusterBlockLevel;
import org.opensearch.cluster.metadata.IndexMetadata;
import org.opensearch.cluster.routing.ShardRouting;
import org.opensearch.cluster.service.ClusterService;
import org.opensearch.common.inject.Inject;
import org.opensearch.common.unit.TimeValue;
import org.opensearch.core.common.io.stream.StreamInput;
import org.opensearch.core.index.shard.ShardId;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.core.xcontent.MediaTypeRegistry;
import org.opensearch.core.xcontent.XContentParser.Token;
import org.opensearch.index.engine.Engine;
import org.opensearch.index.shard.IndexShardState;
import org.opensearch.rest.BaseRestHandler;
import org.opensearch.rest.BytesRestResponse;
import org.opensearch.rest.RestRequest;
import org.opensearch.rest.RestResponse;
import org.opensearch.rest.action.RestResponseListener;
import org.opensearch.search.SearchService;
import org.opensearch.search.internal.AliasFilter;
import org.opensearch.search.internal.PitReaderContext;
import org.opensearch.search.internal.ShardSearchContextId;
import org.opensearch.search.internal.ShardSearchRequest;
import org.opensearch.threadpool.ThreadPool;
import org.opensearch.transport.client.node.NodeClient;

/** Compare one retained local Discovery PIT with a fresh external reader. SQL owns admission and final deletion. */
public final class DiscoveryPitLease extends BaseRestHandler {
    private static final Pattern INDEX = Pattern.compile("[a-z0-9][a-z0-9-]{0,47}discovery-g([1-9][0-9]{0,15})");
    private static final Pattern UUID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
    private static final int MAX_KEEP_ALIVE_MS = 300_000;
    private static final int MAX_PIT_CHARS = 4096;
    private record Services(SearchService search, ClusterService cluster) {}
    private record Target(ShardId shard, String node, ShardSearchContextId context) {}
    private volatile Services services;

    @Inject
    public void install(SearchService search, ClusterService cluster) {
        services = new Services(search, cluster);
    }

    @Override public String getName() {
        return "rezics_discovery_pit_lease";
    }

    @Override public List<Route> routes() {
        return List.of(new Route(RestRequest.Method.POST, "/_rezics_discovery_pit/{index}"));
    }

    @Override protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) throws IOException {
        String name = request.param("index", "");
        String uuid = request.param("index_uuid", "");
        String duration = request.param("keep_alive_ms", "");
        var index = INDEX.matcher(name);
        if (!index.matches() || Long.parseLong(index.group(1)) > 9_007_199_254_740_991L
            || !UUID.matcher(uuid).matches() || !duration.matches("[1-9][0-9]{0,5}")
            || !MediaTypeRegistry.JSON.equals(request.getMediaType()) || request.requiredContent().length() > MAX_PIT_CHARS + 128)
            throw invalid();
        int keepAlive = Integer.parseInt(duration);
        if (keepAlive > MAX_KEEP_ALIVE_MS) throw invalid();
        String id;
        try (var parser = request.contentParser()) {
            if (parser.nextToken() != Token.START_OBJECT || parser.nextToken() != Token.FIELD_NAME
                || !"pit_id".equals(parser.currentName()) || parser.nextToken() != Token.VALUE_STRING) throw invalid();
            id = parser.text();
            if (id.isEmpty() || id.length() > MAX_PIT_CHARS || parser.nextToken() != Token.END_OBJECT
                || parser.nextToken() != null) throw invalid();
        }
        return channel -> {
            var listener = new RestResponseListener<Boolean>(channel) {
                @Override public RestResponse buildResponse(Boolean same) throws IOException {
                    try (var body = channel.newBuilder()) {
                        body.startObject().field("same", same.booleanValue());
                        if (same) body.field("live_uuid", uuid).field("pit_id", id);
                        body.endObject();
                        return new BytesRestResponse(RestStatus.OK, body);
                    }
                }
            };
            client.threadPool().executor(ThreadPool.Names.SEARCH).execute(
                ActionRunnable.supply(listener, () -> probe(services, name, uuid, id, keepAlive)));
        };
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Invalid Discovery PIT lease request");
    }

    // Strict 3.10.1 SearchContextId wire subset. Bound the map counts before reading any member.
    // Only concrete local PITs are eligible. Never deserialize a supplied alias query.
    private static Target decode(String name, String uuid, String id) {
        try (var in = StreamInput.wrap(Base64.getUrlDecoder().decode(id))) {
            var version = in.readVersion();
            if (!Version.CURRENT.equals(version)) return null;
            in.setVersion(version);
            if (in.readVInt() != 1) return null;
            var shard = new ShardId(in);
            if (shard.id() != 0 || !name.equals(shard.getIndexName()) || !uuid.equals(shard.getIndex().getUUID()))
                return null;
            String node = in.readString();
            if (node.isEmpty() || in.readOptionalString() != null) return null;
            var context = new ShardSearchContextId(in);
            if (context.getId() <= 0 || context.getSessionId().isEmpty()) return null;
            int filters = in.readVInt();
            if (filters != 0 && (filters != 1 || !uuid.equals(in.readString()) || in.readVInt() != 0 || in.readBoolean()))
                return null;
            return in.available() == 0 ? new Target(shard, node, context) : null;
        } catch (IOException | IllegalArgumentException | IllegalStateException | NegativeArraySizeException malformed) {
            return null;
        }
    }

    private static boolean probe(Services services, String name, String uuid, String id, int keepAlive) {
        var target = decode(name, uuid, id);
        if (target == null || services == null) return false;
        // The native lookup uses only the numeric ID. Check the session and the full original PIT before use.
        var pit = services.search().getPitReaderContext(target.context());
        if (pit == null || !target.context().equals(pit.id()) || !id.equals(pit.getPitId()) || pit.getCreationTime() <= 0)
            return false;
        var shard = pit.indexShard();
        long term = shard.getOperationPrimaryTerm();
        if (!live(services, target, pit, term, keepAlive)) return false;
        var request = new SearchRequest(name).allowPartialSearchResults(false);
        pit.validate(new ShardSearchRequest(new OriginalIndices(request), request, target.shard(), 1, AliasFilter.EMPTY,
            1.0f, System.currentTimeMillis(), null, new String[0], target.context(), TimeValue.timeValueMillis(keepAlive)));
        if (!live(services, target, pit, term, keepAlive)) return false;
        try (var use = pit.markAsUsed(-1L);
             var held = pit.acquireSearcher("rezics_discovery_pit_held");
             var supplier = shard.acquireSearcherSupplier(Engine.SearcherScope.EXTERNAL);
             var fresh = supplier.acquireSearcher("rezics_discovery_pit_live")) {
            // A wrapper may delegate its cache key. Require the actual complete directory reader object.
            if (held.getDirectoryReader() != fresh.getDirectoryReader()
                || !live(services, target, pit, term, keepAlive)) return false;
            pit.tryUpdateKeepAlive(keepAlive);
        } catch (AlreadyClosedException closed) {
            return false;
        }
        // markAsUsed updates last access on release. A concurrent free can remove the native ID while in use.
        return pit.getKeepAlive() >= keepAlive && live(services, target, pit, term, keepAlive);
    }

    /** A retained Subject build keeps the original scoring reader across unrelated refreshes.
     * Only the signed handler can request this operation. SQL still owns renewal and retirement. */
    Optional<SubjectLiteralStep.Page> readSubject(SubjectLiteralStep step) throws IOException {
        var installed = services;
        var target = decode(step.index(), step.uuid(), step.pit());
        if (installed == null || target == null) throw SubjectLiteralStep.lost();
        var pit = installed.search().getPitReaderContext(target.context());
        if (pit == null || !target.context().equals(pit.id()) || !step.pit().equals(pit.getPitId())
                || pit.getCreationTime() <= 0) throw SubjectLiteralStep.lost();
        long term = pit.indexShard().getOperationPrimaryTerm();
        long keepAlive = pit.getKeepAlive();
        if (keepAlive <= 0 || !live(installed, target, pit, term, keepAlive, false)) throw SubjectLiteralStep.lost();
        var request = new SearchRequest(step.index()).allowPartialSearchResults(false);
        pit.validate(new ShardSearchRequest(new OriginalIndices(request), request, target.shard(), 1, AliasFilter.EMPTY,
            1.0f, System.currentTimeMillis(), null, new String[0], target.context(), TimeValue.timeValueMillis(keepAlive)));
        Optional<SubjectLiteralStep.Page> result;
        try (var use = pit.markAsUsed(-1L);
             var held = pit.acquireSearcher("rezics_subject_literal_step")) {
            if (!live(installed, target, pit, term, keepAlive, false)) throw SubjectLiteralStep.lost();
            result = step.read(pit.indexService(), held);
        }
        if (!live(installed, target, pit, term, keepAlive, false) || !step.pit().equals(pit.getPitId()))
            throw SubjectLiteralStep.lost();
        return result;
    }

    private static boolean live(Services services, Target target, PitReaderContext pit, long term, int keepAlive) {
        return live(services, target, pit, term, keepAlive, true);
    }

    private static boolean live(Services services, Target target, PitReaderContext pit, long term, long keepAlive,
                                boolean requireFresh) {
        var cluster = services.cluster();
        var state = cluster.state();
        var index = target.shard().getIndex();
        var name = index.getName();
        long max = Math.min(MAX_KEEP_ALIVE_MS, cluster.getClusterSettings().get(SearchService.MAX_PIT_KEEPALIVE_SETTING).millis());
        if (keepAlive > max || pit.getKeepAlive() > max || pit.isExpired() || pit.singleSession()
            || services.search().getPitReaderContext(target.context()) != pit
            || !state.nodes().isLocalNodeElectedClusterManager() || !target.node().equals(state.nodes().getLocalNodeId())
            || state.blocks().indexBlocked(ClusterBlockLevel.READ, name)
            || state.blocks().indexBlocked(ClusterBlockLevel.METADATA_READ, name)) return false;
        var metadata = state.metadata().index(index);
        var routes = state.routingTable().index(index);
        if (metadata == null || metadata.getState() != IndexMetadata.State.OPEN || metadata.getNumberOfShards() != 1
            || metadata.getNumberOfReplicas() != 0 || metadata.getNumberOfSearchOnlyReplicas() != 0
            || !"false".equals(metadata.getSettings().get("index.auto_expand_replicas", "false"))
            || !"false".equals(metadata.getSettings().get("index.auto_expand_search_replicas", "false"))
            || term <= 0 || metadata.primaryTerm(0) != term || routes == null || !index.equals(routes.getIndex())) return false;
        var copy = routes.shard(0);
        var shard = pit.indexShard();
        var service = services.search().getIndicesService().indexService(index);
        if (copy == null || copy.size() != 1 || service == null || service != pit.indexService()
            || service.getShardOrNull(0) != shard || !target.shard().equals(shard.shardId())
            || shard.state() != IndexShardState.STARTED || shard.getOperationPrimaryTerm() != term
            || shard.getPendingPrimaryTerm() != term || shard.indexSettings().getNumberOfShards() != 1
            || shard.indexSettings().getNumberOfReplicas() != 0
            || (requireFresh && shard.hasRefreshPending())) return false;
        var original = pit.getShardRouting();
        var current = shard.routingEntry();
        var primary = copy.primaryShard();
        return local(target, original) && local(target, current) && local(target, primary)
            && original.isSameAllocation(current) && current.isSameAllocation(primary);
    }

    private static boolean local(Target target, ShardRouting route) {
        return route != null && target.shard().equals(route.shardId()) && target.node().equals(route.currentNodeId())
            && route.primary() && route.started() && !route.relocating() && route.allocationId() != null;
    }
}
