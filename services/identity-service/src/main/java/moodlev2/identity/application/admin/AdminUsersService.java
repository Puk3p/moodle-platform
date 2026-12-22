package moodlev2.identity.application.admin;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.RequiredArgsConstructor;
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
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@RequiredArgsConstructor
public class AdminUsersService {

    private final SpringDataUserRepository userRepository;
    private final ClassRepository classRepository;
    private final ApplicationEventPublisher events;
    private final SessionService sessionService;

    /** Every account this screen can change: students and teachers, never administrators. */
    @Transactional(readOnly = true)
    public List<AdminStudentDto> getStudentsAndTeachers() {
        return userRepository.findAll().stream()
                .filter(u -> !u.getRoles().contains(Role.ADMIN))
                .filter(u -> isTeacher(u) || u.getRoles().contains(Role.STUDENT))
                .map(this::mapToDto)
                .toList();
    }

    /**
     * Edits a user's name, email and class (students only). A new email must be free; when it
     * changes, other modules that refer to the user by email follow it (see {@link
     * UserEmailChangedEvent}) and every session is signed out, since open sessions and sockets
     * still carry the old address.
     */
    @Transactional
    public void updateStudent(Long id, UpdateStudentRequest request, String actorEmail) {
        UserEntity user = findManageable(id, actorEmail);
        if (request.classId() != null && isTeacher(user)) {
            throw new IllegalArgumentException("Only students can be placed in a class.");
        }

        String oldEmail = user.getEmail();
        String newEmail = normalizeEmail(request.email());
        boolean emailChanged = !newEmail.equals(oldEmail);

        if (emailChanged
                && userRepository
                        .findByEmail(newEmail)
                        .filter(other -> !other.getId().equals(user.getId()))
                        .isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That email is already in use.");
        }

        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user.setEmail(newEmail);

        if (request.classId() != null) {
            ClassEntity clazz =
                    classRepository
                            .findById(request.classId())
                            .orElseThrow(() -> new NotFoundException("Class not found"));
            user.setClazz(clazz);
        } else {
            user.setClazz(null);
        }

        userRepository.save(user);

        if (emailChanged) {
            events.publishEvent(new UserEmailChangedEvent(user.getId(), oldEmail, newEmail));
            sessionService.revokeAll(user.getId());
        }
    }

    /**
     * Makes a student a teacher, or a teacher a student again. The user holds exactly that role
     * afterwards; administrators are never made here.
     *
     * <p>A new teacher leaves their class, since everyone in a class counts as a student of its
     * courses. Every session is signed out: that also evicts the gateway's cached tokens and closes
     * open sockets, so the old role ends at once, and the next sign-in loads the new role's pages.
     *
     * <p>The courses of a former teacher stay theirs in academic-service, which other teachers can
     * go on managing. This service knows nothing about courses; the admin page looks them up and
     * warns first.
     */
    @Transactional
    public void changeRole(Long id, Role role, String actorEmail) {
        if (role != Role.TEACHER && role != Role.STUDENT) {
            throw new IllegalArgumentException("The role must be TEACHER or STUDENT.");
        }
        UserEntity user = findManageable(id, actorEmail);
        if (Set.of(role).equals(user.getRoles())) {
            return;
        }

        user.setRoles(new HashSet<>(Set.of(role)));
        if (role == Role.TEACHER) {
            user.setClazz(null);
        }
        userRepository.save(user);
        sessionService.revokeAll(user.getId());
    }

    /**
     * Removes the second factor, e.g. for a user who lost their device. Anyone already signed in
     * with the old factor is signed out, so the reset cannot be used to ride an existing session.
     */
    @Transactional
    public void disableTwoFactor(Long id, String actorEmail) {
        UserEntity user = findManageable(id, actorEmail);

        user.setTwoFaEnabled(false);
        user.setTwoFaSecret(null);
        userRepository.save(user);
        sessionService.revokeAll(user.getId());
    }

    /**
     * Deletes an account. Other modules remove what they keep about the person (see {@link
     * UserDeletedEvent}); chat, for one, must not hand the conversations to whoever registers that
     * address next.
     */
    @Transactional
    public void deleteUser(Long id, String actorEmail) {
        UserEntity user = findManageable(id, actorEmail);

        events.publishEvent(new UserDeletedEvent(user.getId(), user.getEmail()));
        sessionService.revokeAll(user.getId());
        userRepository.delete(user);
    }

    /**
     * This screen manages student and teacher accounts. An admin cannot use it on their own account
     * (they could lock themselves out) or on another admin's (one admin must not be able to take
     * over or remove another).
     */
    private UserEntity findManageable(Long id, String actorEmail) {
        UserEntity user =
                userRepository
                        .findById(id)
                        .orElseThrow(() -> new NotFoundException("User not found"));

        if (actorEmail != null && actorEmail.equalsIgnoreCase(user.getEmail())) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "You cannot change your own account here.");
        }
        if (user.getRoles() != null && user.getRoles().contains(Role.ADMIN)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Administrator accounts cannot be changed here.");
        }
        return user;
    }

    /** As everywhere else, a user holding TEACHER counts as a teacher even if also a student. */
    private static boolean isTeacher(UserEntity user) {
        return user.getRoles().contains(Role.TEACHER);
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private AdminStudentDto mapToDto(UserEntity user) {
        String className = (user.getClazz() != null) ? user.getClazz().getName() : "-";
        Long classId = (user.getClazz() != null) ? user.getClazz().getId() : null;

        return new AdminStudentDto(
                user.getId(),
                user.getFirstName(),
                user.getLastName(),
                user.getEmail(),
                className,
                classId,
                user.isTwoFaEnabled(),
                isTeacher(user) ? Role.TEACHER : Role.STUDENT);
    }
}
