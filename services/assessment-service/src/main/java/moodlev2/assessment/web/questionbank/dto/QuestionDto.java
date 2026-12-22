package moodlev2.assessment.web.questionbank.dto;

import java.util.List;

public record QuestionDto(
        String id,
        String text,
        List<String> tags,
        String type,
        String difficulty,
        int usageCount,
        String categoryId,
        List<OptionDto> options,
        // Root-relative address to load it from; null when the question has no image.
        String imageUrl) {
    public record OptionDto(String text, boolean isCorrect) {}
}
