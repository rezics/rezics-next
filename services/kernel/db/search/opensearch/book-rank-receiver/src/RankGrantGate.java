package rezics.search;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.opensearch.OpenSearchStatusException;
import org.opensearch.core.rest.RestStatus;

final class RankGrantGate {
    record Grant(String id, long epoch, String index, String indexUuid, String allocation, String cut, String reader,
                 int slots, int activeLimit, long expires) {}
    record State(String mode, int spent, int active, int readers, int waiting, int uncertain) {}
    private record RetiredGrant(Grant grant, Set<String> spent) {}

    static final class GrantChanged extends RuntimeException {}

    static final String INGRESS_PREFIX = "rezics-book-rank-";

    static final class Lease {
        final Grant grant;
        final String ingress = INGRESS_PREFIX + UUID.randomUUID();
        boolean childSeen;
        boolean childDone;
        boolean childRejected;
        boolean readerSeen;
        boolean readerOpen;
        boolean rootDone;
        boolean uncertain;

        Lease(Grant grant) {
            this.grant = grant;
        }
    }

    private Grant grant;
    private RetiredGrant retired;
    private String fence;
    private boolean sealed = true;
    private final Set<String> spent = new HashSet<>();
    private final Map<String, Lease> active = new HashMap<>();

    private State snapshot() {
        long readers = active.values().stream().filter(lease -> lease.readerOpen).count();
        long uncertain = active.values().stream().filter(lease -> lease.uncertain).count();
        return new State(sealed ? (active.isEmpty() ? "drained" : "pending") : "active",
            spent.size(), active.size(), (int) readers, 0, (int) uncertain);
    }

    synchronized State activate(Grant next, long now, Runnable verifyScorer) {
        if (next.equals(grant)) {
            if (!sealed) verifyScorer.run();
            return snapshot();
        }
        if ((grant != null && next.epoch() <= grant.epoch()) || !sealed || !active.isEmpty()) {
            throw refuse("old_epoch_or_not_drained", RestStatus.CONFLICT);
        }
        if (next.expires() <= now || next.expires() - now > 90_000) {
            throw refuse("invalid_grant_expiry", RestStatus.BAD_REQUEST);
        }
        verifyScorer.run();
        replace(next);
        sealed = false;
        return snapshot();
    }

    synchronized State sealReserved(Grant expected, String operation) {
        if (!expected.equals(grant)) {
            if ((grant != null && expected.epoch() <= grant.epoch()) || !sealed || !active.isEmpty()) {
                throw refuse("old_epoch_or_not_drained", RestStatus.CONFLICT);
            }
            // The issuer may already have sent activation. Remember the unopened grant.
            replace(expected);
        }
        if (fence != null && !fence.equals(operation)) {
            throw refuse("wrong_fence_operation", RestStatus.CONFLICT);
        }
        fence = operation;
        sealed = true;
        return snapshot();
    }

    synchronized Lease admit(String id, long epoch, String attempt, long expires, String index,
                             String indexUuid, String reader, long now) {
        if (retired != null && epoch == retired.grant().epoch() && id.equals(retired.grant().id())) {
            validatePermit(retired.grant(), retired.spent(), attempt, expires, index, indexUuid, reader, now);
            throw new GrantChanged();
        }
        own(id, epoch);
        validatePermit(grant, spent, attempt, expires, index, indexUuid, reader, now);
        if (sealed) throw new GrantChanged();
        if (spent.size() >= grant.slots()) return null;
        spent.add(attempt);
        // An attempt refused at the concurrency limit still owns this charge.
        if (active.size() >= grant.activeLimit()) return null;
        Lease lease = new Lease(grant);
        active.put(lease.ingress, lease);
        return lease;
    }

    private static void validatePermit(Grant grant, Set<String> spent, String attempt, long expires, String index,
                                       String indexUuid, String reader, long now) {
        if (!grant.index().equals(index) || !grant.indexUuid().equals(indexUuid)) {
            throw refuse("wrong_physical_target", RestStatus.CONFLICT);
        }
        if (!grant.reader().equals(reader)) throw refuse("wrong_reader_grant", RestStatus.CONFLICT);
        if (expires <= now || expires > grant.expires() || expires - now > 15_000) {
            throw refuse("expired_permit", RestStatus.CONFLICT);
        }
        if (spent.contains(attempt)) {
            throw refuse("spent_or_outside_grant", RestStatus.TOO_MANY_REQUESTS);
        }
    }

    private void replace(Grant next) {
        // Retain just the drained predecessor so a delayed permit and a replay stay distinct.
        retired = grant == null ? null : new RetiredGrant(grant, Set.copyOf(spent));
        grant = next;
        fence = null;
        spent.clear();
    }

    synchronized Lease admitShard(String ingress, String uuid) {
        Lease lease = active.get(ingress);
        if (lease == null || lease.childSeen || !lease.grant.indexUuid().equals(uuid)) {
            throw refuse("unbound_shard_attempt", RestStatus.CONFLICT);
        }
        if (sealed) {
            lease.childRejected = true;
            throw refuse("shard_gate_closed", RestStatus.CONFLICT);
        }
        lease.childSeen = true;
        return lease;
    }

    synchronized void shardFinished(Lease lease) {
        lease.childDone = true;
        retire(lease);
    }

    synchronized Lease readerStarted(String ingress, String uuid) {
        Lease lease = active.get(ingress);
        if (lease == null) return null;
        if (!lease.childSeen || lease.readerSeen || !lease.grant.indexUuid().equals(uuid)) {
            unproved(lease);
            throw refuse("unbound_reader", RestStatus.CONFLICT);
        }
        lease.readerSeen = true;
        lease.readerOpen = true;
        return lease;
    }

    synchronized void readerFreed(Lease lease) {
        lease.readerOpen = false;
        retire(lease);
    }

    synchronized boolean rootFinished(Lease lease, boolean nativeSuccess) {
        if (lease.rootDone) return false;
        lease.rootDone = true;
        if ((nativeSuccess && !lease.readerSeen) || (!lease.childSeen && !lease.childRejected)) unproved(lease);
        retire(lease);
        return nativeSuccess && lease.childSeen && lease.readerSeen && !lease.uncertain;
    }

    private void unproved(Lease lease) {
        lease.uncertain = true;
        sealed = true;
    }

    private void retire(Lease lease) {
        if (lease.rootDone && (lease.childDone || lease.childRejected) && !lease.readerOpen && !lease.uncertain) {
            active.remove(lease.ingress, lease);
        }
    }

    private void own(String id, long epoch) {
        if (grant == null || epoch != grant.epoch() || !id.equals(grant.id())) {
            throw refuse("unknown_grant", RestStatus.CONFLICT);
        }
    }

    static OpenSearchStatusException refuse(String message, RestStatus status) {
        return new OpenSearchStatusException(message, status);
    }
}
