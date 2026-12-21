package moodlev2.identity.application.admin;

import static moodlev2.identity.support.Fixtures.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import moodlev2.identity.api.Role;
import moodlev2.identity.api.UserDeletedEvent;
import moodlev2.identity.api.UserEmailChangedEvent;
import moodlev2.identity.application.auth.SessionService;
import moodlev2.identity.infrastructure.persistence.ClassRepository;
import moodlev2.identity.infrastructure.persistence.SpringDataUserRepository;
import moodlev2.identity.infrastructure.persistence.entity.ClassEntity;
import moodlev2.identity.infrastructure.persistence.entity.UserEntity;
import moodlev2.identity.shared.NotFoundException;
import moodlev2.identity.web.admin.dto.AdminStudentDto;
import moodlev2.identity.web.admin.dto.UpdateStudentRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class AdminUsersServiceTest {

    private static final String ACTOR = "admin@test.com";

    @Mock private SpringDataUserRepository userRepository;
    @Mock private ClassRepository classRepository;
    @Mock private ApplicationEventPublisher events;
    @Mock private SessionService sessionService;

    @InjectMocks private AdminUsersService service;

    private final UserEntity admin = user(1, ACTOR, Role.ADMIN);
    private final UserEntity otherAdmin = user(2, "admin2@test.com", Role.ADMIN, Role.TEACHER);
    private final UserEntity student = user(3, "student@test.com", Role.STUDENT);
    private final UserEntity classmate = user(4, "taken@test.com", Role.STUDENT);

    @BeforeEach
    void setUp() {
        for (UserEntity u : new UserEntity[] {admin, otherAdmin, student, classmate}) {
            lenient().when(userRepository.findById(u.getId())).thenReturn(Optional.of(u));
            lenient().when(userRepository.findByEmail(u.getEmail())).thenReturn(Optional.of(u));
        }
        lenient().when(userRepository.findByEmail("new@test.com")).thenReturn(Optional.empty());
    }

    private static UpdateStudentRequest edit(String email) {
        return new UpdateStudentRequest(" Ana ", " Pop ", email, null);
    }

    private UserEntity teacher() {
        UserEntity teacher = user(5, "teacher@test.com", Role.TEACHER);
        when(userRepository.findById(5L)).thenReturn(Optional.of(teacher));
        return teacher;
    }

    private static HttpStatus statusOf(Throwable t) {
        return HttpStatus.valueOf(((ResponseStatusException) t).getStatusCode().value());
    }

    // ── Refusals ─────────────────────────────────────────────────────────────

    @Test
    void adminCannotChangeOrDeleteThemselves() {
        assertThatThrownBy(() -> service.updateStudent(1L, edit(ACTOR), ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.disableTwoFactor(1L, ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.deleteUser(1L, "ADMIN@test.com"))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.changeRole(1L, Role.STUDENT, ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));

        verify(userRepository, never()).save(any());
        verify(userRepository, never()).delete(any());
        verifyNoInteractions(sessionService, events);
    }

    @Test
    void anotherAdministratorIsOffLimits() {
        assertThatThrownBy(() -> service.updateStudent(2L, edit("new@test.com"), ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.disableTwoFactor(2L, ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.deleteUser(2L, ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));
        assertThatThrownBy(() -> service.changeRole(2L, Role.STUDENT, ACTOR))
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.FORBIDDEN));

        assertThat(otherAdmin.getEmail()).isEqualTo("admin2@test.com");
        assertThat(otherAdmin.getRoles()).containsExactlyInAnyOrder(Role.ADMIN, Role.TEACHER);
        verify(userRepository, never()).delete(any());
        verifyNoInteractions(sessionService, events);
    }

    @Test
    void unknownUserIsNotFound() {
        when(userRepository.findById(99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.deleteUser(99L, ACTOR))
                .isInstanceOf(NotFoundException.class);
    }

    // ── Editing ──────────────────────────────────────────────────────────────

    @Test
    void emailIsTrimmedAndLowerCased() {
        service.updateStudent(3L, edit("  New@Test.COM "), ACTOR);

        assertThat(student.getEmail()).isEqualTo("new@test.com");
        assertThat(student.getFirstName()).isEqualTo("Ana");
        assertThat(student.getLastName()).isEqualTo("Pop");
    }

    @Test
    void emailOwnedBySomeoneElseIsAConflict() {
        assertThatThrownBy(() -> service.updateStudent(3L, edit("Taken@test.com"), ACTOR))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(t -> assertThat(statusOf(t)).isEqualTo(HttpStatus.CONFLICT));

        assertThat(student.getEmail()).isEqualTo("student@test.com");
        verify(userRepository, never()).save(any());
        verifyNoInteractions(sessionService, events);
    }

    @Test
    void changingTheEmailMovesChatHistoryAndSignsTheUserOut() {
        service.updateStudent(3L, edit("new@test.com"), ACTOR);

        verify(events)
                .publishEvent(new UserEmailChangedEvent(3L, "student@test.com", "new@test.com"));
        verify(sessionService).revokeAll(3L);
    }

    @Test
    void keepingTheEmailTouchesNeitherChatNorSessions() {
        service.updateStudent(3L, edit("student@test.com"), ACTOR);

        verify(userRepository).save(student);
        verifyNoInteractions(sessionService, events);
    }

    @Test
    void aTeacherCannotBePlacedInAClass() {
        UserEntity teacher = teacher();

        assertThatThrownBy(
                        () ->
                                service.updateStudent(
                                        5L,
                                        new UpdateStudentRequest("Ana", "Pop", "new@test.com", 7L),
                                        ACTOR))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(teacher.getEmail()).isEqualTo("teacher@test.com");
        assertThat(teacher.getClazz()).isNull();
        verify(userRepository, never()).save(any());
    }

    // ── Listing ──────────────────────────────────────────────────────────────

    @Test
    void studentsAndTeachersAreListedButNotAdministrators() {
        UserEntity both = user(6, "both@test.com", Role.STUDENT, Role.TEACHER);
        UserEntity none = user(7, "none@test.com");
        when(userRepository.findAll())
                .thenReturn(
                        List.of(
                                admin,
                                otherAdmin,
                                student,
                                user(5, "t@test.com", Role.TEACHER),
                                both,
                                none));

        assertThat(service.getStudentsAndTeachers())
                .extracting(AdminStudentDto::id, AdminStudentDto::role)
                .containsExactly(
                        tuple(3L, Role.STUDENT), tuple(5L, Role.TEACHER), tuple(6L, Role.TEACHER));
    }

    // ── Role ─────────────────────────────────────────────────────────────────

    @Test
    void aStudentMadeATeacherLeavesTheirClassAndIsSignedOut() {
        student.setClazz(new ClassEntity());

        service.changeRole(3L, Role.TEACHER, ACTOR);

        assertThat(student.getRoles()).containsExactly(Role.TEACHER);
        assertThat(student.getClazz()).isNull();
        verify(userRepository).save(student);
        verify(sessionService).revokeAll(3L);
    }

    @Test
    void aTeacherMadeAStudentAgainIsSignedOut() {
        UserEntity teacher = teacher();

        service.changeRole(5L, Role.STUDENT, ACTOR);

        assertThat(teacher.getRoles()).containsExactly(Role.STUDENT);
        verify(userRepository).save(teacher);
        verify(sessionService).revokeAll(5L);
    }

    @Test
    void someoneHoldingBothRolesKeepsOnlyTheChosenOne() {
        UserEntity both = user(6, "both@test.com", Role.STUDENT, Role.TEACHER);
        when(userRepository.findById(6L)).thenReturn(Optional.of(both));

        service.changeRole(6L, Role.STUDENT, ACTOR);

        assertThat(both.getRoles()).containsExactly(Role.STUDENT);
        verify(sessionService).revokeAll(6L);
    }

    @Test
    void choosingTheRoleSomeoneAlreadyHasChangesNothing() {
        ClassEntity clazz = new ClassEntity();
        student.setClazz(clazz);

        service.changeRole(3L, Role.STUDENT, ACTOR);

        assertThat(student.getClazz()).isSameAs(clazz);
        verify(userRepository, never()).save(any());
        verifyNoInteractions(sessionService, events);
    }

    @Test
    void nobodyIsMadeAnAdministrator() {
        for (Role refused : new Role[] {Role.ADMIN, null}) {
            assertThatThrownBy(() -> service.changeRole(3L, refused, ACTOR))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        assertThat(student.getRoles()).containsExactly(Role.STUDENT);
        verify(userRepository, never()).save(any());
        verifyNoInteractions(sessionService, events);
    }

    // ── 2FA reset and deletion ───────────────────────────────────────────────

    @Test
    void disablingTwoFactorSignsTheUserOutEverywhere() {
        student.setTwoFaEnabled(true);
        student.setTwoFaSecret("SECRET");

        service.disableTwoFactor(3L, ACTOR);

        assertThat(student.isTwoFaEnabled()).isFalse();
        assertThat(student.getTwoFaSecret()).isNull();
        verify(sessionService).revokeAll(3L);
    }

    @Test
    void deletingAUserRemovesTheirChatHistoryAndSessions() {
        service.deleteUser(3L, ACTOR);

        InOrder order = inOrder(events, sessionService, userRepository);
        order.verify(events).publishEvent(new UserDeletedEvent(3L, "student@test.com"));
        order.verify(sessionService).revokeAll(3L);
        order.verify(userRepository).delete(student);
    }

    @Test
    void teachersCanStillBeManaged() {
        UserEntity teacher = teacher();

        service.deleteUser(5L, ACTOR);

        verify(userRepository).delete(teacher);
        verify(events).publishEvent(new UserDeletedEvent(5L, "teacher@test.com"));
        verify(events, never()).publishEvent(any(UserEmailChangedEvent.class));
        verify(sessionService).revokeAll(5L);
    }
}
