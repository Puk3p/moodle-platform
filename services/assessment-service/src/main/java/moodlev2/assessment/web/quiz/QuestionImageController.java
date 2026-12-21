package moodlev2.assessment.web.quiz;

import lombok.RequiredArgsConstructor;
import moodlev2.assessment.application.quiz.QuestionImageService;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * The images of quiz and bank questions, after checking the caller may see them (see {@link
 * QuestionImageService}).
 */
@RestController
@RequiredArgsConstructor
public class QuestionImageController {

    private final QuestionImageService images;

    @GetMapping("/api/quizzes/questions/{questionId}/image")
    public ResponseEntity<Resource> quizQuestionImage(
            @PathVariable Long questionId, Authentication authentication) {
        return inline(images.ofQuizQuestion(questionId, authentication.getName()));
    }

    @GetMapping("/api/question-bank/questions/{questionId}/image")
    @PreAuthorize("hasAnyRole('TEACHER', 'ADMIN')")
    public ResponseEntity<Resource> bankQuestionImage(@PathVariable Long questionId) {
        return inline(images.ofBankQuestion(questionId));
    }

    /**
     * Shown by the browser, but only ever as an image: the type is one of a few raster formats and
     * sniffing is off, so a page uploaded under an image's name stays a broken image. Never cached,
     * so the next person on a shared computer cannot read a quiz they have not started.
     */
    private static ResponseEntity<Resource> inline(QuestionImageService.Image image) {
        return ResponseEntity.ok()
                .contentType(image.type())
                .cacheControl(CacheControl.noStore().cachePrivate())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline")
                .header("X-Content-Type-Options", "nosniff")
                .body(image.resource());
    }
}
