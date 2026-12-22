package moodlev2.assessment.infrastructure.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.InputStream;
import java.util.Random;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.Resource;
import org.springframework.mock.web.MockMultipartFile;
import software.amazon.awssdk.services.s3.S3Client;

/** Uploads kept in S3, against a real S3 API. */
class S3FileStoreIT {

    private static S3Client s3;

    private final String prefix = UUID.randomUUID() + "/";
    private final S3FileStore store = new S3FileStore(s3, TestS3.BUCKET, prefix);

    @BeforeAll
    static void connect() {
        s3 = TestS3.connect();
    }

    @AfterAll
    static void disconnect() {
        s3.close();
    }

    private int objects() {
        return s3.listObjectsV2(b -> b.bucket(TestS3.BUCKET).prefix(prefix)).keyCount();
    }

    private static MockMultipartFile file(byte[] content) {
        return new MockMultipartFile("file", "x.bin", "application/octet-stream", content);
    }

    @Test
    void aFileComesBackByteForByteAndCanBeDeleted() throws IOException {
        byte[] content = new byte[3 * 1024 * 1024];
        new Random(7).nextBytes(content);
        String name = UUID.randomUUID() + "_Temă la mate (1).pdf";

        store.write(name, file(content));
        Resource stored = store.open(name);
        assertThat(stored.contentLength()).isEqualTo(content.length);
        assertThat(stored.getContentAsByteArray()).isEqualTo(content);
        // Read again: a download can be asked for in several ranges.
        assertThat(stored.getContentAsByteArray()).isEqualTo(content);

        store.delete(name);
        assertThatThrownBy(() -> store.open(name)).isInstanceOf(IllegalArgumentException.class);
        store.delete(name);
    }

    @Test
    void anInterruptedUploadLeavesNothingInTheBucket() {
        MockMultipartFile dying =
                new MockMultipartFile("file", "x.bin", null, new byte[100_000]) {
                    @Override
                    public InputStream getInputStream() {
                        return new InputStream() {
                            private int served;

                            @Override
                            public int read() throws IOException {
                                if (served++ > 50_000) {
                                    throw new IOException("connection reset");
                                }
                                return 7;
                            }
                        };
                    }
                };

        assertThatThrownBy(() -> store.write("big.bin", dying)).isInstanceOf(IOException.class);
        assertThat(objects()).isZero();
    }

    @Test
    void namesCannotLeaveTheServicesFolder() {
        for (String name : new String[] {"", "a/b.pdf", "../other/x.pdf", "a\\b.pdf"}) {
            assertThatThrownBy(() -> store.write(name, file(new byte[] {1})))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        assertThat(objects()).isZero();
    }

    @Test
    void aBucketThatDoesNotExistIsNamedAtStartup() {
        assertThatThrownBy(() -> S3Connection.open(TestS3.settings("no-such-bucket")))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no-such-bucket")
                .hasMessageContaining("404");
    }

    @Test
    void anUnreachableServerDoesNotStopTheService() {
        S3Connection.open(
                        new StorageProperties.S3(
                                "bucket", "", "http://127.0.0.1:9", "key", "secret"))
                .close();
    }

    @Test
    void storageTypeS3PicksTheBucket() {
        new ApplicationContextRunner()
                .withUserConfiguration(StorageConfig.class)
                .withPropertyValues(
                        "app.storage.type=s3",
                        "app.storage.s3.bucket=" + TestS3.BUCKET,
                        "app.storage.s3.endpoint=" + TestS3.endpoint(),
                        "app.storage.s3.access-key=it-key",
                        "app.storage.s3.secret-key=it-secret")
                .run(
                        context ->
                                assertThat(context)
                                        .getBean(FileStore.class)
                                        .isInstanceOf(S3FileStore.class));
    }
}
