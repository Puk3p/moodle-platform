package moodlev2.assessment.application.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import moodlev2.assessment.domain.question.QuestionDifficulty;
import moodlev2.assessment.domain.question.QuestionType;
import moodlev2.assessment.infrastructure.persistence.CategoryRepository;
import moodlev2.assessment.infrastructure.persistence.QuestionRepository;
import moodlev2.assessment.infrastructure.persistence.entity.CategoryEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuestionEntity;
import moodlev2.assessment.shared.FileStorageService;
import moodlev2.assessment.web.questionbank.dto.CreateQuestionRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

@ExtendWith(MockitoExtension.class)
class QuestionBankServiceTest {

    @Mock private CategoryRepository categoryRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private FileStorageService fileStorageService;

    @InjectMocks private QuestionBankService service;

    @Test
    void knownNamesParseRegardlessOfCaseAndPadding() {
        assertThat(QuestionBankService.parseType("DRAG_DROP")).isEqualTo(QuestionType.DRAG_DROP);
        assertThat(QuestionBankService.parseType(" single_choice "))
                .isEqualTo(QuestionType.SINGLE_CHOICE);
        assertThat(QuestionBankService.parseDifficulty("hard")).isEqualTo(QuestionDifficulty.HARD);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"ESSAY", "Drag & Drop", "valueOf"})
    void unknownTypeFailsWithoutNamingInternalClasses(String raw) {
        assertThatThrownBy(() -> QuestionBankService.parseType(raw))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Unknown question type.");
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"IMPOSSIBLE", "Medium-ish"})
    void unknownDifficultyFailsWithoutNamingInternalClasses(String raw) {
        assertThatThrownBy(() -> QuestionBankService.parseDifficulty(raw))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Unknown difficulty.");
    }

    @Test
    void createWithAnUnknownTypeIsABadRequestAndStoresNothing() {
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(new CategoryEntity()));
        CreateQuestionRequest request =
                new CreateQuestionRequest("What?", "NOPE", "EASY", 1L, List.of(), List.of());

        assertThatThrownBy(() -> service.createQuestion(request, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageNotContaining("moodlev2");
        verify(questionRepository, never()).save(any());
    }

    @Test
    void updateWithAnUnknownDifficultyIsABadRequest() {
        when(questionRepository.findById(5L))
                .thenReturn(
                        Optional.of(
                                new moodlev2.assessment.infrastructure.persistence.entity
                                        .QuestionEntity()));
        CreateQuestionRequest request =
                new CreateQuestionRequest(
                        "What?", "SINGLE_CHOICE", "LEGENDARY", 1L, List.of(), List.of());

        assertThatThrownBy(() -> service.updateQuestion(5L, request, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Unknown difficulty.");
        verify(questionRepository, never()).save(any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"drawing.svg", "notes.pdf", "page.html", "noextension"})
    void aFileThatCouldNotBeShownIsRefusedAndNotStored(String name) {
        when(categoryRepository.findById(1L)).thenReturn(Optional.of(new CategoryEntity()));

        assertThatThrownBy(() -> service.createQuestion(choiceQuestion(), upload(name)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PNG, JPEG, GIF or WebP");
        verify(fileStorageService, never()).storeFile(any());
        verify(questionRepository, never()).save(any());
    }

    @Test
    void replacingAnImageChangesItsAddress() {
        QuestionEntity question = new QuestionEntity();
        question.setId(5L);
        question.setImageUrl("/uploads/old.png");
        question.setUsageCount(0);
        when(questionRepository.findById(5L)).thenReturn(Optional.of(question));
        when(questionRepository.findAll()).thenReturn(List.of(question));
        when(fileStorageService.storeFile(any())).thenReturn("/uploads/new.PNG");

        service.updateQuestion(5L, choiceQuestion(), upload("new.PNG"));
        String after = service.getQuestions(0L, null).get(0).imageUrl();
        assertThat(after).startsWith("/api/question-bank/questions/5/image?v=");

        question.setImageUrl("/uploads/old.png");
        assertThat(service.getQuestions(0L, null).get(0).imageUrl())
                .startsWith("/api/question-bank/questions/5/image?v=")
                .isNotEqualTo(after);

        question.setImageUrl(null);
        assertThat(service.getQuestions(0L, null).get(0).imageUrl()).isNull();
    }

    private static CreateQuestionRequest choiceQuestion() {
        return new CreateQuestionRequest(
                "What?", "SINGLE_CHOICE", "EASY", 1L, List.of(), List.of());
    }

    private static MockMultipartFile upload(String name) {
        return new MockMultipartFile("file", name, null, new byte[] {1});
    }
}
