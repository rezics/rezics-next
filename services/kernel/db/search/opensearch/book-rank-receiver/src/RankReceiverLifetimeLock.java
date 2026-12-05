package rezics.search;

import com.sun.jna.Library;
import com.sun.jna.Native;
import com.sun.jna.Platform;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.opensearch.secure_sm.AccessController;

/**
 * Opt-in proof of exclusive receiver tenure on one Linux boot. Provision a read-only file bind mount
 * from a trusted host-local filesystem, outside index restores and live VM cloning. Supply its identity
 * independently to both JVMs. The host must keep the file installed and control mount and procfs access.
 * Acquire before admitting any reader covered by an authenticated tenure.
 */
final class RankReceiverLifetimeLock {
    private static final Logger logger = LogManager.getLogger(RankReceiverLifetimeLock.class);

    record Domain(UUID hostBoot, long device, long inode) {
        Domain { Objects.requireNonNull(hostBoot); }

        static Domain parse(String value) {
            if (!value.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:(0|[1-9][0-9]{0,19}):[1-9][0-9]{0,19}"))
                throw new IllegalArgumentException("invalid lifetime domain");
            String[] fields = value.split(":");
            return new Domain(UUID.fromString(fields[0]), Long.parseUnsignedLong(fields[1]), Long.parseUnsignedLong(fields[2]));
        }

        String wire() {
            return hostBoot + ":" + Long.toUnsignedString(device) + ":" + Long.toUnsignedString(inode);
        }
    }

    record Tenure(Domain domain, UUID receiverBoot) {
        Tenure {
            Objects.requireNonNull(domain);
            Objects.requireNonNull(receiverBoot);
        }
    }

    private interface LibC extends Library {
        int open(String path, int flags);
        int flock(int descriptor, int operation);
        int close(int descriptor);
    }

    // Linux x86-64. Opening read-only permits an exclusive flock on supported local filesystems.
    private static final int O_CLOEXEC = 02000000;
    private static final int O_NOFOLLOW = 00400000;
    private static final int O_NONBLOCK = 04000;
    private static final int LOCK_EX_NB = 2 | 4;
    private static final Path BOOT_ID = Path.of("/proc/sys/kernel/random/boot_id");
    private static final Path RECEIVER_LOCK = Path.of("/run/rezics-book-rank.lock");
    private static final Set<String> LOCAL_FILESYSTEMS = Set.of("tmpfs", "ext4", "xfs");
    private static int heldDescriptor = -1;

    private final Tenure tenure;

    private RankReceiverLifetimeLock(Tenure tenure) {
        this.tenure = tenure;
    }

    static RankReceiverLifetimeLock configured(UUID boot) {
        String domain = System.getenv("REZICS_BOOK_RANK_LIFETIME_DOMAIN");
        if (domain == null) return null;
        try {
            var expected = Domain.parse(domain);
            return AccessController.doPrivilegedChecked(() -> acquire(RECEIVER_LOCK, expected, boot));
        } catch (IOException | RuntimeException | LinkageError unavailable) {
            logger.warn("Book rank receiver lifetime could not be established", unavailable);
            return null;
        }
    }

    static synchronized RankReceiverLifetimeLock acquire(Path file, Domain expected, UUID receiverBoot) throws IOException {
        Objects.requireNonNull(expected);
        Objects.requireNonNull(receiverBoot);
        if (heldDescriptor >= 0) throw new IOException("receiver already holds a lifetime lock");
        if (!Platform.isLinux() || !Platform.ARCH.equals("x86-64")) throw new IOException("unsupported lifetime lock ABI");
        if (!file.isAbsolute() || !file.equals(file.toRealPath()) || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS))
            throw new IOException("expected a canonical pre-provisioned regular file");
        if (!Files.getFileStore(BOOT_ID).type().equals("proc")
            || !Files.readString(BOOT_ID).strip().equals(expected.hostBoot().toString()))
            throw new IOException("host boot does not match the provisioned lock domain");

        LibC libc = Native.load(Platform.C_LIBRARY_NAME, LibC.class);
        int fd = libc.open(file.toString(), O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
        if (fd < 0) throw new IOException("cannot open lifetime lock file, errno " + Native.getLastError());
        try {
            requireLocalReadOnlyMount(fd, file);
            Path object = Path.of("/proc/self/fd/" + fd);
            var stat = Files.readAttributes(object, "unix:dev,ino,mode,nlink");
            if (((int) stat.get("mode") & 0170000) != 0100000 || (int) stat.get("nlink") != 1
                || (long) stat.get("dev") != expected.device() || (long) stat.get("ino") != expected.inode()
                || !Files.isSameFile(object, file))
                throw new IOException("open file does not match the provisioned lock object");
            if (libc.flock(fd, LOCK_EX_NB) != 0) {
                throw new IOException("exclusive lifetime lock unavailable, errno " + Native.getLastError());
            }
            var acquired = new RankReceiverLifetimeLock(new Tenure(expected, receiverBoot));
            heldDescriptor = fd;
            return acquired;
        } finally {
            // A published descriptor has no close path, cleaner, shutdown hook, or inheritable exec handle.
            // The kernel retains its flock even if a plugin class loader is collected.
            if (heldDescriptor != fd) libc.close(fd);
        }
    }

    Tenure tenure() { return tenure; }

    /** The caller must authenticate the old tenure and bind its boot, grant and fence to a dedicated signed receipt. */
    boolean excludes(Tenure authenticatedPredecessor) {
        return tenure.domain().equals(authenticatedPredecessor.domain())
            && !tenure.receiverBoot().equals(authenticatedPredecessor.receiverBoot());
    }

    private static void requireLocalReadOnlyMount(int fd, Path file) throws IOException {
        // Check the mount of the descriptor already opened even if a pathname is concurrently remounted.
        String mountId;
        try (var info = Files.lines(Path.of("/proc/self/fdinfo/" + fd))) {
            mountId = info.filter(line -> line.startsWith("mnt_id:")).map(line -> line.substring(7).strip())
                .findFirst().orElseThrow(() -> new IOException("missing lock mount identity"));
        }
        String point = file.toString()
            .replace("\\", "\\134").replace(" ", "\\040").replace("\t", "\\011").replace("\n", "\\012");
        try (var mounts = Files.lines(Path.of("/proc/self/mountinfo"))) {
            String entry = mounts.filter(line -> line.startsWith(mountId + " ")).findFirst()
                .orElseThrow(() -> new IOException("lock mount is outside this mount namespace"));
            String[] sides = entry.split(" - ", 2);
            String[] fields = sides[0].split(" ");
            if (sides.length == 2 && fields.length >= 6 && fields[4].equals(point)
                && Arrays.asList(fields[5].split(",")).contains("ro")
                && LOCAL_FILESYSTEMS.contains(sides[1].split(" ", 2)[0])) return;
        }
        throw new IOException("expected a read-only local file mount at the provisioned path");
    }
}
