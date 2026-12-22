package moodlev2.assessment.infrastructure.storage;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

/** Files in a directory of this machine. */
public final class LocalFileStore implements FileStore {

    private final Path root;

    /**
     * @param directory relative paths resolve against the working directory
     */
    public LocalFileStore(String directory) {
        this.root = Paths.get(directory).toAbsolutePath().normalize();
        try {
            Files.createDirectories(root);
        } catch (IOException ex) {
            throw new IllegalStateException(
                    "Could not create the directory where the uploaded files will be stored.", ex);
        }
    }

    @Override
    public void write(String name, MultipartFile file) throws IOException {
        Path target = resolve(name);
        try (InputStream in = file.getInputStream()) {
            Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            // A copy that dies half way (client disconnect, disk full) must not leave a partial
            // file behind that nothing refers to.
            try {
                Files.deleteIfExists(target);
            } catch (IOException cleanup) {
                ex.addSuppressed(cleanup);
            }
            throw ex;
        }
    }

    @Override
    public Resource open(String name) {
        Resource resource = new PathResource(resolve(name));
        if (!resource.exists() || !resource.isReadable()) {
            throw new IllegalArgumentException("File not found " + name);
        }
        return resource;
    }

    @Override
    public void delete(String name) throws IOException {
        Files.deleteIfExists(resolve(name));
    }

    /** Refuses any name that points outside the directory, such as "../../etc/passwd". */
    private Path resolve(String name) {
        Path path = root.resolve(name).normalize();
        if (!path.startsWith(root) || path.equals(root)) {
            throw new IllegalArgumentException("Invalid file path.");
        }
        return path;
    }
}
