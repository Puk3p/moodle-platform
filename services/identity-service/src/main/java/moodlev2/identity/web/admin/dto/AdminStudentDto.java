package moodlev2.identity.web.admin.dto;

import moodlev2.identity.api.Role;

/**
 * A student or teacher account, as the admin screen lists it.
 *
 * @param role {@code STUDENT} or {@code TEACHER}
 */
public record AdminStudentDto(
        Long id,
        String firstName,
        String lastName,
        String email,
        String className,
        Long classId,
        boolean twoFaEnabled,
        Role role) {}
