package moodlev2.academic.web.course;

import java.util.List;
import lombok.RequiredArgsConstructor;
import moodlev2.academic.api.CourseSummary;
import moodlev2.academic.api.MembershipApi;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** What the account administration page needs to know about courses. */
@RestController
@RequestMapping("/api/admin/teachers")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminCoursesController {

    private final MembershipApi membership;

    /** The courses that would lose their teacher if this account stopped being one. */
    @GetMapping("/{teacherId}/courses")
    public List<CourseSummary> coursesTaughtBy(@PathVariable long teacherId) {
        return membership.coursesTaughtBy(teacherId);
    }
}
