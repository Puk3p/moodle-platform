package moodlev2.assessment.application.quiz;

import static moodlev2.assessment.support.Fixtures.person;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import moodlev2.assessment.clients.CourseCatalogApi;
import moodlev2.assessment.clients.CourseSummary;
import moodlev2.assessment.clients.MembershipApi;
import moodlev2.assessment.clients.UserSummary;
import moodlev2.assessment.infrastructure.mapper.QuizEngineMapper;
import moodlev2.assessment.infrastructure.persistence.QuizAttemptRepository;
import moodlev2.assessment.infrastructure.persistence.QuizRepository;
import moodlev2.assessment.infrastructure.persistence.entity.QuizAttemptEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizOptionEntity;
import moodlev2.assessment.infrastructure.persistence.entity.QuizQuestionEntity;
import moodlev2.assessment.shared.NotFoundException;
import moodlev2.assessment.support.FakeDirectory;
import moodlev2.assessment.web.quiz.dto.OptionReviewDto;
import moodlev2.assessment.web.quiz.dto.QuestionReviewDto;
import moodlev2.assessment.web.quiz.dto.QuizAttemptListDto;
import moodlev2.assessment.web.quiz.dto.QuizResultDto;
import moodlev2.assessment.web.quiz.dto.QuizSubmissionDto;
import moodlev2.assessment.web.quiz.dto.QuizSubmissionDto.AnswerDto;
import moodlev2.assessment.web.quiz.dto.StudentQuizViewDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class QuizEngineServiceTest {

    private static final PasswordEncoder ENCODER = new BCryptPasswordEncoder(4);

    @Mock private QuizRepository quizRepository;
    @Mock private QuizAttemptRepository attemptRepository;
    @Mock private MembershipApi membership;
    @Mock private CourseCatalogApi catalog;
    @Mock private ApplicationEventPublisher events;

    private QuizEngineService service;

    private final CourseSummary course = new CourseSummary(10, "CS101", "Course CS101", null);
    private final FakeDirectory directory = new FakeDirectory();
    private final UserSummary student = directory.add(person(1, "student@test.com", "STUDENT"));
    private final UserSummary classmate = directory.add(person(3, "classmate@test.com", "STUDENT"));
    private final UserSummary teacher = directory.add(person(2, "teacher@test.com", "TEACHER"));

    @BeforeEach
    void setUp() {
        service =
                new QuizEngineService(
                        quizRepository,
                        attemptRepository,
                        directory,
                        attemptRepository,
                        membership,
                        new QuizAccess(membership),
                        catalog,
                        ENCODER,
                        new QuizEngineMapper(),
                        events);
        lenient().when(membership.isMember(anyLong(), any())).thenReturn(true);
        lenient()
                .when(
                        attemptRepository.findByQuizIdAndUserIdAndStatus(
                                anyLong(), anyLong(), eq("IN_PROGRESS")))
                .thenReturn(Optional.empty());
        lenient()
                .when(attemptRepository.save(any(QuizAttemptEntity.class)))
                .thenAnswer(
                        inv -> {
                            QuizAttemptEntity a = inv.getArgument(0);
                            if (a.getId() == null) {
                                ReflectionTestUtils.setField(a, "id", 500L);
                            }
                            return a;
                        });
    }

    // ── Fixtures ─────────────────────────────────────────────────────────────

    /** Published quiz with two one-point single-choice questions (ids 11, 12). */
    private QuizEntity quiz() {
        QuizEntity quiz = new QuizEntity();
        quiz.setId(7L);
        quiz.setTitle("Midterm");
        quiz.setStatus("PUBLISHED");
        quiz.setCourseId(course.id());
        quiz.getQuestions().add(question(quiz, 11L, 111L, 112L));
        quiz.getQuestions().add(question(quiz, 12L, 121L, 122L));
        lenient().when(quizRepository.findById(7L)).thenReturn(Optional.of(quiz));
        return quiz;
    }

    /** First option id is the correct one. */
    private static QuizQuestionEntity question(
            QuizEntity quiz, long id, long correctId, long wrongId) {
        QuizQuestionEntity q = new QuizQuestionEntity();
        q.setId(id);
        q.setQuiz(quiz);
        q.setText("Q" + id);
        q.setType("SINGLE_CHOICE");
        q.setPoints(1);
        q.addOption(option(correctId, true, 1));
        q.addOption(option(wrongId, false, 2));
        return q;
    }

    /** Two-point multiple-choice question 13: options 131 and 133 are correct, 132 and 134 not. */
    private static QuizQuestionEntity multiChoice(QuizEntity quiz) {
        QuizQuestionEntity q = new QuizQuestionEntity();
        q.setId(13L);
        q.setQuiz(quiz);
        q.setText("Q13");
        q.setType("MULTI_CHOICE");
        q.setPoints(2);
        q.addOption(option(131L, true, 1));
        q.addOption(option(132L, false, 2));
        q.addOption(option(133L, true, 3));
        q.addOption(option(134L, false, 4));
        return q;
    }

    /**
     * Drag-and-drop question 14 as the editor's template builds it: items #1 (141) and #2 (142)
     * fill {{1}} and {{2}}, #3 and #4 are distractors. Options are added out of order, the way quiz
     * questions get their ids, so only sortOrder says which is which.
     */
    private static QuizQuestionEntity dragDrop(QuizEntity quiz) {
        QuizQuestionEntity q = new QuizQuestionEntity();
        q.setId(14L);
        q.setQuiz(quiz);
        q.setText("The capital of France is {{1}} and the capital of Spain is {{2}}.");
        q.setType("DRAG_DROP");
        q.setPoints(1);
        q.addOption(option(143L, false, 3));
        q.addOption(option(141L, true, 1));
        q.addOption(option(144L, false, 4));
        q.addOption(option(142L, true, 2));
        return q;
    }

    private static QuizOptionEntity option(long id, boolean correct, int sortOrder) {
        QuizOptionEntity o = new QuizOptionEntity();
        o.setId(id);
        o.setText("O" + id);
        o.setCorrect(correct);
        o.setSortOrder(sortOrder);
        return o;
    }

    private QuizAttemptEntity openAttempt(QuizEntity quiz, UserSummary owner) {
        QuizAttemptEntity a = new QuizAttemptEntity();
        a.setId(500L);
        a.setQuiz(quiz);
        a.setUserId(owner.id());
        a.setStatus("IN_PROGRESS");
        lenient().when(attemptRepository.findById(500L)).thenReturn(Optional.of(a));
        return a;
    }

    private static AnswerDto choose(long questionId, long optionId) {
        return new AnswerDto(questionId, optionId, null, null);
    }

    /** Option ids in the order the page sends them: click order, or blank order for drag-drop. */
    private static AnswerDto ordered(long questionId, Long... optionIds) {
        return new AnswerDto(questionId, null, null, List.of(optionIds));
    }

    private static HttpStatus statusOf(Throwable t) {
        return HttpStatus.valueOf(((ResponseStatusException) t).getStatusCode().value());
    }

    // ── C-1: grading ─────────────────────────────────────────────────────────

    @Nested
    class Grading {

        @Test
        void onlyTheFirstAnswerPerQuestionCounts() {
            QuizEntity quiz = quiz();
            QuizAttemptEntity attempt = openAttempt(quiz, student);

            // Wrong option first, then the right one for the same question.
            QuizResultDto result =
                    service.submitAttempt(
                            new QuizSubmissionDto(
                                    500L, List.of(choose(11L, 112L), choose(11L, 111L))),
                            student.email());

            assertThat(result.score()).isEqualByComparingTo("0");
            assertThat(attempt.getResponses()).hasSize(1);
        }

        @Test
        void oneAnswerPerOptionCannotScoreAboveTheQuestion() {
            QuizEntity quiz = quiz();
            QuizAttemptEntity attempt = openAttempt(quiz, student);

            // Two entries (= question count) but both for question 11, one per option.
            QuizResultDto result =
                    service.submitAttempt(
                            new QuizSubmissionDto(
                                    500L, List.of(choose(11L, 111L), choose(11L, 112L))),
                            student.email());

            assertThat(result.score()).isEqualByComparingTo("1");
            assertThat(result.score()).isLessThanOrEqualTo(result.maxScore());
            assertThat(attempt.getScore()).isEqualByComparingTo("1");
            assertThat(attempt.getResponses()).hasSize(1);
        }

        @Test
        void moreAnswersThanQuestionsIsRejectedAndNothingIsGraded() {
            QuizEntity quiz = quiz();
            QuizAttemptEntity attempt = openAttempt(quiz, student);

            List<AnswerDto> flood =
                    List.of(choose(11L, 111L), choose(11L, 112L), choose(12L, 121L));

            assertThatThrownBy(
                            () ->
                                    service.submitAttempt(
                                            new QuizSubmissionDto(500L, flood), student.email()))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(attempt.getStatus()).isEqualTo("IN_PROGRESS");
            verify(attemptRepository, never()).save(any());
        }

        @Test
        void missingAnswerListIsRejected() {
            openAttempt(quiz(), student);

            assertThatThrownBy(
                            () ->
                                    service.submitAttempt(
                                            new QuizSubmissionDto(500L, null), student.email()))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        void allCorrectScoresExactlyTheMaximum() {
            openAttempt(quiz(), student);

            QuizResultDto result =
                    service.submitAttempt(
                            new QuizSubmissionDto(
                                    500L, List.of(choose(11L, 111L), choose(12L, 121L))),
                            student.email());

            assertThat(result.score()).isEqualByComparingTo(result.maxScore());
            assertThat(result.maxScore()).isEqualByComparingTo(BigDecimal.valueOf(2));
        }

        @Test
        void optionOfAnotherQuestionScoresNothing() {
            openAttempt(quiz(), student);

            QuizResultDto result =
                    service.submitAttempt(
                            new QuizSubmissionDto(500L, List.of(choose(11L, 121L))),
                            student.email());

            assertThat(result.score()).isEqualByComparingTo("0");
        }

        // ── multiple choice ──

        private QuizResultDto submitMultiChoice(AnswerDto answer) {
            QuizEntity quiz = quiz();
            quiz.getQuestions().add(multiChoice(quiz));
            openAttempt(quiz, student);
            return service.submitAttempt(
                    new QuizSubmissionDto(500L, List.of(answer)), student.email());
        }

        @Test
        void tickingExactlyTheCorrectOptionsScoresFullPoints() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 131L, 133L));

            assertThat(result.score()).isEqualByComparingTo("2");
        }

        @Test
        void correctOptionsTickedInAnotherOrderStillScore() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 133L, 131L));

            assertThat(result.score()).isEqualByComparingTo("2");
        }

        @Test
        void missingACorrectOptionScoresNothing() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 131L));

            assertThat(result.score()).isEqualByComparingTo("0");
        }

        @Test
        void anExtraWrongOptionScoresNothing() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 131L, 133L, 132L));

            assertThat(result.score()).isEqualByComparingTo("0");
        }

        @Test
        void tickingEveryOptionScoresNothing() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 131L, 132L, 133L, 134L));

            assertThat(result.score()).isEqualByComparingTo("0");
        }

        @Test
        void repeatsAndOptionsOfOtherQuestionsAreIgnored() {
            QuizResultDto result = submitMultiChoice(ordered(13L, 131L, 133L, 131L, 121L));

            assertThat(result.score()).isEqualByComparingTo("2");
        }

        @Test
        void oneCorrectOptionSentAsASingleChoiceScoresNothing() {
            QuizResultDto result = submitMultiChoice(choose(13L, 131L));

            assertThat(result.score()).isEqualByComparingTo("0");
        }

        @Test
        void teacherReviewShowsTheTickedOptions() {
            submitMultiChoice(ordered(13L, 133L, 131L));

            QuestionReviewDto review =
                    service.getAttemptReview(500L).questions().stream()
                            .filter(q -> q.questionId() == 13L)
                            .findFirst()
                            .orElseThrow();

            assertThat(review.options())
                    .filteredOn(OptionReviewDto::isSelected)
                    .extracting(OptionReviewDto::id)
                    .containsExactlyInAnyOrder(131L, 133L);
            assertThat(review.isCorrect()).isTrue();
        }

        // ── drag and drop ──

        private QuizResultDto submitDragDrop(AnswerDto answer) {
            QuizEntity quiz = quiz();
            quiz.getQuestions().add(dragDrop(quiz));
            openAttempt(quiz, student);
            return service.submitAttempt(
                    new QuizSubmissionDto(500L, List.of(answer)), student.email());
        }

        @Test
        void dragDropScoresWhenEachBlankHoldsItsItemDespiteDistractors() {
            QuizResultDto result = submitDragDrop(ordered(14L, 141L, 142L));

            assertThat(result.score()).isEqualByComparingTo("1");
        }

        @Test
        void dragDropWithSwappedItemsScoresNothing() {
            QuizResultDto result = submitDragDrop(ordered(14L, 142L, 141L));

            assertThat(result.score()).isEqualByComparingTo("0");
        }
    }

    // ── Pass mark is a percentage of the maximum, not raw points ────────────

    @Nested
    class Passing {

        private QuizResultDto submit(AnswerDto... answers) {
            return service.submitAttempt(
                    new QuizSubmissionDto(500L, List.of(answers)), student.email());
        }

        @Test
        void fullMarksOnATwoPointQuizPasses() {
            QuizEntity quiz = quiz();
            quiz.setPassingScore(50);
            openAttempt(quiz, student);

            QuizResultDto result = submit(choose(11L, 111L), choose(12L, 121L));

            assertThat(result.score()).isEqualByComparingTo("2");
            assertThat(result.passed()).isTrue();
            assertThat(result.awaitingGrading()).isFalse();
        }

        @Test
        void halfMarksMeetAFiftyPercentThreshold() {
            QuizEntity quiz = quiz();
            quiz.setPassingScore(50);
            openAttempt(quiz, student);

            QuizResultDto result = submit(choose(11L, 111L), choose(12L, 122L));

            assertThat(result.score()).isEqualByComparingTo("1");
            assertThat(result.passed()).isTrue();
        }

        @Test
        void noMarksFail() {
            QuizEntity quiz = quiz();
            quiz.setPassingScore(50);
            openAttempt(quiz, student);

            QuizResultDto result = submit(choose(11L, 112L), choose(12L, 122L));

            assertThat(result.score()).isEqualByComparingTo("0");
            assertThat(result.passed()).isFalse();
        }

        @Test
        void zeroPointQuizDoesNotDivideByZero() {
            QuizEntity quiz = quiz();
            quiz.getQuestions().forEach(q -> q.setPoints(0));
            openAttempt(quiz, student);

            QuizResultDto result = submit(choose(11L, 111L), choose(12L, 121L));

            assertThat(result.maxScore()).isEqualByComparingTo("0");
            assertThat(result.passed()).isFalse();
        }

        @Test
        void teacherListAgreesWithTheSubmissionResult() {
            QuizEntity quiz = quiz();
            QuizAttemptEntity attempt = openAttempt(quiz, student);
            QuizResultDto result = submit(choose(11L, 111L), choose(12L, 121L));
            when(attemptRepository.findByQuizIdOrderByCompletedAtDesc(7L))
                    .thenReturn(List.of(attempt));

            List<QuizAttemptListDto> list = service.getAttemptsForQuiz(7L);

            assertThat(result.passed()).isTrue();
            assertThat(list).singleElement().extracting(QuizAttemptListDto::passed).isEqualTo(true);
        }

        @Test
        void thresholdIsComparedExactly() {
            // 57 / 100 * 100 in doubles is 56.99999999999999.
            assertThat(
                            QuizEngineService.isPassing(
                                    BigDecimal.valueOf(57), BigDecimal.valueOf(100), 57))
                    .isTrue();
            assertThat(QuizEngineService.isPassing(BigDecimal.ONE, BigDecimal.valueOf(3), 34))
                    .isFalse();
        }

        @ParameterizedTest
        @ValueSource(strings = {"FREE_TEXT", "CODE"})
        void writtenAnswersLeaveTheVerdictToTheTeacher(String type) {
            QuizEntity quiz = quiz();
            QuizQuestionEntity written = new QuizQuestionEntity();
            written.setId(13L);
            written.setQuiz(quiz);
            written.setText("Explain");
            written.setType(type);
            written.setPoints(8);
            quiz.getQuestions().add(written);
            openAttempt(quiz, student);

            QuizResultDto result =
                    submit(
                            choose(11L, 111L),
                            choose(12L, 121L),
                            new AnswerDto(13L, null, "My answer", null));

            assertThat(result.awaitingGrading()).isTrue();
            assertThat(result.passed()).isNull();
            assertThat(result.score()).isEqualByComparingTo("2");
            assertThat(result.maxScore()).isEqualByComparingTo("10");
        }
    }

    // ── L-8: submission errors ───────────────────────────────────────────────

    @Nested
    class SubmissionErrors {

        @Test
        void someoneElsesAttemptIsForbidden() {
            openAttempt(quiz(), classmate);

            assertThatThrownBy(
                            () ->
                                    service.submitAttempt(
                                            new QuizSubmissionDto(500L, List.of()),
                                            student.email()))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        }

        @Test
        void submittingACompletedAttemptAgainIsAConflict() {
            QuizAttemptEntity attempt = openAttempt(quiz(), student);
            attempt.setStatus("COMPLETED");

            assertThatThrownBy(
                            () ->
                                    service.submitAttempt(
                                            new QuizSubmissionDto(500L, List.of()),
                                            student.email()))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.CONFLICT));
        }

        @Test
        void missingAttemptIdIsABadRequest() {
            assertThatThrownBy(
                            () ->
                                    service.submitAttempt(
                                            new QuizSubmissionDto(null, List.of()),
                                            student.email()))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    // ── H-2: who may start ───────────────────────────────────────────────────

    @Nested
    class Starting {

        @Test
        void studentStartsAPublishedQuizOfTheirCourse() {
            quiz();

            StudentQuizViewDto view = service.startAttempt(7L, student.email(), null);

            assertThat(view.attemptId()).isEqualTo(500L);
            verify(attemptRepository).save(any(QuizAttemptEntity.class));
        }

        @Test
        void unpublishedQuizDoesNotExistForStudents() {
            quiz().setStatus("DRAFT");

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(NotFoundException.class);
            verify(attemptRepository, never()).save(any());
        }

        @Test
        void studentOutsideTheCourseGetsNotFound() {
            quiz();
            when(membership.isMember(10L, student)).thenReturn(false);

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(NotFoundException.class);
            verify(attemptRepository, never()).save(any());
        }

        @Test
        void quizAssignedToOtherClassesIsForbidden() {
            QuizEntity quiz = quiz();
            quiz.getClassIds().add(100L);
            directory.add(person(1, "student@test.com", 200L, "STUDENT"));

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        }

        @Test
        void studentWithoutAClassCannotStartAClassRestrictedQuiz() {
            quiz().getClassIds().add(100L);

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        }

        @Test
        void studentOfAnAssignedClassMayStart() {
            quiz().getClassIds().add(100L);
            directory.add(person(1, "student@test.com", 100L, "STUDENT"));

            assertThatCode(() -> service.startAttempt(7L, student.email(), null))
                    .doesNotThrowAnyException();
        }

        @Test
        void quizThatHasNotOpenedYetIsForbiddenWithAClearMessage() {
            quiz().setAvailableFrom(LocalDateTime.now(ZoneOffset.UTC).plusDays(1));

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN))
                    .hasMessageContaining("not open yet");
        }

        @Test
        void closedQuizIsForbiddenWithAClearMessage() {
            quiz().setAvailableTo(LocalDateTime.now(ZoneOffset.UTC).minusDays(1));

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN))
                    .hasMessageContaining("closed");
        }

        @Test
        void quizInsideItsWindowCanBeStarted() {
            QuizEntity quiz = quiz();
            quiz.setAvailableFrom(LocalDateTime.now(ZoneOffset.UTC).minusHours(1));
            quiz.setAvailableTo(LocalDateTime.now(ZoneOffset.UTC).plusHours(1));

            assertThatCode(() -> service.startAttempt(7L, student.email(), null))
                    .doesNotThrowAnyException();
        }

        @Test
        void attemptStartedInTimeCanBeResumedAfterTheQuizCloses() {
            QuizEntity quiz = quiz();
            quiz.setAvailableTo(LocalDateTime.now(ZoneOffset.UTC).minusMinutes(1));
            QuizAttemptEntity running = openAttempt(quiz, student);
            when(attemptRepository.findByQuizIdAndUserIdAndStatus(7L, 1L, "IN_PROGRESS"))
                    .thenReturn(Optional.of(running));

            StudentQuizViewDto view = service.startAttempt(7L, student.email(), null);

            assertThat(view.attemptId()).isEqualTo(500L);
            verify(attemptRepository, never()).save(any());
        }

        @Test
        void resumingStillRequiresBelongingToTheCourse() {
            QuizEntity quiz = quiz();
            QuizAttemptEntity running = openAttempt(quiz, student);
            lenient()
                    .when(attemptRepository.findByQuizIdAndUserIdAndStatus(7L, 1L, "IN_PROGRESS"))
                    .thenReturn(Optional.of(running));
            when(membership.isMember(10L, student)).thenReturn(false);

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(NotFoundException.class);
        }

        @Test
        void teacherPreviewSkipsTheStudentRules() {
            QuizEntity quiz = quiz();
            quiz.setStatus("DRAFT");
            quiz.setAvailableTo(LocalDateTime.now(ZoneOffset.UTC).minusDays(1));
            quiz.getClassIds().add(100L);

            assertThatCode(() -> service.startAttempt(7L, teacher.email(), null))
                    .doesNotThrowAnyException();
        }

        @Test
        void maxAttemptsStillApplies() {
            quiz().setMaxAttempts(1);
            when(attemptRepository.countByQuizIdAndUserId(7L, 1L)).thenReturn(1);

            assertThatThrownBy(() -> service.startAttempt(7L, student.email(), null))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.CONFLICT));
        }
    }

    // ── M-2: access password throttling ──────────────────────────────────────

    @Nested
    class AccessPassword {

        private QuizEntity protectedQuiz() {
            QuizEntity quiz = quiz();
            quiz.setPassword(ENCODER.encode("open-sesame"));
            return quiz;
        }

        private HttpStatus attempt(UserSummary who, String password) {
            try {
                service.startAttempt(7L, who.email(), password);
                return HttpStatus.OK;
            } catch (ResponseStatusException e) {
                return statusOf(e);
            }
        }

        @Test
        void wrongPasswordIsForbidden() {
            protectedQuiz();

            assertThat(attempt(student, "guess")).isEqualTo(HttpStatus.FORBIDDEN);
        }

        @Test
        void fiveWrongPasswordsLockTheQuizEvenForTheRightOne() {
            protectedQuiz();

            List<HttpStatus> results = new ArrayList<>();
            for (int i = 0; i < 5; i++) {
                results.add(attempt(student, "guess" + i));
            }

            assertThat(results).containsOnly(HttpStatus.FORBIDDEN);
            assertThat(attempt(student, "open-sesame")).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
            verify(attemptRepository, never()).save(any());
        }

        @Test
        void lockIsPerStudent() {
            protectedQuiz();
            for (int i = 0; i < 5; i++) {
                attempt(student, "guess" + i);
            }

            assertThat(attempt(classmate, "open-sesame")).isEqualTo(HttpStatus.OK);
        }

        @Test
        void correctPasswordClearsEarlierMistakes() {
            protectedQuiz();

            List<HttpStatus> results = new ArrayList<>();
            for (int round = 0; round < 2; round++) {
                for (int i = 0; i < 4; i++) {
                    results.add(attempt(student, "guess" + i));
                }
                results.add(attempt(student, "open-sesame"));
            }

            List<HttpStatus> expectedRound =
                    new ArrayList<>(Collections.nCopies(4, HttpStatus.FORBIDDEN));
            expectedRound.add(HttpStatus.OK);
            List<HttpStatus> expected = new ArrayList<>(expectedRound);
            expected.addAll(expectedRound);
            assertThat(results).isEqualTo(expected);
        }

        @Test
        void missingPasswordIsNotCountedAsAGuess() {
            protectedQuiz();
            for (int i = 0; i < 10; i++) {
                assertThat(attempt(student, " ")).isEqualTo(HttpStatus.FORBIDDEN);
            }

            assertThat(attempt(student, "open-sesame")).isEqualTo(HttpStatus.OK);
        }
    }
}
