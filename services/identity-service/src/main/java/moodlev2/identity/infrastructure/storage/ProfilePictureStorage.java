package moodlev2.identity.infrastructure.storage;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Keeps profile pictures by key: on the local disk or in an S3 bucket (see StorageConfig). They are
 * only ever returned through the authenticated API, never by a public address.
 */
public interface ProfilePictureStorage {

    Pattern KEY =
            Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$");

    /** Whether this is a name {@link #newKey()} makes; nothing else is ever read or written. */
    static boolean isKey(String name) {
        return name != null && KEY.matcher(name).matches();
    }

    default String newKey() {
        return UUID.randomUUID() + ".jpg";
    }

    /** A reader never sees a partly written picture. */
    void write(String key, byte[] bytes);

    Optional<byte[]> read(String key);

    /**
     * @return false only if the file exists and could not be removed (so the caller retries)
     */
    boolean delete(String key);

    /**
     * Every stored file, including leftovers of interrupted writes, for the retention job's orphan
     * sweep.
     */
    List<StoredFile> list();

    /** Removes the leftover of an interrupted write by name. */
    void deleteTemp(String name);

    /**
     * @param isPicture false for a leftover temp file
     */
    record StoredFile(String name, boolean isPicture, Instant lastModified) {}
}
