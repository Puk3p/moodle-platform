package moodlev2.identity.infrastructure.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;
import moodlev2.identity.infrastructure.storage.ProfilePictureStorage.StoredFile;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;

/** Profile pictures kept in S3, against a real S3 API. */
class S3ProfilePictureStorageIT {

    private static S3Client s3;

    private final String prefix = UUID.randomUUID() + "/";
    private final S3ProfilePictureStorage storage =
            new S3ProfilePictureStorage(s3, TestS3.BUCKET, prefix);

    @BeforeAll
    static void connect() {
        s3 = TestS3.connect();
    }

    @AfterAll
    static void disconnect() {
        s3.close();
    }

    @Test
    void aPictureIsStoredReadListedAndDeleted() {
        String key = storage.newKey();
        assertThat(storage.read(key)).isEmpty();

        storage.write(key, new byte[] {1, 2, 3});
        assertThat(storage.read(key)).hasValue(new byte[] {1, 2, 3});

        // The retention job relies on the name and the age.
        assertThat(storage.list()).hasSize(1);
        StoredFile listed = storage.list().get(0);
        assertThat(listed.name()).isEqualTo(key);
        assertThat(listed.isPicture()).isTrue();
        assertThat(listed.lastModified())
                .isBetween(Instant.now().minusSeconds(300), Instant.now().plusSeconds(300));

        assertThat(storage.delete(key)).isTrue();
        assertThat(storage.read(key)).isEmpty();
        assertThat(storage.delete(key)).isTrue();
    }

    /** The orphan sweep deletes what is listed, so nothing else in the bucket may be. */
    @Test
    void onlyThisServicesPicturesAreListed() {
        for (String other :
                new String[] {prefix + "notes.pdf", "academic-uploads/" + storage.newKey()}) {
            s3.putObject(b -> b.bucket(TestS3.BUCKET).key(other), RequestBody.fromString("x"));
        }
        assertThat(storage.list()).isEmpty();
    }

    @Test
    void onlyGeneratedKeysAreAccepted() {
        for (String key : new String[] {"", "x.jpg", "../" + storage.newKey()}) {
            assertThatThrownBy(() -> storage.write(key, new byte[] {1}))
                    .isInstanceOf(IllegalArgumentException.class);
        }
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
                                        .getBean(ProfilePictureStorage.class)
                                        .isInstanceOf(S3ProfilePictureStorage.class));
    }
}
