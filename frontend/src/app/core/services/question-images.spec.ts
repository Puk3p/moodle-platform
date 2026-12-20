import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../config/api-endpoints';
import { QuestionBankService } from './question-bank.service';
import { QuizzesService } from './quizzes.service';

describe('question images', () => {
  const PATH = '/api/quizzes/questions/11/image';
  const questions = [{ id: 11, imageUrl: PATH }, { id: 12, imageUrl: null }];

  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const addresses = (view: { imageUrl?: string | null }[] | undefined) =>
    view?.map((q) => q.imageUrl);

  it('are addressed on the API when a quiz starts', () => {
    let shown: (string | null | undefined)[] | undefined;
    TestBed.inject(QuizzesService).startQuiz(7).subscribe((v) => (shown = addresses(v.questions)));
    http.expectOne(`${API_BASE_URL}/api/quizzes/7/start`).flush({ attemptId: 1, questions });

    expect(shown).toEqual([API_BASE_URL + PATH, null]);
  });

  it('are addressed on the API in an attempt review', () => {
    let shown: (string | null | undefined)[] | undefined;
    TestBed.inject(QuizzesService).getAttemptReview('5').subscribe((v) => (shown = addresses(v.questions)));
    http.expectOne(`${API_BASE_URL}/api/teacher/quizzes/attempts/5/review`).flush({ questions });

    expect(shown).toEqual([API_BASE_URL + PATH, null]);
  });

  it('are addressed on the API in the question bank', () => {
    let shown: (string | null | undefined)[] | undefined;
    TestBed.inject(QuestionBankService).getQuestions('0').subscribe((v) => (shown = addresses(v)));
    http.expectOne(`${API_BASE_URL}/api/question-bank/questions?categoryId=0`).flush(questions);

    expect(shown).toEqual([API_BASE_URL + PATH, null]);
  });
});
