package rezics.search;

import static rezics.search.RankGrantGate.refuse;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Collection;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.apache.lucene.index.DirectoryReader;
import org.apache.lucene.index.FilterDirectoryReader;
import org.apache.lucene.index.IndexReader;
import org.apache.lucene.index.StandardDirectoryReader;
import org.opensearch.Version;
import org.opensearch.action.search.SearchContextId;
import org.opensearch.action.search.SearchRequest;
import org.opensearch.action.search.SearchResponse;
import org.opensearch.action.search.SearchType;
import org.opensearch.cluster.metadata.IndexNameExpressionResolver;
import org.opensearch.cluster.node.DiscoveryNodes;
import org.opensearch.cluster.service.ClusterService;
import org.opensearch.common.lease.Releasables;
import org.opensearch.common.settings.ClusterSettings;
import org.opensearch.common.settings.IndexScopedSettings;
import org.opensearch.common.settings.Settings;
import org.opensearch.common.settings.SettingsFilter;
import org.opensearch.common.util.concurrent.ThreadContext;
import org.opensearch.common.xcontent.json.JsonXContent;
import org.opensearch.core.action.ActionListener;
import org.opensearch.core.common.bytes.BytesReference;
import org.opensearch.core.common.io.stream.NamedWriteableRegistry;
import org.opensearch.core.index.shard.ShardId;
import org.opensearch.core.rest.RestStatus;
import org.opensearch.core.transport.TransportResponse;
import org.opensearch.core.xcontent.DeprecationHandler;
import org.opensearch.core.xcontent.NamedXContentRegistry;
import org.opensearch.core.xcontent.ToXContent;
import org.opensearch.core.xcontent.XContentBuilder;
import org.opensearch.env.Environment;
import org.opensearch.env.NodeEnvironment;
import org.opensearch.index.IndexModule;
import org.opensearch.index.engine.Engine;
import org.opensearch.index.shard.IndexEventListener;
import org.opensearch.index.shard.IndexShard;
import org.opensearch.index.shard.SearchOperationListener;
import org.opensearch.plugins.ActionPlugin;
import org.opensearch.plugins.NetworkPlugin;
import org.opensearch.plugins.Plugin;
import org.opensearch.plugins.SearchPlugin;
import org.opensearch.repositories.RepositoriesService;
import org.opensearch.rest.BaseRestHandler;
import org.opensearch.rest.BytesRestResponse;
import org.opensearch.rest.RestChannel;
import org.opensearch.rest.RestController;
import org.opensearch.rest.RestHandler;
import org.opensearch.rest.RestRequest;
import org.opensearch.rest.action.RestStatusToXContentListener;
import org.opensearch.script.ScriptService;
import org.opensearch.search.builder.SearchSourceBuilder;
import org.opensearch.search.internal.PitReaderContext;
import org.opensearch.search.internal.ReaderContext;
import org.opensearch.search.internal.ShardSearchContextId;
import org.opensearch.search.internal.ShardSearchRequest;
import org.opensearch.threadpool.ThreadPool;
import org.opensearch.transport.client.Client;
import org.opensearch.transport.client.node.NodeClient;
import org.opensearch.transport.TransportChannel;
import org.opensearch.transport.TransportInterceptor;
import org.opensearch.transport.TransportRequest;
import org.opensearch.transport.TransportRequestHandler;
import org.opensearch.watcher.ResourceWatcherService;

/** Serves a bounded Book rank cohort and observes native search and reader retirement independently. */
public final class BookRankReceiver extends Plugin implements ActionPlugin, NetworkPlugin, SearchPlugin {
    private static final String PATH = "/_rezics_book_rank";
    private static final String OPAQUE = "X-Opaque-Id";
    private static final String SHARD = "indices:data/read/search[phase/query]";
    private static final Set<String> RANK_FIELDS = Set.of(
        "query", "highlight", "sort", "size", "track_total_hits", "terminate_after"
    );
    private static final String[] RANK_ROW_SOURCE_FIELDS = {
        "identity", "document_format", "owner", "kind", "id", "route", "partition", "source_position",
        "type", "security_revision"
    };
    private static final HexFormat HEX = HexFormat.of();
    private static final String BOOK_DOCUMENT_PREFIX = "discovery-v1:schema%3ABook:";
    private static final int MAX_WINNERS = 32;
    private static final int MAX_RANK_RESPONSE_BYTES = 128 * 1024;
    private static final int MAX_WINNER_SOURCE_BYTES = MAX_WINNERS * 64 * 1024;
    private static final Semaphore winnerCapacity = new Semaphore(4);
    private static final Map<String, WinnerRead> winnerReads = new ConcurrentHashMap<>();

