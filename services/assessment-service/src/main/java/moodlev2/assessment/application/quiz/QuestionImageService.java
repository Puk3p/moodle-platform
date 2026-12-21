package moodlev2.assessment.application.quiz;

import lombok.RequiredArgsConstructor;
import moodlev2.assessment.clients.DirectoryApi;
import moodlev2.assessment.clients.UserSummary;
import moodlev2.assessment.infrastructure.persistence.QuestionRepository;
import moodlev2.assessment.infrastructure.persistence.QuizAttemptRepository;
import moodlev2.assessment.infrastructure.persistence.QuizQuestionRepository;
import moodlev2.assessment.infrastructure.persistence.entity.QuestionEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizQuestionEntity;
import moodlev2.assessment.shared.FileStorageService;
import moodlev2.assessment.shared.NotFoundException;
import moodlev2.assessment.shared.QuestionImages;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Decides who may see a question's image.
 *
 * <p>Staff may see any. A student sees the images of a quiz exactly when starting or resuming it
 * would show them its questions: while they have an attempt running on it and may still open it.
 * Course membership alone is not enough, or images could be fetched before the quiz opens or
 * without its password. Everything else, including questions that do not exist or have no image, is
 * "not found", so ids cannot be probed.
 */
@Service
@RequiredArgsConstructor
public class QuestionImageService {

    private static final String UPLOADS_PREFIX = "/uploads/";

    private final FileStorageService fileStorageService;
    private final DirectoryApi directory;
    private final QuizQuestionRepository quizQuestionRepository;
    private final QuestionRepository bankQuestionRepository;
    private final QuizAttemptRepository attemptRepository;
    private final QuizAccess access;

    /**
     * @param resource the file to stream
     * @param type always a raster image type
     */
    public record Image(Resource resource, MediaType type) {}

    @Transactional(readOnly = true)
    public Image ofQuizQuestion(Long questionId, String userEmail) {
        UserSummary user =
                directory
                        .findUserByEmail(userEmail)
                        .orElseThrow(QuestionImageService::imageNotFound);
        QuizQuestionEntity question =
                quizQuestionRepository
                        .findById(questionId)
                        .orElseThrow(QuestionImageService::imageNotFound);

        if (!user.isStaff() && !studentMaySeeQuestionsOf(question.getQuiz(), user)) {
            throw imageNotFound();
        }
        return open(question.getImageUrl());
    }

    /** Callers must be staff: the question bank is theirs alone (see SecurityConfig). */
    @Transactional(readOnly = true)
    public Image ofBankQuestion(Long questionId) {
        QuestionEntity question =
                bankQuestionRepository
                        .findById(questionId)
                        .orElseThrow(QuestionImageService::imageNotFound);
        return open(question.getImageUrl());
    }

    private boolean studentMaySeeQuestionsOf(QuizEntity quiz, UserSummary student) {
        return attemptRepository.existsByQuizIdAndUserIdAndStatus(
                        quiz.getId(), student.id(), "IN_PROGRESS")
                && access.isVisibleTo(quiz, student)
                && access.isAssignedTo(quiz, student);
    }

    private Image open(String storedUrl) {
        MediaType type =
                QuestionImages.typeOf(storedUrl).orElseThrow(QuestionImageService::imageNotFound);
        if (!storedUrl.startsWith(UPLOADS_PREFIX)) {
            throw imageNotFound();
        }
        try {
            String fileName = storedUrl.substring(UPLOADS_PREFIX.length());
            return new Image(fileStorageService.loadFileAsResource(fileName), type);
        } catch (IllegalArgumentException e) {
            throw imageNotFound();
        }
    }

    private static NotFoundException imageNotFound() {
        return new NotFoundException("Image not found");
    }
}
