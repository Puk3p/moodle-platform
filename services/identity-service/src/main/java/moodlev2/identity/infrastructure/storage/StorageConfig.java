package moodlev2.identity.infrastructure.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Picks where profile pictures are kept. The local disk is the default and needs no account
 * anywhere; S3 is for whoever wants it.
 */
@Configuration
@EnableConfigurationProperties(StorageProperties.class)
public class StorageConfig {

    /** This service's folder in the bucket, which the services share. */
    static final String S3_PREFIX = "profile-pictures/";

    @Bean
    ProfilePictureStorage profilePictureStorage(
            StorageProperties storage,
            @Value("${app.profile-pictures.dir:profile-pictures}") String directory) {
        return switch (storage.type()) {
            case "local" -> new LocalProfilePictureStorage(directory);
            case "s3" ->
                    new S3ProfilePictureStorage(
                            S3Connection.open(storage.s3()), storage.s3().bucket(), S3_PREFIX);
            default ->
                    throw new IllegalStateException(
                            "STORAGE_TYPE must be local or s3, not \"" + storage.type() + "\".");
        };
    }
}
