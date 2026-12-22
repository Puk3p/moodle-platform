/** The two roles an administrator can give; administrators are not managed in the site. */
export type ManagedRole = 'STUDENT' | 'TEACHER';

/** A student or teacher account, as the admin page lists it. */
export interface AdminStudent {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  className: string;
  classId: number | null;
  twoFaEnabled: boolean;
  role: ManagedRole;
}

export interface TaughtCourse {
  id: number;
  code: string;
  name: string;
}

export interface UpdateStudentRequest {
  firstName: string;
  lastName: string;
  email: string;
  classId: number | null;
}