package moodlev2.identity.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * A new installation for real use: no sample accounts (their password is public), one administrator
 * from the settings. On a database of its own, since the one the other ITs share holds the samples.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class CleanInstallIT {

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws Exception {
        IntegrationTestBase.properties(registry);
        String grant =
                "GRANT ALL ON clean.* TO '" + IntegrationTestBase.MYSQL.getUsername() + "'@'%'";
        IntegrationTestBase.MYSQL.execInContainer(
                "mysql",
                "-uroot",
                "-p" + IntegrationTestBase.MYSQL.getPassword(),
                "-e",
                "CREATE DATABASE clean; " + grant);
        registry.add(
                "spring.datasource.url",
                () -> IntegrationTestBase.MYSQL.getJdbcUrl().replace("/identity", "/clean"));
        registry.add("spring.flyway.locations", () -> "classpath:db/migration");
        registry.add("app.first-admin.email", () -> "head@school.test");
        registry.add("app.first-admin.password", () -> "First-Pass-1");
    }

    @LocalServerPort int port;

    @Autowired JdbcTemplate jdbc;

    @Test
    void hasOnlyTheConfiguredAdministrator() {
        assertThat(jdbc.queryForList("SELECT email FROM users", String.class))
                .containsExactly("head@school.test");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM classes", Integer.class)).isZero();

        ApiClient api = new ApiClient("http://127.0.0.1:" + port);
        api.post("/api/auth/login", Map.of("email", "head@school.test", "password", "First-Pass-1"))
                .expect(200);
        api.get("/api/admin/students").expect(200);
    }
}
