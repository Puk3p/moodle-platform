import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { API_BASE_URL } from '../../../core/config/api-endpoints';
import { AdminStudent } from '../../../core/models/admin-student.model';
import { AdminStudentsComponent } from './admin-students';

const ACCOUNTS = `${API_BASE_URL}/api/admin/students`;
const taughtBy = (id: number) => `${API_BASE_URL}/api/admin/teachers/${id}/courses`;

const ana: AdminStudent = {
  id: 1, firstName: 'Ana', lastName: 'Pop', email: 'ana@school.test',
  className: '1209A', classId: 7, twoFaEnabled: false, role: 'STUDENT',
};
const dan: AdminStudent = {
  id: 2, firstName: 'Dan', lastName: 'Rus', email: 'dan@school.test',
  className: '-', classId: null, twoFaEnabled: false, role: 'TEACHER',
};

describe('AdminStudentsComponent', () => {
  let component: AdminStudentsComponent;
  let fixture: ComponentFixture<AdminStudentsComponent>;
  let http: HttpTestingController;
  let confirmed: jasmine.Spy;
  let alerted: jasmine.Spy;

  const page = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(page().querySelectorAll<HTMLElement>('tbody tr.hover-row'));
  const rowOf = (user: AdminStudent) => rows().find((r) => r.textContent!.includes(user.email))!;
  const button = (user: AdminStudent, title: string) =>
    rowOf(user).querySelector<HTMLButtonElement>(`button[title="${title}"]`);

  function load(accounts: AdminStudent[]) {
    http.expectOne({ method: 'GET', url: ACCOUNTS }).flush(accounts.map((a) => ({ ...a })));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    confirmed = spyOn(window, 'confirm').and.returnValue(true);
    alerted = spyOn(window, 'alert');

    await TestBed.configureTestingModule({
      imports: [AdminStudentsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    })
    .compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminStudentsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(`${API_BASE_URL}/api/classes/list`).flush([{ id: 7, name: '1209A' }]);
    load([ana, dan]);
  });

  afterEach(() => http.verify());

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('lists teachers next to students, each with the change they can get', () => {
    expect(rowOf(ana).textContent).toContain('1209A');
    expect(rowOf(ana).textContent).not.toContain('Teacher');
    expect(button(ana, 'Make teacher')).not.toBeNull();
    expect(button(ana, 'Make student')).toBeNull();

    expect(rowOf(dan).textContent).toContain('Teacher');
    expect(button(dan, 'Make student')).not.toBeNull();
    expect(button(dan, 'Make teacher')).toBeNull();
  });

  it('filters by role', () => {
    component.selectedRoleFilter = 'TEACHER';
    component.filterData();
    fixture.detectChanges();

    expect(rows().length).toBe(1);
    expect(rowOf(dan)).toBeDefined();
  });

  it('makes a student a teacher and reloads the list', () => {
    button(ana, 'Make teacher')!.click();

    expect(confirmed.calls.mostRecent().args[0]).toContain('will leave class 1209A');
    const change = http.expectOne({ method: 'PUT', url: `${ACCOUNTS}/1/role` });
    expect(change.request.body).toEqual({ role: 'TEACHER' });
    change.flush(null);

    load([{ ...ana, role: 'TEACHER', className: '-', classId: null }, dan]);
    expect(rowOf(ana).textContent).toContain('Teacher');
  });

  it('changes nothing when the administrator cancels', () => {
    confirmed.and.returnValue(false);

    button(ana, 'Make teacher')!.click();
    button(dan, 'Make student')!.click();
    http.expectOne(taughtBy(2)).flush([]);

    http.expectNone({ method: 'PUT' });
    expect(confirmed).toHaveBeenCalledTimes(2);
  });

  it('names the courses a teacher would leave before making them a student', () => {
    button(dan, 'Make student')!.click();
    http.expectOne(taughtBy(2)).flush([
      { id: 10, code: 'CS101', name: 'Programming' },
      { id: 11, code: 'MA202', name: 'Algebra' },
    ]);

    expect(confirmed.calls.mostRecent().args[0]).toContain('Dan Rus is still the teacher of: CS101, MA202.');
    const change = http.expectOne({ method: 'PUT', url: `${ACCOUNTS}/2/role` });
    expect(change.request.body).toEqual({ role: 'STUDENT' });
    change.flush(null);
    load([ana, { ...dan, role: 'STUDENT' }]);
  });

  it('does not warn about courses when the teacher has none', () => {
    button(dan, 'Make student')!.click();
    http.expectOne(taughtBy(2)).flush([]);

    expect(confirmed.calls.mostRecent().args[0]).not.toContain('still the teacher');
    http.expectOne({ method: 'PUT', url: `${ACCOUNTS}/2/role` }).flush(null);
    load([ana, { ...dan, role: 'STUDENT' }]);
  });

  it('leaves the teacher alone when their courses cannot be checked', () => {
    button(dan, 'Make student')!.click();
    http.expectOne(taughtBy(2)).flush(null, { status: 503, statusText: 'Service Unavailable' });

    expect(confirmed).not.toHaveBeenCalled();
    expect(alerted).toHaveBeenCalled();
    http.expectNone({ method: 'PUT' });
  });

  it('says why the server refused a change', () => {
    button(ana, 'Make teacher')!.click();
    http
      .expectOne({ method: 'PUT', url: `${ACCOUNTS}/1/role` })
      .flush({ error: 'Administrator accounts cannot be changed here.' }, { status: 403, statusText: 'Forbidden' });

    expect(alerted).toHaveBeenCalledWith('Administrator accounts cannot be changed here.');
  });

  it('names the courses of a teacher before deleting them, and asks nothing extra for a student', () => {
    button(dan, 'Delete')!.click();
    http.expectOne(taughtBy(2)).flush([{ id: 10, code: 'CS101', name: 'Programming' }]);
    expect(confirmed.calls.mostRecent().args[0]).toContain('still the teacher of: CS101.');
    http.expectOne({ method: 'DELETE', url: `${ACCOUNTS}/2` }).flush(null);

    button(ana, 'Delete')!.click();
    http.expectOne({ method: 'DELETE', url: `${ACCOUNTS}/1` }).flush(null);
  });

  it('clears a class left on a teacher when they are edited', () => {
    component.openEditModal({ ...dan, className: '1209A', classId: 7 });
    component.saveStudent();

    const edit = http.expectOne({ method: 'PUT', url: `${ACCOUNTS}/2` });
    expect(edit.request.body.classId).toBeNull();
    edit.flush(null);
    load([ana, dan]);
  });

  it('offers a class only when editing a student', () => {
    button(ana, 'Edit')!.click();
    fixture.detectChanges();
    expect(page().querySelector('.modal-header')!.textContent).toContain('Edit Student');
    expect(page().querySelector('.modal-body')!.textContent).toContain('Assign Class');
    component.closeModal();
    fixture.detectChanges();

    button(dan, 'Edit')!.click();
    fixture.detectChanges();
    expect(page().querySelector('.modal-header')!.textContent).toContain('Edit Teacher');
    expect(page().querySelector('.modal-body')!.textContent).not.toContain('Assign Class');
  });
});
