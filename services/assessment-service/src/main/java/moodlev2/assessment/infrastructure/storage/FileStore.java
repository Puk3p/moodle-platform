package moodlev2.assessment.infrastructure.storage;

import java.io.IOException;
import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

/** Keeps uploaded files by name: on the local disk or in an S3 bucket (see StorageConfig). */
public interface FileStore {

    /** A failed write leaves no partial file behind. */
    void write(String name, MultipartFile file) throws IOException;

    /**
     * @throws IllegalArgumentException if there is no such file
     */
    Resource open(String name);

    /** Deleting a file that is not there is not an error. */
    void delete(String name) throws IOException;
}
