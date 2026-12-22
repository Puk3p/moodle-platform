package moodlev2.assessment.infrastructure.persistence;

import moodlev2.assessment.infrastructure.persistence.entity.QuizQuestionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface QuizQuestionRepository extends JpaRepository<QuizQuestionEntity, Long> {}
