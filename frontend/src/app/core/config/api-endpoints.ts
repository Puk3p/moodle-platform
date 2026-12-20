import { environment } from '../../../environments/environment';

export const API_BASE_URL = environment.apiBaseUrl;

/**
 * The API gives a question's image as a root-relative address, but in development the API is
 * another origin than the page. The session cookie authorises it, so a plain <img src> works.
 */
export function withImageAddress<T extends { imageUrl?: string | null }>(question: T): T {
  return question.imageUrl
    ? { ...question, imageUrl: `${API_BASE_URL}${question.imageUrl}` }
    : question;
}

export const API_ENDPOINTS = {
  auth: {
    login: `${API_BASE_URL}/api/auth/login`,
    register: `${API_BASE_URL}/api/auth/register`,
    google: `${API_BASE_URL}/api/auth/google`,
  },
  courses: {
    myDashboard: `${API_BASE_URL}/api/courses/my-dashboard`,
  },
  resources: {
    myResources: `${API_BASE_URL}/api/resources/my`,
    listAll: `${API_BASE_URL}/api/resources`,
  },
};

export const AUTH_ENDPOINTS = API_ENDPOINTS.auth;
export const RESOURCES_ENDPOINTS = API_ENDPOINTS.resources;
