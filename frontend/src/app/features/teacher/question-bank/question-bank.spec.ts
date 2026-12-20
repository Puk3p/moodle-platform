import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { QuestionBankComponent } from './question-bank';

describe('QuestionBank', () => {
  let component: QuestionBankComponent;
  let fixture: ComponentFixture<QuestionBankComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuestionBankComponent],
      providers: [provideHttpClient(), provideRouter([])],
    })
    .compileComponents();

    fixture = TestBed.createComponent(QuestionBankComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe("a question's image", () => {
    const question = (id: string, imageUrl: string | null) => ({
      id, text: 'What?', tags: [], type: 'Single Choice', difficulty: 'Easy', categoryId: '3',
      options: [], imageUrl,
    });
    const thumbnail = () => {
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('.img-thumbnail') as HTMLImageElement | null;
    };

    it('is shown when the question is edited', () => {
      component.onEditQuestion(question('5', 'data:image/gif;base64,R0lGODlhAQABAAAAACw='));
      expect(thumbnail()?.getAttribute('src')).toBe('data:image/gif;base64,R0lGODlhAQABAAAAACw=');

      component.onEditQuestion(question('6', null));
      expect(thumbnail()).toBeNull();
    });

    it('is shown again when a replacement is dropped', () => {
      component.onEditQuestion(question('5', 'data:saved'));
      component.selectedFile = new File(['x'], 'other.png');
      component.previewUrl = 'data:other';

      component.removeFile();

      expect(component.selectedFile).toBeNull();
      expect(component.previewUrl).toBe('data:saved');
    });

    it('chosen for one question is not carried over to the next one edited', () => {
      component.onEditQuestion(question('5', null));
      component.selectedFile = new File(['x'], 'for-five.png');

      component.onEditQuestion(question('6', null));

      expect(component.selectedFile).toBeNull();
    });
  });
});
