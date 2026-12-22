package moodlev2.academic.it;

import static org.assertj.core.api.Assertions.assertThat;

import moodlev2.academic.infrastructure.storage.FileStore;
import moodlev2.academic.infrastructure.storage.S3FileStore;
import moodlev2.academic.infrastructure.storage.TestS3;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** The same coursework, uploads and downloads included, with STORAGE_TYPE=s3. */
class CourseworkFlowOnS3IT extends CourseworkFlowIT {

    @DynamicPropertySource
    static void s3(DynamicPropertyRegistry registry) {
        registry.add("app.storage.type", () -> "s3");
        registry.add("app.storage.s3.bucket", () -> TestS3.BUCKET);
        registry.add("app.storage.s3.endpoint", TestS3::endpoint);
        registry.add("app.storage.s3.access-key", () -> "it-key");
        registry.add("app.storage.s3.secret-key", () -> "it-secret");
    }

    @Autowired FileStore store;

    @Test
    void uploadsAreKeptInS3() {
        assertThat(store).isInstanceOf(S3FileStore.class);
    }
}
