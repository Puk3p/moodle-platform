package moodlev2.assessment.shared;

import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;

/**
 * A question's image: which files count as one, and where the browser loads it from.
 *
 * <p>Raster formats only. An SVG can carry scripts, which would run as this origin if the image
 * were opened as a page, so it is neither accepted for a question nor served.
 */
public final class QuestionImages {

    private static final Map<String, MediaType> TYPES =
            Map.of(
                    "png", MediaType.IMAGE_PNG,
                    "jpg", MediaType.IMAGE_JPEG,
                    "jpeg", MediaType.IMAGE_JPEG,
                    "gif", MediaType.IMAGE_GIF,
                    "webp", MediaType.parseMediaType("image/webp"));

    private QuestionImages() {}

    /** What to serve a file of this name as; empty when it is not an image we show. */
    public static Optional<MediaType> typeOf(String fileName) {
        String extension = StringUtils.getFilenameExtension(fileName);
        return extension == null
                ? Optional.empty()
                : Optional.ofNullable(TYPES.get(extension.toLowerCase(Locale.ROOT)));
    }

    /**
     * The address of a quiz question's image, {@code null} when it has none to show.
     *
     * @param storedUrl as kept in the database, "/uploads/{name}", which nothing serves
     */
    public static String ofQuizQuestion(Long questionId, String storedUrl) {
        return typeOf(storedUrl).isEmpty()
                ? null
                : "/api/quizzes/questions/" + questionId + "/image";
    }

    /**
     * The same for a bank question. Its image can be replaced, so the address changes with the
     * file: the browser would otherwise go on showing the old one.
     */
    public static String ofBankQuestion(Long questionId, String storedUrl) {
        return typeOf(storedUrl).isEmpty()
                ? null
                : "/api/question-bank/questions/"
                        + questionId
                        + "/image?v="
                        + Integer.toHexString(storedUrl.hashCode());
    }
}