    private final String boot = UUID.randomUUID().toString();
    private final byte[] requestKey = configuredKey("REZICS_BOOK_RANK_REQUEST_KEY");
    private final byte[] receiptKey = configuredKey("REZICS_BOOK_RANK_RECEIPT_KEY");
    private final boolean enabled = requestKey != null && receiptKey != null && !MessageDigest.isEqual(requestKey, receiptKey);
    private final RankGrantGate gate = new RankGrantGate();
    private final Map<ReaderContext, RankGrantGate.Lease> readers =
        java.util.Collections.synchronizedMap(new IdentityHashMap<>());
    private final Map<String, IndexShard> localPrimaries = new ConcurrentHashMap<>();
    private final Map<ShardSearchContextId, PitReader> pitReaders = new ConcurrentHashMap<>();
    private final Semaphore stockReaderCapacity = new Semaphore(8);
    private static final Map<IndexReader.CacheKey, String> readerStamps = new IdentityHashMap<>();
    private NamedWriteableRegistry writeables;
    private ThreadContext context;
    private RankReceiverLifetimeLock lifetime;

    private static byte[] configuredKey(String name) {
        String value = System.getenv(name);
        if (value == null || value.length() != 64) return null;
        try {
            return HEX.parseHex(value);
        } catch (IllegalArgumentException malformed) {
            return null;
        }
    }

    @Override
    public List<QuerySpec<?>> getQueries() {
        if (!enabled) return List.of();
        return List.of(new QuerySpec<>(RankGuardBuilder.NAME, RankGuardBuilder::new, RankGuardBuilder::parse),
            new QuerySpec<>(BookWinnerReadBuilder.NAME, BookWinnerReadBuilder::new, BookWinnerReadBuilder::parse));
    }

    @Override
    public Collection<Object> createComponents(
        Client client, ClusterService cluster, ThreadPool pool, ResourceWatcherService watcher,
        ScriptService scripts, NamedXContentRegistry xcontent, Environment environment, NodeEnvironment node,
        NamedWriteableRegistry writeables, IndexNameExpressionResolver resolver, Supplier<RepositoriesService> repositories
    ) {
        if (enabled) {
            context = pool.getThreadContext();
            this.writeables = writeables;
            if ("single-node".equals(environment.settings().get("discovery.type")))
                lifetime = RankReceiverLifetimeLock.configured(UUID.fromString(boot));
        }
        return List.of();
    }

    @Override
    public void onIndexModule(IndexModule module) {
        if (!enabled) return;
        module.addIndexEventListener(new IndexEventListener() {
            @Override public void afterIndexShardStarted(IndexShard shard) {
                if (shard.shardId().id() == 0) localPrimaries.put(shard.shardId().getIndex().getUUID(), shard);
            }
            @Override public void beforeIndexShardClosed(ShardId id, IndexShard shard, Settings settings) {
                if (shard != null) localPrimaries.remove(id.getIndex().getUUID(), shard);
            }
        });
        module.addSearchOperationListener(new SearchOperationListener() {
            @Override public void onNewReaderContext(ReaderContext reader) {
                var shard = reader.indexShard();
                var lease = gate.readerStarted(context.getHeader(OPAQUE), shard.shardId().getIndex().getUUID());
                if (lease == null) return;
                if (!qualified(shard)) {
                    gate.rootFinished(lease, false);
                    throw refuse("unqualified_copy_or_execution", RestStatus.CONFLICT);
                }
                readers.put(reader, lease);
            }
            @Override public void onFreeReaderContext(ReaderContext reader) {
                var lease = readers.remove(reader);
                if (lease != null) gate.readerFreed(lease);
            }
            @Override public void onNewPitContext(ReaderContext reader) {
                if (!(reader instanceof PitReaderContext pit) || !qualified(pit.indexShard())) return;
                // Native DFS and query phases use the same supplier for the lifetime of this PIT.
                try (var searcher = pit.acquireSearcher("rezics_book_stock_pit")) {
                    pitReaders.put(pit.id(), new PitReader(pit, readerIdentity(searcher.getDirectoryReader())));
                }
            }
            @Override public void onFreePitContext(ReaderContext reader) {
                pitReaders.remove(reader.id());
            }
        });
    }

    private static boolean qualified(IndexShard shard) {
        var settings = shard.indexSettings();
        var routing = shard.routingEntry();
        return settings.getNumberOfShards() == 1 && settings.getNumberOfReplicas() == 0
            && routing.primary() && routing.started() && !routing.relocating()
            && "none".equals(settings.getSettings().get("index.search.concurrent_segment_search.mode"));
    }

    static synchronized String capturedStamp(IndexReader.CacheHelper helper) {
        return readerStamps.get(helper.getKey());
    }

    private static synchronized String captureStamp(IndexReader.CacheHelper helper) {
        var key = helper.getKey();
        var current = readerStamps.get(key);
        if (current != null) return current;
        String stamp = UUID.randomUUID().toString();
        helper.addClosedListener(closed -> {
            synchronized (BookRankReceiver.class) { readerStamps.remove(closed); }
        });
        readerStamps.put(key, stamp);
        return stamp;
    }

    private record ReaderIdentity(String reader, String history) {}
    private record PitReader(PitReaderContext context, ReaderIdentity identity) {}

    private static ReaderIdentity readerIdentity(DirectoryReader reader) {
        var helper = reader.getReaderCacheHelper();
        if (helper == null || !(FilterDirectoryReader.unwrap(reader) instanceof StandardDirectoryReader nativeReader))
            throw refuse("unqualified_reader_history", RestStatus.CONFLICT);
        String history = nativeReader.getSegmentInfos().getUserData().get(Engine.HISTORY_UUID_KEY);
        if (history == null || !history.matches("[A-Za-z0-9_-]{1,128}"))
            throw refuse("unqualified_reader_history", RestStatus.CONFLICT);
        return new ReaderIdentity(captureStamp(helper), history);
    }

