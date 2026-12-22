package moodlev2.identity.infrastructure.storage;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Where profile pictures are kept.
 *
 * @param type {@code local} or {@code s3}
 * @param s3 used only when {@code type} is {@code s3}
 */
@ConfigurationProperties("app.storage")
public record StorageProperties(String type, S3 s3) {

    /**
     * @param region optional with an endpoint of your own
     * @param endpoint blank for AWS; the URL of any other S3-compatible server
     * @param accessKey blank, with {@code secretKey}, to use the machine's own AWS credentials
     */
    public record S3(
            String bucket, String region, String endpoint, String accessKey, String secretKey) {

        /** Leaves the secret key out, so it cannot end up in a log. */
        @Override
        public String toString() {
            return "S3[bucket=" + bucket + ", region=" + region + ", endpoint=" + endpoint + "]";
        }
    }
}
