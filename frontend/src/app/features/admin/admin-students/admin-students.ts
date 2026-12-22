import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { 
  faSearch, faPen, faTrash, faShieldHalved, faUnlock, faUserGraduate, faChalkboardUser,
  faFilter, faPlus, faEye, faChevronLeft, faChevronRight, faEllipsisVertical
} from '@fortawesome/free-solid-svg-icons';
import { AdminService } from '../../../core/services/admin.service';
import { QuizzesService } from '../../../core/services/quizzes.service';
import { AdminStudent, ManagedRole, TaughtCourse } from '../../../core/models/admin-student.model';

@Component({
  selector: 'app-admin-students',
  standalone: true,
  imports: [CommonModule, FormsModule, FontAwesomeModule],
  templateUrl: './admin-students.html',
  styleUrls: ['./admin-students.scss']
})
export class AdminStudentsComponent implements OnInit {
  private adminService = inject(AdminService);
  private quizzesService = inject(QuizzesService);
  private location = inject(Location);

  
  faSearch = faSearch; faPen = faPen; faTrash = faTrash;
  faShield = faShieldHalved; faUnlock = faUnlock; faUserGraduate = faUserGraduate;
  faChalkboardUser = faChalkboardUser;
  faFilter = faFilter; faPlus = faPlus; faEye = faEye;
  faChevronLeft = faChevronLeft; faChevronRight = faChevronRight; faEllipsis = faEllipsisVertical;

  
  students: AdminStudent[] = [];
  filteredStudents: AdminStudent[] = [];
  classesList: any[] = [];
  
  isLoading = true;
  searchTerm = '';
  selectedClassFilter = 'All Classes';
  selectedRoleFilter: ManagedRole | 'All Roles' = 'All Roles';

  
  isModalOpen = false;
  editingStudent: AdminStudent | null = null;
  editForm = {
    firstName: '',
    lastName: '',
    email: '',
    classId: null as number | null
  };

  
  isClassModalOpen = false;
  newClassName = '';

  ngOnInit() {
    this.loadData();
    this.loadClasses();
  }

  loadData() {
    this.isLoading = true;
    this.adminService.getStudentsAndTeachers().subscribe({
      next: (data) => {
        this.students = data;
        this.filterData();
        this.isLoading = false;
      },
      error: (err) => {
        console.error(err);
        this.isLoading = false;
      }
    });
  }

  loadClasses() {
    this.quizzesService.getAllClassesSimple().subscribe({
      next: (data) => this.classesList = data
    });
  }

  
  filterData() {
    const term = this.searchTerm.toLowerCase();
    
    this.filteredStudents = this.students.filter(s => {
      const matchesSearch = 
        s.firstName.toLowerCase().includes(term) || 
        s.lastName.toLowerCase().includes(term) ||
        s.email.toLowerCase().includes(term);

      const matchesClass = this.selectedClassFilter === 'All Classes' || 
                           (s.className && s.className === this.selectedClassFilter) ||
                           (this.selectedClassFilter === 'Unassigned' && !s.className);

      const matchesRole = this.selectedRoleFilter === 'All Roles' ||
                          s.role === this.selectedRoleFilter;

      return matchesSearch && matchesClass && matchesRole;
    });
  }

  roleName(user: AdminStudent | null): string {
    return user?.role === 'TEACHER' ? 'Teacher' : 'Student';
  }

  
  getAvatarColor(student: AdminStudent): string {
    const colors = ['bg-blue', 'bg-purple', 'bg-orange', 'bg-teal', 'bg-pink'];
    const index = (student.id || 0) % colors.length;
    return colors[index];
  }

  getInitials(s: AdminStudent): string {
    return (s.firstName[0] + s.lastName[0]).toUpperCase();
  }

  

  openClassModal() {
    this.newClassName = '';
    this.isClassModalOpen = true;
  }

  closeClassModal() {
    this.isClassModalOpen = false;
  }

