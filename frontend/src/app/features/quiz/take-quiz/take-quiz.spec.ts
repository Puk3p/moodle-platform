import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { StudentQuestion } from '../../../core/models/quiz-take.model';
import { TakeQuizComponent } from './take-quiz';

describe('TakeQuizComponent', () => {
  let component: TakeQuizComponent;
  let fixture: ComponentFixture<TakeQuizComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TakeQuizComponent],
      providers: [provideHttpClient(), provideRouter([])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(TakeQuizComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it("shows each question its own image, never the previous question's while loading", () => {
    const picture = (n: number) => `data:image/gif;base64,R0lGODlhAQABAAAAACw=#${n}`;
    const question = (id: number, imageUrl: string | null) =>
      ({ id, text: `Q${id}`, points: 1, type: 'SINGLE_CHOICE', options: [], imageUrl }) as StudentQuestion;
    const shown = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.q-image img') as HTMLImageElement | null;
    };
    component.questions = [question(1, picture(1)), question(2, picture(2)), question(3, null)];
    component.isLoading = false;

    const first = shown();
    expect(first?.getAttribute('src')).toBe(picture(1));

    component.nextQuestion();
    const second = shown();
    expect(second?.getAttribute('src')).toBe(picture(2));
    expect(second).not.toBe(first);

    component.nextQuestion();
    expect(shown()).toBeNull();
  });
});
