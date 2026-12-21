package moodlev2.e2e;

import static moodlev2.e2e.CourseworkFlowE2E.findBy;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Admin account management. Today these are single transactions that reach into users, sessions and
 * chat; after the split they become events and a saga, so the observable outcome is pinned here
 * first.
 */
class AdminFlowE2E extends E2EBase {

    @Test
    void changingAStudentsEmailKeepsTheirChatAndSignsThemOut() {
        TestUser admin = admin();
        TestUser teacher = teacher();
        TestUser student = student();
        long classId = createClass(admin);
        placeInClass(admin, student, classId);
        createCourse(teacher, classId);

        student.api()
                .post(
                        "/api/chat/messages",
                        Map.of("recipient", teacher.email(), "content", "Before the rename"))
                .expect(201);

        String newEmail = "renamed-" + student.id() + "@it.test";
        JsonNode me = student.api().get("/api/users/me").expect(200).json();
        admin.api()
                .put(
                        "/api/admin/students/" + student.id(),
                        Map.of(
                                "firstName",
                                me.get("firstName").asText(),
                                "lastName",
                                "Renamed",
                                "email",
                                newEmail,
                                "classId",
                                classId))
                .ok();

        // Signed out everywhere; the new address works with the old password.
        student.api().get("/api/auth/session").expect(401);
        ApiClient renamed = login(newEmail, student.password());
        JsonNode session = renamed.get("/api/auth/session").expect(200).json();
        assertThat(session.get("email").asText()).isEqualTo(newEmail);

        // The conversation followed the account (messaging hears about it through Kafka).
        eventually(
                () ->
                        renamed.get("/api/chat/history").expect(200).body().contains(newEmail)
                                && teacher.api()
                                        .get("/api/chat/history")
                                        .expect(200)
                                        .body()
                                        .contains(newEmail));
        JsonNode history = renamed.get("/api/chat/history").expect(200).json();
        JsonNode message = findBy(history, "content", "Before the rename");
        assertThat(message.get("sender").asText()).isEqualTo(newEmail);
        JsonNode teacherView = teacher.api().get("/api/chat/history").expect(200).json();
        assertThat(findBy(teacherView, "content", "Before the rename").get("sender").asText())
                .isEqualTo(newEmail);

        JsonNode listed =
                findBy(
                        admin.api().get("/api/admin/students").expect(200).json(),
                        "email",
                        newEmail);
        assertThat(listed.get("lastName").asText()).isEqualTo("Renamed");
        assertThat(listed.get("classId").asLong()).isEqualTo(classId);
    }

    @Test
    void deletingAStudentRemovesTheirDataEverywhere() {
        TestUser admin = admin();
        TestUser teacher = teacher();
        TestUser student = student();
        long classId = createClass(admin);
        placeInClass(admin, student, classId);
        Course course = createCourse(teacher, classId);

        student.api()
                .post(
                        "/api/chat/messages",
                        Map.of(
                                "recipient",
                                teacher.email(),
                                "content",
                                "Delete me " + student.id()))
                .expect(201);

        Map<String, Object> parts = new LinkedHashMap<>();
        parts.put("courseCode", course.code());
        parts.put("moduleId", course.moduleId());
        parts.put("title", "Task " + course.code());
        parts.put("type", "Assignment");
        parts.put("isVisible", "true");
        parts.put("maxGrade", 10);
        parts.put("submissionType", "TEXT");
        teacher.api().multipart("POST", "/api/resources", parts).expect(200);
        long assignmentId =
                findBy(
                                teacher.api()
                                        .get("/api/courses/" + course.code() + "/resources")
                                        .expect(200)
                                        .json(),
                                "name",
                                "Task " + course.code())
                        .get("id")
                        .asLong();
        student.api()
                .multipart(
                        "POST",
                        "/api/assignments/submit",
                        Map.of("assignmentId", assignmentId, "textResponse", "done"))
                .expect(200);

        admin.api().delete("/api/admin/students/" + student.id()).expect(200);

        student.api().get("/api/auth/session").expect(401);
        anonymous()
                .post(
                        "/api/auth/login",
                        Map.of("email", student.email(), "password", student.password()))
                .expect(400);

        assertThat(admin.api().get("/api/admin/students").expect(200).body())
                .doesNotContain(student.email());
        eventually(
                () ->
                        !teacher.api()
                                .get("/api/chat/history")
                                .expect(200)
                                .body()
                                .contains("Delete me " + student.id()));
        assertThat(
                        teacher.api()
                                .get("/api/assignments/" + assignmentId + "/overview")
                                .expect(200)
                                .body())
                .doesNotContain(student.email());
        assertThat(
                        teacher.api()
                                .get("/api/courses/" + course.code() + "/students")
                                .expect(200)
                                .body())
                .doesNotContain(student.email());
    }

    /**
     * The gateway caches what it knows of a session, roles included. The teacher page is asked for
     * right before and right after each change, so an answer from the cache would show.
     */
    @Test
    void aRoleChangeAppliesAtOnceInEveryService() {
        TestUser admin = admin();
        TestUser user = student();
        placeInClass(admin, user, createClass(admin));
        String role = "/api/admin/students/" + user.id() + "/role";
        String taught = "/api/admin/teachers/" + user.id() + "/courses";
        user.api().get("/api/teacher/dashboard").expect(403);

        admin.api().put(role, Map.of("role", "TEACHER")).expect(200);

        signedOutSoon(user.api());
        TestUser teacher =
                new TestUser(
                        user.id(),
                        user.email(),
                        user.password(),
                        login(user.email(), user.password()));
        teacher.api().get("/api/teacher/dashboard").expect(200);
        JsonNode profile = teacher.api().get("/api/users/me").expect(200).json();
        assertThat(profile.get("role").asText()).isEqualTo("TEACHER");
        assertThat(admin.api().get(taught).expect(200).json()).isEmpty();

        Course course = createCourse(teacher, createClass(admin));
        assertThat(findBy(admin.api().get(taught).expect(200).json(), "code", course.code()))
                .isNotNull();

        admin.api().put(role, Map.of("role", "STUDENT")).expect(200);

        signedOutSoon(teacher.api());
        ApiClient again = login(user.email(), user.password());
        again.get("/api/teacher/dashboard").expect(403);
        // The course is still there for the other teachers.
        teacher().api().get("/api/courses/" + course.code() + "/edit").expect(200);
    }

    /** Through the gateway: well before its cache would have expired by itself (20 s). */
    private static void signedOutSoon(ApiClient client) {
        Instant start = Instant.now();
        eventually(() -> client.get("/api/teacher/dashboard").status() == 401);
        assertThat(Duration.between(start, Instant.now())).isLessThan(Duration.ofSeconds(5));
    }

    @Test
    void onlyAdminsManageAccounts() {
        TestUser teacher = teacher();
        TestUser student = student();
        teacher.api().get("/api/admin/students").expect(403);
        student.api().delete("/api/admin/students/" + teacher.id()).expect(403);
        student.api().post("/api/admin/classes", Map.of("name", "X1")).expect(403);
        anonymous().get("/api/courses").expect(401);
    }
}
