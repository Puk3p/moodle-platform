package moodlev2.assessment.web.quiz.dto;

import java.util.List;

public record StudentQuizViewDto(
        Long attemptId,
        Long quizId,
        String title,
        Integer timeLimitMinutes,
        List<StudentQuestionDto> questions,
        // Disclosed to the student up-front, like proctoring: messaging is off until they submit.
        boolean messagingBlocked) {
    public record StudentQuestionDto(
            Long id,
            String text,
            Integer points,
            String type,
            List<StudentOptionDto> options,
            // Root-relative address to load it from; null when the question has no image.
            String imageUrl) {}

    public record StudentOptionDto(Long id, String text) {}
}
