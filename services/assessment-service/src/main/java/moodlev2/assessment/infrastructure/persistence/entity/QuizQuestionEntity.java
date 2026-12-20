package moodlev2.assessment.infrastructure.persistence.entity;

import jakarta.persistence.*;
import java.util.ArrayList;
import java.util.List;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "quiz_questions")
@Getter
@Setter
@NoArgsConstructor
public class QuizQuestionEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "quiz_id")
    private QuizEntity quiz;

    @Column(nullable = false)
    private String text;

    @Column(nullable = false)
    private String type;

    private Integer points;

    @Column(name = "sort_order")
    private Integer sortOrder;

    /** The bank question's image when the quiz was created: "/uploads/{name}", or {@code null}. */
    @Column(name = "image_url")
    private String imageUrl;

    @OneToMany(mappedBy = "question", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC")
    private List<QuizOptionEntity> options = new ArrayList<>();

    public void addOption(QuizOptionEntity option) {
        options.add(option);
        option.setQuestion(this);
    }
}
