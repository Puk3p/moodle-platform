package moodlev2.assessment.application.quiz;

import java.util.Set;
import lombok.RequiredArgsConstructor;
import moodlev2.assessment.clients.MembershipApi;
import moodlev2.assessment.clients.UserSummary;
import moodlev2.assessment.infrastructure.persistence.entity.QuizEntity;
import org.springframework.stereotype.Component;

/** Which quizzes a student may open. Staff are not limited by these rules. */
@Component
@RequiredArgsConstructor
public class QuizAccess {

    private final MembershipApi membership;

    /** A published quiz of a course the student belongs to. Others must look nonexistent. */
    boolean isVisibleTo(QuizEntity quiz, UserSummary student) {
        return quiz.isPublished() && membership.isMember(quiz.getCourseId(), student);
    }

    /** Not restricted to classes, or restricted to ones that include the student's. */
    boolean isAssignedTo(QuizEntity quiz, UserSummary student) {
        Set<Long> assigned = quiz.getClassIds();
        return assigned == null
                || assigned.isEmpty()
                || (student.classId() != null && assigned.contains(student.classId()));
    }
}
