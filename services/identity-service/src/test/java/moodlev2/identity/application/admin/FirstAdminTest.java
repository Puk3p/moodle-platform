package moodlev2.identity.application.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import moodlev2.identity.api.Role;
import moodlev2.identity.domain.user.ports.PasswordHasherPort;
import moodlev2.identity.infrastructure.persistence.SpringDataUserRepository;
import moodlev2.identity.infrastructure.persistence.entity.UserEntity;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class FirstAdminTest {

    private final SpringDataUserRepository users = mock(SpringDataUserRepository.class);
    private final PasswordHasherPort hasher = mock(PasswordHasherPort.class);

    @Test
    void createsAnActiveAdministratorWithANormalizedEmail() {
        when(hasher.hash("Start-1234")).thenReturn("hashed");

        start(" Admin@School.RO ", "Start-1234");

        ArgumentCaptor<UserEntity> saved = ArgumentCaptor.forClass(UserEntity.class);
        verify(users).save(saved.capture());
        assertThat(saved.getValue().getEmail()).isEqualTo("admin@school.ro");
        assertThat(saved.getValue().getPasswordHash()).isEqualTo("hashed");
        assertThat(saved.getValue().getRoles()).containsExactly(Role.ADMIN);
        assertThat(saved.getValue().isActive()).isTrue();
    }

    @Test
    void doesNothingWhenNotConfigured() {
        start("", "");

        verifyNoInteractions(users);
    }

    @Test
    void neverAddsASecondAdministrator() {
        when(users.existsByRolesContaining(Role.ADMIN)).thenReturn(true);

        start("admin@school.ro", "Start-1234");

        verify(users, never()).save(any());
    }

    @Test
    void doesNotTakeOverAnAccountSomeoneRegistered() {
        when(users.existsByEmail("admin@school.ro")).thenReturn(true);

        assertThatThrownBy(() -> start("admin@school.ro", "Start-1234"))
                .isInstanceOf(IllegalStateException.class);
        verify(users, never()).save(any());
    }

    @Test
    void refusesAWeakPassword() {
        assertThatThrownBy(() -> start("admin@school.ro", "short"))
                .isInstanceOf(IllegalArgumentException.class);
        verify(users, never()).save(any());
    }

    private void start(String email, String password) {
        new FirstAdmin(users, hasher, email, password).run(null);
    }
}
