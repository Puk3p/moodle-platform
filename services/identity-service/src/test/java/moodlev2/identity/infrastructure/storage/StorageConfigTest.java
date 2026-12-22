package moodlev2.identity.infrastructure.storage;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** STORAGE_TYPE picks the store, and a mistake in the settings stops the service from starting. */
class StorageConfigTest {

    @TempDir Path dir;

    private final ApplicationContextRunner app =
            new ApplicationContextRunner().withUserConfiguration(StorageConfig.class);

    @Test
    void localNeedsNoS3Settings() {
        app.withPropertyValues("app.storage.type=local", "app.profile-pictures.dir=" + dir)
                .run(
                        context ->
                                assertThat(context)
                                        .getBean(ProfilePictureStorage.class)
                                        .isInstanceOf(LocalProfilePictureStorage.class));
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            textBlock =
                    """
                    aws |        |            |     |        | STORAGE_TYPE must be local or s3
                    s3  |        | eu-north-1 | key | secret | S3_BUCKET
                    s3  | bucket |            | key | secret | S3_REGION
                    s3  | bucket | eu-north-1 | key |        | S3_SECRET_ACCESS_KEY
                    """)
    void aMistakeIsNamedAtStartup(
            String type, String bucket, String region, String key, String secret, String named) {
        app.withPropertyValues(
                        "app.storage.type=" + type,
                        "app.storage.s3.bucket=" + orBlank(bucket),
                        "app.storage.s3.region=" + orBlank(region),
                        "app.storage.s3.access-key=" + orBlank(key),
                        "app.storage.s3.secret-key=" + orBlank(secret))
                .run(
                        context ->
                                assertThat(context)
                                        .getFailure()
                                        .rootCause()
                                        .hasMessageContaining(named));
    }

    @Test
    void theSecretKeyIsNeverPrinted() {
        assertThat(new StorageProperties.S3("bucket", "region", "", "key", "hidden").toString())
                .doesNotContain("hidden");
    }

    private static String orBlank(String value) {
        return value == null ? "" : value;
    }
}
