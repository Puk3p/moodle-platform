package moodlev2.assessment.it;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MySQLContainer;

/** V3 on a database in use: quizzes made before it get the images their questions were missing. */
class QuizQuestionImagesMigrationIT {

    @Test
    void existingQuizzesTakeTheImageOfTheOneBankQuestionTheyMatch() throws Exception {
        try (MySQLContainer<?> mysql =
                new MySQLContainer<>("mysql:8.0").withDatabaseName("assessment")) {
            mysql.start();
            FluentConfiguration flyway =
                    Flyway.configure()
                            .dataSource(
                                    mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword())
                            .locations("classpath:db/migration", "classpath:db/samples");
            flyway.target("2").load().migrate();

            try (Connection c =
                            DriverManager.getConnection(
                                    mysql.getJdbcUrl(), mysql.getUsername(), mysql.getPassword());
                    Statement db = c.createStatement()) {
                db.executeUpdate(
                        "INSERT INTO questions (text, type, difficulty, image_url) VALUES"
                                + " ('Which graph?', 'SINGLE_CHOICE', 'EASY', '/uploads/g.png'),"
                                + " ('which graph?', 'SINGLE_CHOICE', 'EASY', NULL),"
                                + " ('What is this?', 'SINGLE_CHOICE', 'EASY', '/uploads/a.png'),"
                                + " ('What is this?', 'SINGLE_CHOICE', 'EASY', '/uploads/b.png')");
                db.executeUpdate(
                        "INSERT INTO quiz_questions (id, quiz_id, text, type) VALUES"
                                + " (101, 1, 'Which graph?', 'SINGLE_CHOICE'),"
                                + " (102, 1, 'which graph?', 'SINGLE_CHOICE'),"
                                + " (103, 1, 'Which graph?', 'FREE_TEXT'),"
                                + " (104, 1, 'What is this?', 'SINGLE_CHOICE')");

                flyway.target("3").load().migrate();

                assertThat(imageOf(db, 101)).isEqualTo("/uploads/g.png");
                // Another question that differs only in case, and one of another type.
                assertThat(imageOf(db, 102)).isNull();
                assertThat(imageOf(db, 103)).isNull();
                // Two candidates: no image rather than possibly the wrong one.
                assertThat(imageOf(db, 104)).isNull();
            }
        }
    }

    private static String imageOf(Statement db, long id) throws Exception {
        try (ResultSet rs =
                db.executeQuery("SELECT image_url FROM quiz_questions WHERE id = " + id)) {
            assertThat(rs.next()).isTrue();
            return rs.getString(1);
        }
    }
}
