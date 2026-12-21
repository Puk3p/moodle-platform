package moodlev2.identity.web.admin.dto;

import jakarta.validation.constraints.NotNull;
import moodlev2.identity.api.Role;

/**
 * @param role {@code TEACHER} or {@code STUDENT}; anything else is refused
 */
public record ChangeRoleRequest(@NotNull Role role) {}
