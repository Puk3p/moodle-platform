package moodlev2.assessment.application.quiz;

import static moodlev2.assessment.support.Fixtures.person;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.Set;
import moodlev2.assessment.clients.MembershipApi;
import moodlev2.assessment.clients.UserSummary;
import moodlev2.assessment.infrastructure.persistence.QuestionRepository;
import moodlev2.assessment.infrastructure.persistence.QuizAttemptRepository;
import moodlev2.assessment.infrastructure.persistence.QuizQuestionRepository;
import moodlev2.assessment.infrastructure.persistence.entity.QuestionEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizQuestionEntity;
import moodlev2.assessment.shared.FileStorageService;
import moodlev2.assessment.shared.NotFoundException;
import moodlev2.assessment.support.FakeDirectory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;

@ExtendWith(MockitoExtension.class)
class QuestionImageServiceTest {

    private static final long QUIZ = 7, QUESTION = 11, COURSE = 10;
    private static final String STORED = "0b6f1c1e-6f3a-4a8e-9d55-2f1f5b7c9a10_graph one.png";

    @Mock private FileStorageService fileStorageService;
    @Mock private QuizQuestionRepository quizQuestionRepository;
    @Mock private QuestionRepository bankQuestionRepository;
    @Mock private QuizAttemptRepository attemptRepository;
    @Mock private MembershipApi membership;

    private QuestionImageService service;

    private final FakeDirectory directory = new FakeDirectory();
    private final UserSummary student = directory.add(person(1, "student@test.com", "STUDENT"));
    private final UserSummary teacher = directory.add(person(2, "teacher@test.com", "TEACHER"));
    private final Resource file = new ByteArrayResource(new byte[] {1});
    private final QuizEntity quiz = new QuizEntity();
    private final QuizQuestionEntity question = new QuizQuestionEntity();

    @BeforeEach
    void aStudentTakingAPublishedQuizOfTheirCourse() {
        service =
                new QuestionImageService(
                        fileStorageService,
                        directory,
                        quizQuestionRepository,
                        bankQuestionRepository,
                        attemptRepository,
                        new QuizAccess(membership));
        quiz.setId(QUIZ);
        quiz.setCourseId(COURSE);
        quiz.setStatus("PUBLISHED");
        question.setId(QUESTION);
        question.setQuiz(quiz);
        question.setImageUrl("/uploads/" + STORED);
        lenient().when(quizQuestionRepository.findById(QUESTION)).thenReturn(Optional.of(question));
        lenient().when(fileStorageService.loadFileAsResource(STORED)).thenReturn(file);
        lenient().when(membership.isMember(COURSE, student)).thenReturn(true);
        attemptRunning(true);
    }

    private void attemptRunning(boolean running) {
        lenient()
                .when(
                        attemptRepository.existsByQuizIdAndUserIdAndStatus(
                                QUIZ, student.id(), "IN_PROGRESS"))
                .thenReturn(running);
    }

    private void assertHiddenFrom(UserSummary user) {
        assertThatThrownBy(() -> service.ofQuizQuestion(QUESTION, user.email()))
                .isInstanceOf(NotFoundException.class)
                .hasMessage("Image not found");
        verify(fileStorageService, never()).loadFileAsResource(any());
    }

    // ── Who may see it ───────────────────────────────────────────────────────

    @Test
    void aStudentTakingTheQuizSeesItsImages() {
        QuestionImageService.Image image = service.ofQuizQuestion(QUESTION, student.email());

        assertThat(image.resource()).isSameAs(file);
        assertThat(image.type()).hasToString("image/png");
    }

    @Test
    void staffSeeTheImagesOfAnyQuiz() {
        quiz.setStatus("DRAFT");

        assertThat(service.ofQuizQuestion(QUESTION, teacher.email()).resource()).isSameAs(file);
    }

    @Test
    void aStudentWhoHasNotStartedTheQuizDoesNot() {
        attemptRunning(false);

        assertHiddenFrom(student);
    }

    @Test
    void aStudentWhoLeftTheCourseMidAttemptDoesNot() {
        when(membership.isMember(COURSE, student)).thenReturn(false);

        assertHiddenFrom(student);
    }

    @Test
    void aStudentDoesNotOnceTheQuizIsNoLongerPublished() {
        quiz.setStatus("DRAFT");

        assertHiddenFrom(student);
    }

    @Test
    void aStudentOfAnotherClassDoesNot() {
        quiz.setClassIds(Set.of(99L));

        assertHiddenFrom(student);
    }

    @Test
    void anAccountThatNoLongerExistsDoesNot() {
        assertHiddenFrom(person(9, "gone@test.com", "TEACHER"));
    }

    // ── What is served ───────────────────────────────────────────────────────

    @Test
    void aQuestionThatDoesNotExistIsNotFound() {
        when(quizQuestionRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.ofQuizQuestion(404L, teacher.email()))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void aFileMissingFromStorageIsNotFound() {
        when(fileStorageService.loadFileAsResource(STORED))
                .thenThrow(new IllegalArgumentException("File not found " + STORED));

        assertThatThrownBy(() -> service.ofQuizQuestion(QUESTION, student.email()))
                .isInstanceOf(NotFoundException.class)
                // The stored name carries the teacher's file name; it must not leak.
                .hasMessage("Image not found");
    }

    @ParameterizedTest
    @CsvSource({
        "a.png, image/png",
        "a.JPG, image/jpeg",
        "a.jpeg, image/jpeg",
        "a.gif, image/gif",
        "a.webp, image/webp"
    })
    void rasterImagesAreServedAsWhatTheyAre(String name, String type) {
        question.setImageUrl("/uploads/" + name);
        when(fileStorageService.loadFileAsResource(name)).thenReturn(file);

        assertThat(service.ofQuizQuestion(QUESTION, student.email()).type()).hasToString(type);
    }

    /** Older rows can hold any type the uploads allow; even staff never get those inline. */
    @ParameterizedTest
    @NullSource
    @ValueSource(
            strings = {
                "/uploads/a.svg",
                "/uploads/a.svg.",
                "/uploads/a.png.svg",
                "/uploads/a.html",
                "/uploads/a.pdf",
                "/uploads/a",
                "https://elsewhere.test/a.png"
            })
    void anythingElseIsNotFound(String storedUrl) {
        question.setImageUrl(storedUrl);

        assertHiddenFrom(teacher);
    }

    // ── Question bank ────────────────────────────────────────────────────────

    @Test
    void aBankQuestionsImageIsServed() {
        QuestionEntity bankQuestion = new QuestionEntity();
        bankQuestion.setImageUrl("/uploads/" + STORED);
        when(bankQuestionRepository.findById(5L)).thenReturn(Optional.of(bankQuestion));

        assertThat(service.ofBankQuestion(5L).resource()).isSameAs(file);
    }

    @Test
    void aBankQuestionWithoutAnImageOrThatDoesNotExistIsNotFound() {
        when(bankQuestionRepository.findById(5L)).thenReturn(Optional.of(new QuestionEntity()));
        when(bankQuestionRepository.findById(6L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.ofBankQuestion(5L)).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> service.ofBankQuestion(6L)).isInstanceOf(NotFoundException.class);
    }
}
