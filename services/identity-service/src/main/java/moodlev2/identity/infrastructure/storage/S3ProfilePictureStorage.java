package moodlev2.identity.infrastructure.storage;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.S3Object;

/** Profile pictures as objects "{prefix}{key}" of one private bucket. */
public final class S3ProfilePictureStorage implements ProfilePictureStorage, AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(S3ProfilePictureStorage.class);

    private final S3Client s3;
    private final String bucket;
    private final String prefix;

    public S3ProfilePictureStorage(S3Client s3, String bucket, String prefix) {
        this.s3 = s3;
        this.bucket = bucket;
        this.prefix = prefix;
    }

    /** S3 shows an object only once all of it arrived. */
    @Override
    public void write(String key, byte[] bytes) {
        String object = object(key);
        try {
            s3.putObject(
                    b -> b.bucket(bucket).key(object).contentType("image/jpeg"),
                    RequestBody.fromBytes(bytes));
        } catch (SdkException e) {
            throw new IllegalStateException("Could not store the picture. Please try again.", e);
        }
    }

    @Override
    public Optional<byte[]> read(String key) {
        String object = object(key);
        try {
            return Optional.of(
                    s3.getObjectAsBytes(b -> b.bucket(bucket).key(object)).asByteArray());
        } catch (NoSuchKeyException e) {
            return Optional.empty();
        } catch (SdkException e) {
            log.warn("Could not read profile picture {}", key, e);
            return Optional.empty();
        }
    }

    @Override
    public boolean delete(String key) {
        String object = object(key);
        try {
            s3.deleteObject(b -> b.bucket(bucket).key(object));
            return true;
        } catch (SdkException e) {
            log.warn("Could not delete profile picture {}", key, e);
            return false;
        }
    }

    @Override
    public List<StoredFile> list() {
        List<StoredFile> files = new ArrayList<>();
        try {
            for (S3Object o :
                    s3.listObjectsV2Paginator(b -> b.bucket(bucket).prefix(prefix)).contents()) {
                String name = o.key().substring(prefix.length());
                if (ProfilePictureStorage.isKey(name)) {
                    files.add(new StoredFile(name, true, o.lastModified()));
                }
            }
        } catch (SdkException e) {
            log.warn("Could not list the profile pictures in S3", e);
        }
        return files;
    }

    /** Interrupted uploads leave nothing in the bucket, so {@link #list()} never names one. */
    @Override
    public void deleteTemp(String name) {
        // Nothing to do.
    }

    @Override
    public void close() {
        s3.close();
    }

    private String object(String key) {
        if (!ProfilePictureStorage.isKey(key)) {
            throw new IllegalArgumentException("Invalid picture key");
        }
        return prefix + key;
    }
}
