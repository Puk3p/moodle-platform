package moodlev2.identity.application.admin;

import java.util.EnumSet;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import moodlev2.identity.api.Role;
import moodlev2.identity.domain.user.ports.PasswordHasherPort;
import moodlev2.identity.infrastructure.persistence.SpringDataUserRepository;
import moodlev2.identity.infrastructure.persistence.entity.UserEntity;
import moodlev2.identity.shared.PasswordPolicy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates the administrator of a new installation, which has no sample accounts and no other way to
 * get one: registering always yields a student. Does nothing without an address, or once any
 * administrator exists, so leaving the settings in place cannot bring back a removed account or
 * reset a changed password.
 */
@Slf4j
@Component
public class FirstAdmin implements ApplicationRunner {

    private final SpringDataUserRepository users;
    private final PasswordHasherPort passwordHasher;
    private final String email;
    private final String password;

    public FirstAdmin(
            SpringDataUserRepository users,
            PasswordHasherPort passwordHasher,
            @Value("${app.first-admin.email:}") String email,
            @Value("${app.first-admin.password:}") String password) {
        this.users = users;
        this.passwordHasher = passwordHasher;
        this.email = email.trim().toLowerCase(Locale.ROOT);
        this.password = password;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (email.isEmpty() || users.existsByRolesContaining(Role.ADMIN)) {
            return;
        }
        if (users.existsByEmail(email)) {
            // Someone registered it: they, not the installer, know its password.
            throw new IllegalStateException(
                    "FIRST_ADMIN_EMAIL already belongs to an account that is not an administrator");
        }
        PasswordPolicy.validate(password);

        UserEntity admin = new UserEntity();
        admin.setEmail(email);
        admin.setPasswordHash(passwordHasher.hash(password));
        admin.setFirstName("Admin");
        admin.setLastName("User");
        admin.setRoles(EnumSet.of(Role.ADMIN));
        users.save(admin);
        log.info("Created the first administrator account");
    }
}
