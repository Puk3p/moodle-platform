import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { QuizAttemptReviewComponent } from './quiz-attempt-review';

describe('QuizAttemptReview', () => {
  let component: QuizAttemptReviewComponent;
  let fixture: ComponentFixture<QuizAttemptReviewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuizAttemptReviewComponent],
      providers: [provideHttpClient(), provideRouter([])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(QuizAttemptReviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows the image of the questions that have one', () => {
    const question = (questionId: number, imageUrl: string | null) =>
      ({ questionId, text: 'Q', type: 'SINGLE_CHOICE', options: [], imageUrl });
    const image = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    component.data = { studentName: 'Ana Pop', questions: [question(1, image), question(2, null)] };
    component.isLoading = false;
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.question-card');
    expect(cards[0].querySelector('.q-image img').getAttribute('src')).toBe(image);
    expect(cards[1].querySelector('.q-image')).toBeNull();
  });
});
