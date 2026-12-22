import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';

import { QuestionBankService } from '../../../core/services/question-bank.service';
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

  describe('a new question after an edited one', () => {
    const edited = {
      id: '5', text: 'Old question?', tags: ['old-tag'], type: 'Multi Choice', difficulty: 'Hard',
      categoryId: '3', imageUrl: 'data:old',
      options: [{ text: 'Old A', isCorrect: true }, { text: 'Old B', isCorrect: true }, { text: 'Old C', isCorrect: false }],
    };
    let create: jasmine.Spy;
    let update: jasmine.Spy;
    let alert: jasmine.Spy;

    const click = (label: string) => {
      fixture.detectChanges();
      const buttons = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));
      const button = buttons.find((b) => b.textContent?.trim() === label);
      if (!button) throw new Error(`No "${label}" button on the page`);
      button.click();
      fixture.detectChanges();
    };
    const dialogTitle = () => fixture.nativeElement.querySelector('.modal-header h2')?.textContent;
    const fillIn = () => {
      component.newQuestion.text = 'New question?';
      component.newQuestion.categoryId = '7';
    };

    beforeEach(() => {
      const service = TestBed.inject(QuestionBankService);
      spyOn(service, 'getCategories').and.returnValue(of([]));
      spyOn(service, 'getQuestions').and.returnValue(of([]));
      create = spyOn(service, 'createQuestion').and.returnValue(of(undefined));
      update = spyOn(service, 'updateQuestion').and.returnValue(of(undefined));
      alert = spyOn(window, 'alert');
    });

    it('is created, with nothing of the edited one, when the edit was cancelled', () => {
      component.onEditQuestion(edited);
      click('Cancel');
      click('New Question');
      expect(dialogTitle()).toBe('Create New Question');

      fillIn();
      click('Create Question');

      expect(update).not.toHaveBeenCalled();
      expect(create).toHaveBeenCalledOnceWith({
        text: 'New question?',
        type: 'SINGLE_CHOICE',
        difficulty: 'EASY',
        categoryId: 7,
        tags: [],
        options: [{ text: '', isCorrect: false }, { text: '', isCorrect: false }],
      }, null);
      expect(alert).toHaveBeenCalledOnceWith('Question created!');
    });

    it('is created when the edit was saved', () => {
      component.onEditQuestion(edited);
      click('Save Changes');
      expect(update).toHaveBeenCalledOnceWith('5', jasmine.objectContaining({ text: 'Old question?' }), null);
      expect(alert).toHaveBeenCalledOnceWith('Question updated!');

      click('New Question');
      fillIn();
      click('Create Question');

      expect(update).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledTimes(1);
      expect(alert.calls.mostRecent().args).toEqual(['Question created!']);
    });

    it('does not change what is said about an edit still being saved', () => {
      const saving = new Subject<void>();
      update.and.returnValue(saving);
      component.onEditQuestion(edited);
      click('Save Changes');
      click('Cancel');
      click('New Question');

      saving.next();

      expect(alert).toHaveBeenCalledOnceWith('Question updated!');
    });
  });
});