    private IndexShard readerShard(String name, String uuid) {
        var shard = localPrimaries.get(uuid);
        if (shard == null || !shard.shardId().getIndex().getName().equals(name) || !qualified(shard))
            throw refuse("unqualified_reader_capture", RestStatus.CONFLICT);
        return shard;
    }

    private ReaderIdentity currentReader(IndexShard shard) {
        try (var supplier = shard.acquireSearcherSupplier(Engine.SearcherScope.EXTERNAL);
             var searcher = supplier.acquireSearcher("rezics_book_rank_stamp")) {
            if (localPrimaries.get(shard.shardId().getIndex().getUUID()) != shard || !qualified(shard))
                throw refuse("unqualified_reader_capture", RestStatus.CONFLICT);
            return readerIdentity(searcher.getDirectoryReader());
        }
    }

    private Map<String, Object> readerClaims(String name, String uuid, ReaderIdentity identity) {
        return Map.of("boot", boot, "index", name, "index_uuid", uuid, "reader", identity.reader(),
            "history_uuid", identity.history());
    }

    private ReaderIdentity stockPitReader(IndexShard shard, String token) {
        var decoded = SearchContextId.decode(writeables, token);
        var node = decoded.shards().get(shard.shardId());
        if (decoded.shards().size() != 1 || node == null || node.getClusterAlias() != null
                || !node.getNode().equals(shard.routingEntry().currentNodeId()))
            throw refuse("unqualified_stock_pit_copy", RestStatus.CONFLICT);
        var captured = pitReaders.get(node.getSearchContextId());
        if (captured == null || captured.context().indexShard() != shard || !token.equals(captured.context().getPitId()))
            throw refuse("unproved_stock_pit", RestStatus.CONFLICT);
        return captured.identity();
    }

    @Override
    public List<TransportInterceptor> getTransportInterceptors(NamedWriteableRegistry registry, ThreadContext thread) {
        if (!enabled) return List.of();
        return List.of(new TransportInterceptor() {
            @Override public <T extends TransportRequest> TransportRequestHandler<T> interceptHandler(
                String action, String executor, boolean force, TransportRequestHandler<T> handler
            ) {
                if (!action.startsWith("indices:data/read/search[phase/")) return handler;
                return (request, channel, task) -> {
                    String ingress = thread.getHeader(OPAQUE);
                    if (ingress == null || !ingress.startsWith(RankGrantGate.INGRESS_PREFIX)) {
                        handler.messageReceived(request, channel, task);
                        return;
                    }
                    if (!action.equals(SHARD) || !(request instanceof ShardSearchRequest query)) {
                        throw refuse("unqualified_native_phase", RestStatus.CONFLICT);
                    }
                    var lease = gate.admitShard(ingress, query.shardId().getIndex().getUUID());
                    handler.messageReceived(request, new TerminalChannel(channel, lease), task);
                };
            }
        });
    }

    private final class TerminalChannel implements TransportChannel {
        private final TransportChannel delegate;
        private final RankGrantGate.Lease lease;

        TerminalChannel(TransportChannel delegate, RankGrantGate.Lease lease) {
            this.delegate = delegate;
            this.lease = lease;
        }

        @Override public String getProfileName() { return delegate.getProfileName(); }
        @Override public String getChannelType() { return delegate.getChannelType(); }
        @Override public Version getVersion() { return delegate.getVersion(); }
        @Override public boolean isCancelled() { return delegate.isCancelled(); }
        @Override public <T> Optional<T> get(String key, Class<T> type) { return delegate.get(key, type); }
        @Override public void sendResponseBatch(TransportResponse response) { delegate.sendResponseBatch(response); }
        @Override public void sendResponseBatch(TransportResponse response, boolean last) {
            delegate.sendResponseBatch(response, last);
        }
        @Override public void completeStream() { delegate.completeStream(); }
        @Override public void sendResponse(TransportResponse response) throws IOException {
            try { delegate.sendResponse(response); }
            finally { gate.shardFinished(lease); }
        }
        @Override public void sendResponse(Exception error) throws IOException {
            try { delegate.sendResponse(error); }
            finally { gate.shardFinished(lease); }
        }
    }

    @Override
    public List<RestHandler> getRestHandlers(
        Settings settings, RestController controller, ClusterSettings clusterSettings,
        IndexScopedSettings indexScopedSettings, SettingsFilter settingsFilter,
        IndexNameExpressionResolver resolver, Supplier<DiscoveryNodes> nodes
    ) {
        if (!enabled) return List.of();
        return List.of(new Control(), new Rank(), new Winners(), new StockReaders());
    }

    private final class StockReaders extends BaseRestHandler {
        @Override public String getName() { return "rezics_book_stock_readers"; }
        @Override public List<Route> routes() {
            return List.of(new Route(RestRequest.Method.POST, PATH + "/stock_pit_reader"),
                new Route(RestRequest.Method.POST, PATH + "/stock_current_reader"));
        }

