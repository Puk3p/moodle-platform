package moodlev2.assessment.infrastructure.mapper;

import java.security.SecureRandom;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;
import moodlev2.assessment.infrastructure.persistence.entity.QuizEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizQuestionEntity;
import moodlev2.assessment.shared.QuestionImages;
import moodlev2.assessment.web.quiz.dto.StudentQuizViewDto;
import org.springframework.stereotype.Component;

@Component
public class QuizEngineMapper {

    /** Shuffles decide what an examinee sees, so they should not be predictable. */
    private static final SecureRandom RANDOM = new SecureRandom();

    public StudentQuizViewDto toStudentView(QuizEntity quiz, Long attemptId) {
        return new StudentQuizViewDto(
                attemptId,
                quiz.getId(),
                quiz.getTitle(),
                quiz.getDurationMinutes(),
                quiz.getQuestions().stream()
                        .map(q -> mapQuestionForStudent(q, quiz.isShuffleOptions()))
                        .toList(),
                quiz.isBlockMessaging());
    }

    private StudentQuizViewDto.StudentQuestionDto mapQuestionForStudent(
            QuizQuestionEntity q, boolean shuffle) {
        List<StudentQuizViewDto.StudentOptionDto> optionDtos =
                q.getOptions().stream()
                        .map(o -> new StudentQuizViewDto.StudentOptionDto(o.getId(), o.getText()))
                        .collect(Collectors.toList());

        // Drag-and-drop options are stored in answer order (sortOrder is the answer), so showing
        // them unshuffled would hand the student the solution. They are always shuffled; the
        // teacher's shuffleOptions switch only governs the other question types.
        if (shuffle || "DRAG_DROP".equalsIgnoreCase(q.getType())) {
            Collections.shuffle(optionDtos, RANDOM);
        }

        return new StudentQuizViewDto.StudentQuestionDto(
                q.getId(),
                q.getText(),
                q.getPoints(),
                q.getType(),
                optionDtos,
                QuestionImages.ofQuizQuestion(q.getId(), q.getImageUrl()));
    }
}
