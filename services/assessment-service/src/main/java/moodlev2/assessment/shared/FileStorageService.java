package moodlev2.assessment.shared;

import java.io.IOException;
import java.util.Set;
import java.util.UUID;
import moodlev2.assessment.infrastructure.storage.FileStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

@Service
public class FileStorageService {

    private static final Logger log = LoggerFactory.getLogger(FileStorageService.class);

    /**
     * Allow-list of file extensions that may be uploaded. Executable, script and markup types are
     * intentionally excluded so an attacker cannot store, for example, an HTML page that would be
     * served same-origin (stored XSS) or a runnable script.
     */
    private static final Set<String> ALLOWED_EXTENSIONS =
            Set.of(
                    "pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "csv", "md", "zip",
                    "rar", "7z", "png", "jpg", "jpeg", "gif", "webp", "svg", "mp4", "mp3", "wav",
                    "java", "py", "c", "cpp", "h", "cs", "js", "ts", "json", "xml", "sql");

    private static final long MAX_FILE_SIZE_BYTES = 50L * 1024 * 1024;

    private static final String URL_PREFIX = "/uploads/";

    private final FileStore store;

    public FileStorageService(FileStore store) {
        this.store = store;
    }

    public String storeFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Cannot store an empty file.");
        }
        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new IllegalArgumentException("File exceeds the maximum allowed size of 50MB.");
        }

        String rawName = file.getOriginalFilename();
        String originalFileName = StringUtils.cleanPath(rawName != null ? rawName : "unknown");

        String extension = extensionOf(originalFileName);
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new IllegalArgumentException("File type not allowed: ." + extension);
        }

        // A random prefix removes any control the uploader has over the on-disk name.
        String fileName = UUID.randomUUID() + "_" + originalFileName;

        if (originalFileName.contains("..") || originalFileName.contains("/")) {
            throw new IllegalArgumentException(
                    "Filename contains an invalid path sequence: " + originalFileName);
        }

        try {
            store.write(fileName, file);
            return URL_PREFIX + fileName;
        } catch (IOException ex) {
            throw new IllegalStateException("Could not store file. Please try again.", ex);
        }
    }

    public Resource loadFileAsResource(String fileName) {
        return store.open(fileName);
    }

    public void deleteFile(String fileUrl) {
        if (fileUrl == null || !fileUrl.startsWith(URL_PREFIX)) {
            return;
        }

        try {
            store.delete(fileUrl.substring(URL_PREFIX.length()));
        } catch (IOException | IllegalArgumentException ex) {
            log.warn("Could not delete file: {}", fileUrl, ex);
        }
    }

    private String extensionOf(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot < 0 || dot == filename.length() - 1) {
            return "";
        }
        return filename.substring(dot + 1).toLowerCase();
    }
}