        @Override
        protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) throws IOException {
            String kind = request.path().substring(PATH.length() + 1);
            var claims = envelope(request, kind).fields();
            String name = index(claims);
            String uuid = label(claims, "index_uuid");
            String nonce = canonicalUuid(claims.get("nonce"));
            if (kind.equals("stock_pit_reader")) {
                requireKeys(claims, "boot", "index", "index_uuid", "nonce", "pit");
                String pit = label(claims, "pit", 4096);
                return channel -> {
                    var identity = stockPitReader(readerShard(name, uuid), pit);
                    var captured = new java.util.HashMap<>(readerClaims(name, uuid, identity));
                    captured.put("nonce", nonce);
                    captured.put("pit_digest", HEX.formatHex(digest(pit)));
                    try (var body = JsonXContent.contentBuilder()) {
                        body.map(captured);
                        sendSigned(channel, "stock_pit_reader_receipt", body);
                    }
                };
            }
            requireKeys(claims, "boot", "index", "index_uuid", "nonce");
            return channel -> {
                var shard = readerShard(name, uuid);
                if (!stockReaderCapacity.tryAcquire()) throw refuse("stock_reader_busy", RestStatus.TOO_MANY_REQUESTS);
                var release = Releasables.releaseOnce(stockReaderCapacity::release);
                var listener = ActionListener.runAfter(ActionListener.<Boolean>wrap(ignored -> {
                    var captured = new java.util.HashMap<>(readerClaims(name, uuid, currentReader(shard)));
                    captured.put("nonce", nonce);
                    try (var body = JsonXContent.contentBuilder()) {
                        body.map(captured);
                        sendSigned(channel, "stock_current_reader_receipt", body);
                    }
                }, new RestStatusToXContentListener<SearchResponse>(channel)::onFailure), release::close);
                // Take the same pending-refresh gate as a new stock PIT before observing its external reader.
                try {
                    shard.awaitShardSearchActive(listener::onResponse);
                } catch (RuntimeException error) {
                    listener.onFailure(error);
                }
            };
        }
    }

    private static final class WinnerRead {
        final String indexUuid;
        final String expected;
        private String scored;

        WinnerRead(String indexUuid, String expected) {
            this.indexUuid = indexUuid;
            this.expected = expected;
        }

        synchronized void observe(String actual) {
            if ((expected != null && !expected.equals(actual)) || (scored != null && !scored.equals(actual)))
                throw refuse("winner_reader_changed", RestStatus.CONFLICT);
            scored = actual;
        }

        synchronized String reader() {
            if (scored == null) throw refuse("winner_reader_unproved", RestStatus.CONFLICT);
            return scored;
        }
    }

    static void recordWinnerRead(String id, String uuid, IndexReader.CacheHelper helper) {
        var read = winnerReads.get(id);
        if (read == null || helper == null || !read.indexUuid.equals(uuid))
            throw refuse("winner_reader_unproved", RestStatus.CONFLICT);
        read.observe(captureStamp(helper));
    }

    private final class Winners extends BaseRestHandler {
        @Override public String getName() { return "rezics_book_winner_read"; }
        @Override public List<Route> routes() { return List.of(new Route(RestRequest.Method.POST, PATH + "/read_winners")); }

        @Override
        protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) throws IOException {
            var claims = envelope(request, "read_winners").fields();
            requireKeys(claims, "boot", "index", "index_uuid", "nonce", "ids", "expected_reader");
            String name = index(claims);
            String uuid = label(claims, "index_uuid");
            String nonce = label(claims, "nonce");
            String expected = claims.get("expected_reader") == null ? null : canonicalUuid(claims.get("expected_reader"));
            if (!(claims.get("ids") instanceof List<?> values) || values.isEmpty() || values.size() > MAX_WINNERS)
                throw refuse("unbounded_winner_read", RestStatus.BAD_REQUEST);
            var ids = values.stream().map(BookRankReceiver::bookDocumentId).toList();
            if (new HashSet<>(ids).size() != ids.size()) throw refuse("duplicate_winner_id", RestStatus.BAD_REQUEST);
            return channel -> readWinners(client, channel, name, uuid, nonce, ids, expected);
        }
    }

    private void readWinners(NodeClient client, RestChannel channel, String name, String uuid,
                             String nonce, List<String> ids, String expected) {
        var shard = localPrimaries.get(uuid);
        if (shard == null || !shard.shardId().getIndex().getName().equals(name) || !qualified(shard))
            throw refuse("unqualified_winner_copy", RestStatus.CONFLICT);
        String id = UUID.randomUUID().toString();
        var read = new WinnerRead(uuid, expected);
        var query = new SearchRequest(name)
            .source(new SearchSourceBuilder().query(new BookWinnerReadBuilder(uuid, id, ids))
                .size(ids.size()).seqNoAndPrimaryTerm(true).version(true).trackTotalHits(false))
            .allowPartialSearchResults(false).requestCache(false).preference("_only_local");
        if (!winnerCapacity.tryAcquire()) throw refuse("winner_reader_busy", RestStatus.TOO_MANY_REQUESTS);
        winnerReads.put(id, read);
        Runnable finish = () -> {
            if (winnerReads.remove(id, read)) winnerCapacity.release();
        };
        var downstream = new RestStatusToXContentListener<SearchResponse>(channel);
        try {
            client.search(query, ActionListener.runAfter(ActionListener.wrap(result -> {
                String reader = read.reader();
                if (result.isTimedOut() || result.getTotalShards() != 1 || result.getSkippedShards() != 0
                        || result.getSuccessfulShards() != 1 || result.getFailedShards() != 0) {
                    throw refuse("winner_reader_incomplete", RestStatus.CONFLICT);
                }
                var remaining = new HashSet<>(ids);
                long size = 0;
                for (var hit : result.getHits().getHits()) {
                    if (!name.equals(hit.getIndex()) || !remaining.remove(hit.getId()) || hit.getSourceRef() == null
                            || hit.getSeqNo() < 0 || hit.getPrimaryTerm() < 1 || hit.getVersion() < 1) {
                        throw refuse("unqualified_winner_hit", RestStatus.CONFLICT);
                    }
                    size += hit.getSourceRef().length();
                }
                if (size > MAX_WINNER_SOURCE_BYTES) throw refuse("winner_source_too_large", RestStatus.REQUEST_ENTITY_TOO_LARGE);
                try (var body = JsonXContent.contentBuilder()) {
                    body.startObject().field("boot", boot).field("index", name).field("index_uuid", uuid)
                        .field("nonce", nonce).field("reader", reader).startObject("response");
                    result.innerToXContent(body, ToXContent.EMPTY_PARAMS);
                    body.endObject().endObject();
                    sendSigned(channel, "winner_readback", body);
                }
            }, downstream::onFailure), finish));
        } catch (RuntimeException error) {
            finish.run();
            downstream.onFailure(error);
        }
    }

    private final class Control extends BaseRestHandler {
        @Override public String getName() { return "rezics_book_rank_control"; }
        @Override public List<Route> routes() {
            return List.of(
                new Route(RestRequest.Method.GET, PATH + "/boot"),
                new Route(RestRequest.Method.POST, PATH + "/capture_reader"),
                new Route(RestRequest.Method.POST, PATH + "/activate_reserved"),
                new Route(RestRequest.Method.POST, PATH + "/fence_reserved"),
                new Route(RestRequest.Method.POST, PATH + "/fence_terminated")
            );
        }

        @Override
        protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) throws IOException {
            if (request.method() == RestRequest.Method.GET) return channel -> json(channel, Map.of("boot", boot));
            String kind = request.path().substring(PATH.length() + 1);
            var claims = envelope(request, kind).fields();
            if (kind.equals("capture_reader")) {
                requireKeys(claims, "boot", "index", "index_uuid", "nonce");
                var name = index(claims);
                var uuid = label(claims, "index_uuid");
                var nonce = label(claims, "nonce");
                return channel -> {
                    var captured = new java.util.HashMap<>(readerClaims(name, uuid, currentReader(readerShard(name, uuid))));
                    captured.put("nonce", nonce);
                    if (lifetime != null) captured.put("lifetime", lifetime.tenure().domain().wire());
                    try (var body = JsonXContent.contentBuilder()) {
                        body.map(captured);
                        sendSigned(channel, "reader_capture", body);
                    }
                };
            }
            String id = label(claims, "id");
            long epoch = positive(claims, "epoch");
            if (kind.equals("activate_reserved")) {
                requireKeys(claims, "boot", "id", "epoch", "index", "index_uuid", "allocation", "cut", "reader", "slots", "active", "expires");
                var grant = grant(claims, id, epoch);
                Runnable verify = () -> {
                    if (!grant.reader().equals(currentReader(readerShard(grant.index(), grant.indexUuid())).reader()))
                        throw refuse("scoring_reader_changed", RestStatus.CONFLICT);
                };
                return channel -> signedReply(channel, "activation_receipt", grant, null,
                    gate.activate(grant, System.currentTimeMillis(), verify));
            }
            if (kind.equals("fence_reserved")) {
                requireKeys(claims, "boot", "id", "epoch", "index", "index_uuid", "allocation", "cut", "reader", "slots", "active", "expires", "fence");
                var grant = grant(claims, id, epoch);
                var fence = label(claims, "fence");
                return channel -> signedReply(channel, "fence_receipt", grant, fence, gate.sealReserved(grant, fence));
            }
            if (kind.equals("fence_terminated")) {
                requireKeys(claims, "boot", "previous_boot", "id", "epoch", "index", "index_uuid", "allocation", "cut",
                    "reader", "slots", "active", "expires", "fence", "nonce", "capture_claims", "capture_mac");
                var grant = grant(claims, id, epoch);
                String oldBoot = canonicalUuid(claims.get("previous_boot"));
                String fence = canonicalUuid(claims.get("fence"));
                String nonce = canonicalUuid(claims.get("nonce"));
                String domain = terminatedPredecessor(claims, oldBoot, grant);
                return channel -> {
                    try (var body = JsonXContent.contentBuilder()) {
                        grantReceipt(body, oldBoot, grant, fence)
                            .field("successor_boot", boot).field("lifetime", domain).field("nonce", nonce)
                            .field("mode", "drained").field("active", 0).field("readers", 0)
                            .field("waiting", 0).field("uncertain", 0).endObject();
                        sendSigned(channel, "termination_receipt", body);
                    }
                };
            }
            throw refuse("unknown_operation", RestStatus.BAD_REQUEST);
        }
    }

    private String terminatedPredecessor(Map<String, Object> request, String oldBoot, RankGrantGate.Grant grant)
            throws IOException {
        if (lifetime == null) throw refuse("unproved_receiver_termination", RestStatus.CONFLICT);
        String capture = label(request, "capture_claims", 8192);
        byte[] mac;
        try { mac = HEX.parseHex(label(request, "capture_mac", 64)); }
        catch (IllegalArgumentException error) { throw refuse("invalid_capture_receipt", RestStatus.FORBIDDEN); }
        if (!MessageDigest.isEqual(mac, signature(receiptKey, "reader_capture\n" + capture)))
            throw refuse("invalid_capture_receipt", RestStatus.FORBIDDEN);
        var old = map(capture);
        requireKeys(old, "boot", "index", "index_uuid", "reader", "history_uuid", "nonce", "lifetime");
        String domain = label(old, "lifetime");
        if (!oldBoot.equals(old.get("boot")) || !grant.index().equals(old.get("index"))
                || !grant.indexUuid().equals(old.get("index_uuid")) || !grant.reader().equals(old.get("reader"))
                || !lifetime.excludes(new RankReceiverLifetimeLock.Tenure(
                    RankReceiverLifetimeLock.Domain.parse(domain), UUID.fromString(oldBoot))))
            throw refuse("unproved_receiver_termination", RestStatus.CONFLICT);
        return domain;
    }

    private final class Rank extends BaseRestHandler {
        @Override public String getName() { return "rezics_book_rank_signed"; }
        @Override public List<Route> routes() { return List.of(new Route(RestRequest.Method.POST, PATH + "/search_signed")); }

        @Override
        protected RestChannelConsumer prepareRequest(RestRequest request, NodeClient client) throws IOException {
            var authenticated = envelope(request, "search_signed");
            var permit = authenticated.fields();
            requireKeys(permit, "boot", "id", "epoch", "attempt", "index", "expires", "digest", "payload");
            String requestDigest = HEX.formatHex(digest(authenticated.claims()));
            String id = label(permit, "id");
            long epoch = positive(permit, "epoch");
            String attempt = canonicalUuid(permit.get("attempt"));
            long expires = positive(permit, "expires");
            String index = index(permit);
            String raw = label(permit, "payload", 60_000);
            if (!HEX.formatHex(digest(raw)).equals(label(permit, "digest"))) {
                throw refuse("rank_body_mismatch", RestStatus.FORBIDDEN);
            }
            Map<String, Object> fields = map(raw);
            if (!RANK_FIELDS.containsAll(fields.keySet())) throw refuse("unadmitted_rank_field", RestStatus.BAD_REQUEST);
            int size = bounded(fields, "size", 1, 33);
            bounded(fields, "terminate_after", 1, size);
            bounded(fields, "track_total_hits", 1, size + 1);
            if (!(fields.get("query") instanceof Map<?, ?> wrapper) || wrapper.size() != 1
                    || !(wrapper.get(RankGuardBuilder.NAME) instanceof Map<?, ?> guarded)
                    || !guarded.keySet().equals(Set.of("rank", "limit", "index_uuid", "reader"))
                    || !(guarded.get("rank") instanceof Map<?, ?> rank)
                    || !(guarded.get("limit") instanceof Integer limit)
                    || !(guarded.get("index_uuid") instanceof String indexUuid)
                    || !(guarded.get("reader") instanceof String reader)) {
                throw refuse("guard_required", RestStatus.BAD_REQUEST);
            }
            // Parse the inner DSL with the ordinary registry. Only this authenticated root can construct a guard.
            fields.put("query", rank);
            SearchSourceBuilder source;
            try (var body = JsonXContent.contentBuilder()) {
                body.map(fields);
                try (var parser = JsonXContent.jsonXContent.createParser(
                    request.getXContentRegistry(), DeprecationHandler.THROW_UNSUPPORTED_OPERATION,
                    BytesReference.bytes(body).streamInput()
                )) {
                    source = SearchSourceBuilder.fromXContent(parser);
                }
            }
            RankGuardBuilder.checkInput(source.query(), limit, indexUuid, reader);
            // Each ranked hit carries the exact row anchors used by current disclosure.
            source.fetchSource(RANK_ROW_SOURCE_FIELDS, null);
            return channel -> {
                var shard = localPrimaries.get(indexUuid);
                if (shard == null || !shard.shardId().getIndex().getName().equals(index) || !qualified(shard))
                    throw refuse("unqualified_live_reader", RestStatus.CONFLICT);
                RankGrantGate.Lease lease;
                try {
                    lease = gate.admit(id, epoch, attempt, expires, index, indexUuid, reader, System.currentTimeMillis());
                } catch (RankGrantGate.GrantChanged error) {
                    sendRankRefusal(channel, requestDigest, "rank_grant_changed_receipt", RestStatus.CONFLICT);
                    return;
                }
                if (lease == null) {
                    sendRankRefusal(channel, requestDigest, "rank_capacity_receipt", RestStatus.TOO_MANY_REQUESTS);
                    return;
                }
                var downstream = new RestStatusToXContentListener<SearchResponse>(channel);
                var listener = ActionListener.<SearchResponse>wrap(
                    result -> {
                        RankGuardBuilder.closeBoundary(lease.ingress);
                        boolean known = result.getTotalShards() == 1 && result.getSkippedShards() == 0
                            && result.getSuccessfulShards() == 1 && result.getFailedShards() == 0
                            && !result.isTimedOut();
                        boolean confirmed = gate.rootFinished(lease, known);
                        if (!confirmed || result.status() != RestStatus.OK || Boolean.TRUE.equals(result.isTerminatedEarly()))
                            throw refuse("rank_response_incomplete", RestStatus.CONFLICT);
                        sendSignedRank(channel, requestDigest, result);
                    },
                    error -> {
                        gate.rootFinished(lease, false);
                        var refusal = RankGuardBuilder.closeBoundary(lease.ingress);
                        if (refusal == null) {
                            downstream.onFailure(error);
                            return;
                        }
                        try {
                            String kind = refusal == RankGuardBuilder.Refusal.READER
                                ? "rank_reader_refusal_receipt" : "rank_window_receipt";
                            sendRankRefusal(channel, requestDigest, kind, RestStatus.CONFLICT);
                        } catch (IOException sendFailure) {
                            downstream.onFailure(sendFailure);
                        }
                    }
                );
                try (var ignored = context.stashContext()) {
                    RankGuardBuilder.openBoundary(lease.ingress);
                    source.query(new RankGuardBuilder(source.query(), limit, indexUuid, reader, lease.ingress));
                    var query = new SearchRequest(index).source(source).allowPartialSearchResults(false)
                        .requestCache(false).searchType(SearchType.DFS_QUERY_THEN_FETCH).preference("_only_local");
                    context.putHeader(OPAQUE, lease.ingress);
                    client.search(query, listener);
                } catch (RuntimeException error) {
                    listener.onFailure(error);
                }
            };
        }
    }

    private void sendRankRefusal(RestChannel channel, String requestDigest, String kind, RestStatus status)
            throws IOException {
        try (var body = JsonXContent.contentBuilder()) {
            body.startObject().field("request", requestDigest).endObject();
            sendSigned(channel, kind, body, status);
        }
    }

    private record AuthenticatedEnvelope(String claims, Map<String, Object> fields) {}

    private AuthenticatedEnvelope envelope(RestRequest request, String kind) throws IOException {
        if (request.requiredContent().length() > 125_000) throw refuse("oversize_envelope", RestStatus.BAD_REQUEST);
        Map<String, Object> outer;
        try (var input = request.contentParser()) { outer = input.map(); }
        requireKeys(outer, "claims", "mac");
        String claims = label(outer, "claims", 120_000);
        if (kind.equals("search_signed") && !StandardCharsets.UTF_8.newEncoder().canEncode(claims))
            throw refuse("invalid_claims_encoding", RestStatus.BAD_REQUEST);
        byte[] provided;
        try { provided = HEX.parseHex(label(outer, "mac", 64)); }
        catch (IllegalArgumentException error) { throw refuse("invalid_signature", RestStatus.FORBIDDEN); }
        if (!MessageDigest.isEqual(provided, signature(requestKey, kind + "\n" + claims))) {
            throw refuse("invalid_signature", RestStatus.FORBIDDEN);
        }
        Map<String, Object> verified = map(claims);
        if (!boot.equals(label(verified, "boot"))) throw refuse("wrong_receiver_boot", RestStatus.CONFLICT);
        return new AuthenticatedEnvelope(claims, verified);
    }

    private static Map<String, Object> map(String json) throws IOException {
        try (var parser = JsonXContent.jsonXContent.createParser(
            NamedXContentRegistry.EMPTY, DeprecationHandler.THROW_UNSUPPORTED_OPERATION, json
        )) {
            return parser.mapOrdered();
        }
    }
    private static Mac hmac(byte[] key) {
        try {
            Mac hmac = Mac.getInstance("HmacSHA256");
            hmac.init(new SecretKeySpec(key, "HmacSHA256"));
            return hmac;
        } catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
    }
    private static byte[] signature(byte[] key, String text) {
        return hmac(key).doFinal(text.getBytes(StandardCharsets.UTF_8));
    }
    private static byte[] digest(String text) {
        try { return MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)); }
        catch (GeneralSecurityException e) { throw new IllegalStateException(e); }
    }
    private static String index(Map<String, Object> value) {
        String name = label(value, "index");
        if (!name.matches("[a-z0-9][a-z0-9-]{0,124}-discovery-g[1-9][0-9]{0,14}"))
            throw refuse("concrete_index_required", RestStatus.BAD_REQUEST);
        return name;
    }
    private static String bookDocumentId(Object value) {
        if (!(value instanceof String id) || !id.startsWith(BOOK_DOCUMENT_PREFIX))
            throw refuse("malformed_winner_identity", RestStatus.BAD_REQUEST);
        canonicalUuid(id.substring(BOOK_DOCUMENT_PREFIX.length()));
        return id;
    }
    private static String canonicalUuid(Object value) {
        if (value instanceof String s && s.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")) return s;
        throw refuse("malformed_uuid", RestStatus.BAD_REQUEST);
    }
    private static String label(Map<String, Object> value, String field) { return label(value, field, 160); }
    private static String label(Map<String, Object> value, String field, int max) {
        if (!(value.get(field) instanceof String s) || s.isEmpty() || s.length() > max)
            throw refuse("malformed_claim", RestStatus.BAD_REQUEST);
        return s;
    }
    private static long integer(Map<String, Object> value, String field) {
        Object item = value.get(field);
        if (!(item instanceof Integer || item instanceof Long)) throw refuse("malformed_integer", RestStatus.BAD_REQUEST);
        return ((Number) item).longValue();
    }
    private static long positive(Map<String, Object> value, String field) {
        long v = integer(value, field);
        if (v <= 0) throw refuse("malformed_positive", RestStatus.BAD_REQUEST);
        return v;
    }
    private static int bounded(Map<String, Object> value, String field, int min, int max) {
        long v = integer(value, field);
        if (v < min || v > max) throw refuse("outside_bound", RestStatus.BAD_REQUEST);
        return (int) v;
    }
    private static void requireKeys(Map<String, Object> value, String... keys) {
        if (!value.keySet().equals(Set.of(keys))) throw refuse("malformed_fields", RestStatus.BAD_REQUEST);
    }
    private static RankGrantGate.Grant grant(Map<String, Object> claims, String id, long epoch) {
        return new RankGrantGate.Grant(id, epoch, index(claims), label(claims, "index_uuid"),
            label(claims, "allocation"), label(claims, "cut"), label(claims, "reader"), bounded(claims, "slots", 1, 64),
            bounded(claims, "active", 1, 4), positive(claims, "expires"));
    }
    private static final class RankResponseBuffer extends ByteArrayOutputStream {
        private void checkSize(int additional) {
            if (additional > MAX_RANK_RESPONSE_BYTES - count)
                throw refuse("rank_response_too_large", RestStatus.REQUEST_ENTITY_TOO_LARGE);
        }

        @Override public void write(int value) {
            checkSize(1);
            super.write(value);
        }

        @Override public void write(byte[] bytes, int offset, int length) {
            checkSize(length);
            super.write(bytes, offset, length);
        }
    }

    private void sendSignedRank(RestChannel channel, String requestDigest, SearchResponse result) throws IOException {
        var output = new RankResponseBuffer();
        try (var json = new XContentBuilder(JsonXContent.jsonXContent, output)) {
            result.toXContent(json, ToXContent.EMPTY_PARAMS);
        }
        byte[] body = output.toByteArray();
        var mac = hmac(receiptKey);
        mac.update(("rezics-book-rank-response-v1\n" + requestDigest + "\n200\n").getBytes(StandardCharsets.UTF_8));
        var response = new BytesRestResponse(RestStatus.OK, "application/json", body);
        response.addHeader("x-rezics-book-rank-receipt", HEX.formatHex(mac.doFinal(body)));
        channel.sendResponse(response);
    }

    private static XContentBuilder grantReceipt(XContentBuilder body, String ownerBoot, RankGrantGate.Grant grant, String fence)
            throws IOException {
        return body.startObject().field("boot", ownerBoot).field("id", grant.id()).field("epoch", grant.epoch())
            .field("index", grant.index()).field("index_uuid", grant.indexUuid()).field("allocation", grant.allocation())
            .field("cut", grant.cut()).field("reader", grant.reader()).field("slots", grant.slots()).field("limit", grant.activeLimit())
            .field("expires", grant.expires()).field("fence", fence);
    }

    private void signedReply(RestChannel channel, String kind, RankGrantGate.Grant grant, String fence, RankGrantGate.State state)
            throws IOException {
        try (var body = JsonXContent.contentBuilder()) {
            grantReceipt(body, boot, grant, fence).field("mode", state.mode())
                .field("spent", state.spent()).field("active", state.active()).field("readers", state.readers())
                .field("waiting", state.waiting()).field("uncertain", state.uncertain()).endObject();
            sendSigned(channel, kind, body);
        }
    }
    private void sendSigned(RestChannel channel, String kind, XContentBuilder body) throws IOException {
        sendSigned(channel, kind, body, RestStatus.OK);
    }
    private void sendSigned(RestChannel channel, String kind, XContentBuilder body, RestStatus status) throws IOException {
        String claims = BytesReference.bytes(body).utf8ToString();
        try (var envelope = JsonXContent.contentBuilder()) {
            envelope.startObject().field("claims", claims)
                .field("mac", HEX.formatHex(signature(receiptKey, kind + "\n" + claims))).endObject();
            channel.sendResponse(new BytesRestResponse(status, envelope));
        }
    }
    private static void json(RestChannel channel, Map<String, Object> value) throws IOException {
        try (var body = JsonXContent.contentBuilder()) {
            body.map(value);
            channel.sendResponse(new BytesRestResponse(RestStatus.OK, body));
        }
    }
}
