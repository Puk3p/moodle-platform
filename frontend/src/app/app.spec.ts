import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthService } from './core/services/auth.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  describe('menu', () => {
    function linksFor(role: string) {
      const auth = TestBed.inject(AuthService);
      spyOn(auth, 'isLoggedIn').and.returnValue(true);
      spyOn(auth, 'hasRole').and.callFake((asked) => asked === role);
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const links = (fixture.nativeElement as HTMLElement).querySelectorAll('.sidebar-nav a');
      return Array.from(links, (link) => link.getAttribute('href'));
    }

    // The first administrator of a school is not a teacher, and has to find the page that makes one.
    it('leads an administrator who is not a teacher to the accounts', () => {
      const links = linksFor('ADMIN');
      expect(links).toContain('/students');
      expect(links).not.toContain('/manage-courses');
    });

    it('does not show the admin pages to a teacher', () => {
      const links = linksFor('TEACHER');
      expect(links).toContain('/manage-courses');
      expect(links).not.toContain('/students');
    });
  });
});
