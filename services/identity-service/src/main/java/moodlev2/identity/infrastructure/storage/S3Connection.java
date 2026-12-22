package moodlev2.identity.infrastructure.storage;

import java.net.URI;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.util.StringUtils;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.checksums.RequestChecksumCalculation;
import software.amazon.awssdk.core.checksums.ResponseChecksumValidation;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.model.S3Exception;

/** Connects to the configured bucket, on AWS or on any S3-compatible server. */
final class S3Connection {

    private static final Logger log = LoggerFactory.getLogger(S3Connection.class);

    private S3Connection() {}

    /**
     * @throws IllegalStateException if the settings are incomplete or S3 refuses them, so a mistake
     *     shows when the service starts and not at the first upload
     */
    static S3Client open(StorageProperties.S3 settings) {
        if (settings == null || !StringUtils.hasText(settings.bucket())) {
            throw new IllegalStateException("STORAGE_TYPE=s3 needs S3_BUCKET.");
        }
        boolean ownEndpoint = StringUtils.hasText(settings.endpoint());
        if (!ownEndpoint && !StringUtils.hasText(settings.region())) {
            throw new IllegalStateException("STORAGE_TYPE=s3 needs S3_REGION, e.g. eu-north-1.");
        }

        S3ClientBuilder builder =
                S3Client.builder()
                        .httpClientBuilder(
                                UrlConnectionHttpClient.builder()
                                        .connectionTimeout(Duration.ofSeconds(5)))
                        .credentialsProvider(credentials(settings))
                        .region(
                                StringUtils.hasText(settings.region())
                                        ? Region.of(settings.region().trim())
                                        : Region.US_EAST_1);
        if (ownEndpoint) {
            // Other servers may know neither bucket host names nor the newer checksum headers.
            builder.endpointOverride(URI.create(settings.endpoint().trim()))
                    .forcePathStyle(true)
                    .requestChecksumCalculation(RequestChecksumCalculation.WHEN_REQUIRED)
                    .responseChecksumValidation(ResponseChecksumValidation.WHEN_REQUIRED);
        }

        S3Client client = builder.build();
        try {
            checkBucket(client, settings.bucket());
        } catch (IllegalStateException e) {
            client.close();
            throw e;
        }
        return client;
    }

    private static AwsCredentialsProvider credentials(StorageProperties.S3 settings) {
        boolean accessKey = StringUtils.hasText(settings.accessKey());
        boolean secretKey = StringUtils.hasText(settings.secretKey());
        if (accessKey != secretKey) {
            throw new IllegalStateException(
                    "Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither.");
        }
        if (accessKey) {
            return StaticCredentialsProvider.create(
                    AwsBasicCredentials.create(
                            settings.accessKey().trim(), settings.secretKey().trim()));
        }
        DefaultCredentialsProvider machine = DefaultCredentialsProvider.builder().build();
        try {
            machine.resolveCredentials();
        } catch (SdkException e) {
            throw new IllegalStateException(
                    "STORAGE_TYPE=s3 needs S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY"
                            + " (this machine has no AWS credentials of its own).",
                    e);
        }
        return machine;
    }

    /** A refusal is a wrong setting; S3 being unreachable is not, and everything else can run. */
    private static void checkBucket(S3Client client, String bucket) {
        try {
            client.headBucket(b -> b.bucket(bucket));
            log.info("Profile pictures are kept in the S3 bucket {}", bucket);
        } catch (S3Exception e) {
            if (e.statusCode() < 500) {
                throw new IllegalStateException(
                        "S3 refused the bucket \""
                                + bucket
                                + "\" (HTTP "
                                + e.statusCode()
                                + "): check S3_BUCKET, S3_REGION, the keys and their permissions.",
                        e);
            }
            log.warn("S3 is not available now; uploads will fail until it is", e);
        } catch (SdkException e) {
            log.warn("S3 cannot be reached now; uploads will fail until it can", e);
        }
    }
}
