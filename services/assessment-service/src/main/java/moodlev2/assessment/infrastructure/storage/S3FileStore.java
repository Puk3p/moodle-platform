package moodlev2.assessment.infrastructure.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import org.springframework.core.io.AbstractResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.S3Exception;

/**
 * Files as objects "{prefix}{name}" of one private bucket. Browsers never talk to S3: uploads and
 * downloads keep going through this service, which checks who may have them.
 */
public final class S3FileStore implements FileStore, AutoCloseable {

    private final S3Client s3;
    private final String bucket;
    private final String prefix;

    public S3FileStore(S3Client s3, String bucket, String prefix) {
        this.s3 = s3;
        this.bucket = bucket;
        this.prefix = prefix;
    }

    /** S3 only keeps an object once all of it arrived, so an interrupted upload leaves nothing. */
    @Override
    public void write(String name, MultipartFile file) throws IOException {
        String key = key(name);
        // Reopened for every attempt, so the client can retry after a network error.
        RequestBody body =
                RequestBody.fromContentProvider(
                        () -> content(file),
                        file.getSize(),
                        MediaType.APPLICATION_OCTET_STREAM_VALUE);
        try {
            s3.putObject(b -> b.bucket(bucket).key(key), body);
        } catch (SdkException | UncheckedIOException ex) {
            throw new IOException("Could not upload " + key + " to S3", ex);
        }
    }

    @Override
    public Resource open(String name) {
        String key = key(name);
        long size;
        try {
            size = s3.headObject(b -> b.bucket(bucket).key(key)).contentLength();
        } catch (SdkException ex) {
            if (ex instanceof S3Exception refused && refused.statusCode() == 404) {
                throw new IllegalArgumentException("File not found " + name, ex);
            }
            throw new IllegalStateException("Could not read " + key + " from S3", ex);
        }
        return new ObjectResource(key, size);
    }

    @Override
    public void delete(String name) throws IOException {
        String key = key(name);
        try {
            s3.deleteObject(b -> b.bucket(bucket).key(key));
        } catch (SdkException ex) {
            throw new IOException("Could not delete " + key + " from S3", ex);
        }
    }

    @Override
    public void close() {
        s3.close();
    }

    private InputStream download(String key) throws IOException {
        try {
            return s3.getObject(b -> b.bucket(bucket).key(key));
        } catch (SdkException ex) {
            throw new IOException("Could not download " + key + " from S3", ex);
        }
    }

    private static InputStream content(MultipartFile file) {
        try {
            return file.getInputStream();
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private String key(String name) {
        if (name.isBlank() || name.contains("/") || name.contains("\\")) {
            throw new IllegalArgumentException("Invalid file path.");
        }
        return prefix + name;
    }

    /** Downloaded on every read, and of known size, so responses have a length and ranges work. */
    private final class ObjectResource extends AbstractResource {

        private final String key;
        private final long size;

        ObjectResource(String key, long size) {
            this.key = key;
            this.size = size;
        }

        @Override
        public InputStream getInputStream() throws IOException {
            return download(key);
        }

        @Override
        public long contentLength() {
            return size;
        }

        @Override
        public boolean exists() {
            return true;
        }

        @Override
        public String getDescription() {
            return "S3 object " + key;
        }

        @Override
        public boolean equals(Object other) {
            return super.equals(other);
        }

        @Override
        public int hashCode() {
            return super.hashCode();
        }
    }
}
