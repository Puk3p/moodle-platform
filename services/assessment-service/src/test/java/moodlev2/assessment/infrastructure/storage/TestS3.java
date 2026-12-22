package moodlev2.assessment.infrastructure.storage;

import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import software.amazon.awssdk.services.s3.S3Client;

/** A real S3 API in a container, started once per JVM, reached as any S3-compatible server is. */
public final class TestS3 {

    public static final String BUCKET = "moodle-it";

    private static final GenericContainer<?> SERVER =
            new GenericContainer<>("adobe/s3mock:5.2.3")
                    .withExposedPorts(9090)
                    .withEnv("COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS", BUCKET)
                    .waitingFor(Wait.forHttp("/favicon.ico").forPort(9090));

    static {
        SERVER.start();
    }

    private TestS3() {}

    public static String endpoint() {
        return "http://" + SERVER.getHost() + ":" + SERVER.getMappedPort(9090);
    }

    public static StorageProperties.S3 settings(String bucket) {
        return new StorageProperties.S3(bucket, "", endpoint(), "it-key", "it-secret");
    }

    public static S3Client connect() {
        return S3Connection.open(settings(BUCKET));
    }
}