  createClass() {
    if (!this.newClassName.trim()) {
      alert('Please enter a class name (e.g. 1209A)');
      return;
    }

    
    this.adminService.createClass(this.newClassName).subscribe({
      next: () => {
        alert(`Class "${this.newClassName}" created successfully!`);
        this.closeClassModal();
        this.loadClasses(); 
      },
      error: (err) => {
        console.error(err);
        alert(err.error?.message || 'Failed to create class. It might already exist.');
      }
    });
  }

  

  openEditModal(student: AdminStudent) {
    this.editingStudent = student;
    this.editForm = {
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
      // A teacher has no class; one left over from before (a role set in the database) is cleared.
      classId: student.role === 'TEACHER' ? null : student.classId
    };
    this.isModalOpen = true;
  }

  closeModal() {
    this.isModalOpen = false;
    this.editingStudent = null;
  }

  saveStudent() {
    if (!this.editingStudent) return;

    const payload = {
        firstName: this.editForm.firstName,
        lastName: this.editForm.lastName,
        email: this.editForm.email,
        classId: this.editForm.classId
    };

    this.adminService.updateStudent(this.editingStudent.id, payload).subscribe({
      next: () => {
        alert('Account updated successfully');
        this.closeModal();
        this.loadData(); 
      },
      error: () => alert('Failed to update account')
    });
  }

  makeTeacher(student: AdminStudent) {
    const leavesClass = student.classId ? ` and will leave class ${student.className}` : '';
    if (confirm(`Make ${student.firstName} ${student.lastName} a teacher?\n` +
                `They will be able to manage all courses and quizzes${leavesClass}. ` +
                `They will have to sign in again.`)) {
      this.changeRole(student, 'TEACHER');
    }
  }

  makeStudent(teacher: AdminStudent) {
    this.withCoursesOf(teacher, (coursesNote) => {
      if (confirm(`${coursesNote}Make ${teacher.firstName} ${teacher.lastName} a student?\n` +
                  `They will lose access to the teacher pages and will have to sign in again.`)) {
        this.changeRole(teacher, 'STUDENT');
      }
    });
  }

  /**
   * The server lets a teacher go whatever they teach, so the administrator is told first:
   * `next` gets the warning to show, empty when no course would lose its teacher.
   */
  private withCoursesOf(user: AdminStudent, next: (coursesNote: string) => void) {
    if (user.role !== 'TEACHER') {
      next('');
      return;
    }
    this.adminService.getCoursesTaughtBy(user.id).subscribe({
      next: (courses) => next(this.coursesNote(user, courses)),
      error: () => alert('Could not check which courses they teach. Nothing was changed; please try again.')
    });
  }

  private coursesNote(teacher: AdminStudent, courses: TaughtCourse[]): string {
    if (courses.length === 0) return '';
    const codes = courses.map(c => c.code).join(', ');
    return `${teacher.firstName} ${teacher.lastName} is still the teacher of: ${codes}.\n` +
           `Other teachers can go on managing these courses, but students will have no teacher to ` +
           `message there, and a course cannot be given to another teacher yet.\n\n`;
  }

  private changeRole(user: AdminStudent, role: ManagedRole) {
    this.adminService.changeRole(user.id, role).subscribe({
      next: () => this.loadData(),
      error: (err) => alert(err.error?.error || 'Failed to change the role')
    });
  }

  disable2Fa(student: AdminStudent) {
    if (confirm(`Disable 2FA for ${student.firstName}?\nThis will remove the secret from the database.`)) {
      this.adminService.disable2Fa(student.id).subscribe({
        next: () => {
          student.twoFaEnabled = false; 
          alert('2FA disabled and secret removed.');
        },
        error: () => alert('Failed to disable 2FA')
      });
    }
  }

  deleteStudent(student: AdminStudent) {
    this.withCoursesOf(student, (coursesNote) => {
      if (confirm(`${coursesNote}Are you sure you want to delete ${student.firstName} ${student.lastName}? This cannot be undone.`)) {
        this.adminService.deleteStudent(student.id).subscribe({
          next: () => {
            this.students = this.students.filter(s => s.id !== student.id);
            this.filterData();
          },
          error: () => alert('Failed to delete account')
        });
      }
    });
  }

  goBack() {
    this.location.back();
  }
}