package moodlev2.assessment.web.quiz.dto;

import java.math.BigDecimal;
import java.util.List;

public record QuestionReviewDto(
        Long questionId,
        String text,
        String type,
        BigDecimal pointsAwarded,
        BigDecimal maxPoints,
        boolean isCorrect,
        String studentAnswer,
        List<OptionReviewDto> options,
        String feedback,
        // Root-relative address to load it from; null when the question has no image.
        String imageUrl) {}
