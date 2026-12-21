# MoodleV2 — Learning Management System

A full-stack **Learning Management System (LMS)** inspired by Moodle. The platform supports three user roles — **Student**, **Teacher**, and **Admin** — and delivers course management, quizzes, assignments, real-time chat, a calendar, grades, and more.

The backend is a set of **microservices**: five Spring Boot applications, each with its own database, behind a Spring Cloud Gateway, talking over REST and **Kafka**. It started as a single Spring Boot application and was split one bounded context at a time, with the app working end to end after every step (see [Architecture](#architecture)).

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Features](#features)
- [Installing at a School](#installing-at-a-school)
- [Prerequisites](#prerequisites)
- [Getting Started](#getting-started)
  - [The platform (Docker Compose)](#the-platform-docker-compose)
  - [Frontend](#frontend-setup)
- [Environment Variables](#environment-variables)
- [With or without AWS](#with-or-without-aws)
- [Database](#database)
- [API Overview](#api-overview)
- [Architecture](#architecture)
- [CI/CD Pipeline](#cicd-pipeline)
- [Code Quality](#code-quality)
- [Contributing](#contributing)
- [License](#license)

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Services** | Java 21, Spring Boot 3.5, Spring Security, Spring Data JPA, Spring WebSocket |
| **Edge** | Spring Cloud Gateway (WebFlux) |
| **Messaging** | Apache Kafka (KRaft), Spring Kafka, Spring Modulith event publication registry (transactional outbox) |
| **Resilience** | Resilience4j (circuit breakers, retries), short client timeouts |
| **Frontend** | Angular 20, Angular Material, TypeScript, SCSS, STOMP.js / SockJS |
| **Database** | MySQL 8, one database per service |
| **Migrations** | Flyway |
| **Auth** | HttpOnly session cookie, RS256 internal tokens (OAuth2 client credentials, JWKS), OAuth2 login (Google, Facebook), TOTP-based 2FA |
| **Email** | Spring Mail (SMTP / Gmail) |
| **Testing** | JUnit 5, Mockito, Testcontainers (MySQL, Kafka), MockWebServer, end-to-end suite against the running stack |
| **Deployment** | Docker, Docker Compose |
| **Browser Extension** | Chrome Extension (Manifest V3) packaged alongside the frontend |

---

## Project Structure

```
moodle-platform/
├── pom.xml                       # Aggregator: ./mvnw verify builds and tests every service
├── services/
│   ├── identity-service/         # :8083 Accounts, classes, sign-in, sessions; issues internal tokens
│   ├── academic-service/         # :8081 Courses, modules, resources, assignments, membership
│   ├── assessment-service/       # :8084 Quizzes, attempts, proctoring, question bank
│   ├── progress-service/         # :8085 Grades and course calendars
│   └── messaging-service/        # :8082 Chat (REST + WebSocket)
├── edge/gateway/                 # :8080 The only public entry point: routing, session → token, CSRF, CORS
├── e2e/                          # End-to-end tests against the running stack (-Pe2e)
├── deploy/
│   ├── compose.yml               # The whole platform: MySQL, Kafka, the services, the gateway (and web, for schools)
│   ├── .env.example              # Production settings
│   ├── INSTALL.md, install/      # Installer and nightly updates for a school's server
│   ├── mysql/init/               # One database and account per service
│   └── data-moves/               # One-time SQL to move an existing monolith's data
├── portal/                       # Schools' portal: licenses and releases (AWS Lambda), separate from the platform
├── frontend/                     # Angular SPA (+ Chrome Extension manifest)
└── scripts/                      # Git hook setup, developer helpers (hash-password.js)
```

Every service folder is self-contained, as if it were a repository of its own: its `pom.xml`, Maven wrapper, `Dockerfile`, `README.md` (what it owns, its API, events and configuration) and a CI workflow that runs when the folder changes. Inside, every service has the same layout:

```
services/<name>/
├── pom.xml, mvnw, Dockerfile, README.md
└── src/
    ├── main/java/moodlev2/<name>/
    │   ├── web/              # controllers, DTOs, internal/ (service-to-service API), error handler
    │   ├── application/      # use cases
    │   ├── api/              # events it publishes, types of its internal API (if any)
    │   ├── clients/          # what it needs from other services, and the HTTP clients for it
    │   ├── infrastructure/   # persistence/, kafka/, security/
    │   └── shared/           # small utilities
    ├── main/resources/       # application.properties, db/migration/ (its own Flyway history)
    └── test/java/...         # unit tests, it/ (Testcontainers), support/
```

---

## Features

### Authentication & Security
- Email / password registration and login
- **OAuth2** social login (Google, Facebook)
- **Two-Factor Authentication** (TOTP) setup and verification
- Server-side sessions in an HttpOnly, SameSite=Strict cookie, bound to the browser, with idle and absolute expiry
- Password reset via email token
- Role-based access control (`STUDENT`, `TEACHER`, `ADMIN`)
- Auth guard on all protected routes

### Course Management
- Create, edit, and preview courses (code, name, description, term, image)
- Organize content into **modules** with ordered **module items** (resources, assignments)
- Assign courses to student **classes**
- Enroll / manage students per course
- Upload and manage course resources (files up to 50 MB)
- Course announcements

### Assignments
- Teachers create assignments with configurable submission type (File, Text, or Both)
- Due dates and max grade configuration
- Students submit text responses and/or file uploads
- Teacher grading dashboard with per-submission feedback
- Assignment overview with submission statistics

### Quiz System
- Full quiz engine: create, edit, delete quizzes
- Multiple question types with configurable options
- Quiz settings: duration, max attempts, passing score, shuffle options, access password
- Availability windows (`available_from` / `available_to`)
- Manual or auto-generated quizzes from the **Question Bank**
- Student quiz-taking flow with timed attempts
- Automatic scoring and result review
- Teacher quiz results dashboard with per-attempt review

### Question Bank
- Centralized question repository with **categories** and **tags**
- CRUD operations on questions (with optional image uploads)
- Difficulty levels and usage tracking
- Reuse questions across multiple quizzes

### Grades
- Aggregated grades page for students
- Per-course grade items (score, max score, weight, type)
- Admin gradebook view

### Calendar
- Calendar events linked to courses
- Event types and descriptions

### Real-Time Chat
- Private messaging between users via **WebSocket** (STOMP over SockJS)
- Persistent chat history stored in the database

### User & Session Management
- User profile retrieval
- Change password
- View active sessions (device, IP)
- Revoke individual or all other sessions

### Admin Panel
- Manage student and teacher accounts; make a registered user a teacher, or a student again
- Manage classes
- Gradebook administration
- Course creation

### Chrome Extension
- Manifest V3 browser extension bundled with the frontend
- Enhances the Moodle experience with additional tools

---

## Installing at a School

On an Ubuntu or Debian server, one command and a license code install the platform with HTTPS and an administrator account, and it then updates itself at night. [deploy/INSTALL.md](deploy/INSTALL.md) has the requirements, updates, backups, and how to publish a release.

Licenses, versions and the state of every school are on the schools' portal, a small application on AWS: [portal/README.md](portal/README.md). Only the portal needs AWS; the schools do not. The rest of this page is for developers.

---

## Prerequisites

- **Docker** with Docker Compose v2 (runs MySQL, Kafka and every service)
- **Java 21** (JDK), to build and test outside Docker; the Maven wrapper `./mvnw` is included
- **Node.js 20+** and **npm**, for the frontend

---

## Getting Started

### The platform (Docker Compose)

1. **Start everything** (MySQL, Kafka, the five services and the gateway):
   ```bash
   docker compose -f deploy/compose.yml up -d --build --wait
   ```
   The API answers on `http://localhost:8080` (the gateway). Each service migrates and seeds its own database on first start, so the starter accounts (`student@test.com`, `teacher@test.com`, `admin@test.com`) and courses are there.

2. **Run the end-to-end tests** against it (optional):
   ```bash
   ./mvnw -f e2e/pom.xml verify -Pe2e
   ```

3. **Build and test every service** without Docker Compose (integration tests start their own MySQL and Kafka with Testcontainers, so Docker must be running):
   ```bash
   ./mvnw verify
   ```
   or one service, from its folder: `cd services/identity-service && ./mvnw verify`.

Moving an existing single-database installation over: start the stack, then run the scripts in `deploy/data-moves/` (each one explains itself) before letting traffic in. For the production server, [deploy/PRODUCTION.md](deploy/PRODUCTION.md) walks through the whole cutover, with rollback.

### Frontend Setup

1. **Install dependencies**:
   ```bash
   cd frontend
   npm install
   ```

2. **Start the development server**:
   ```bash
   npm start
   ```
   The app will be served at `http://localhost:4200` and talks to the gateway on `http://localhost:8080`.

---

## Environment Variables

`deploy/compose.yml` has working defaults for local development. For anything else copy `deploy/.env.example` to `deploy/.env` and fill it in:

| Variable | Description |
|----------|-------------|
| `MYSQL_ROOT_PASSWORD`, `*_DB_PASSWORD` | The MySQL root password and one password per service account |
| `JWT_SECRET` | identity-service's key for the short pre-2FA challenge token (≥ 32 bytes) |
| `INTERNAL_CLIENT_*_SECRET` | Each service's secret for identity-service's token endpoint (client credentials) |
| `INTERNAL_JWT_PRIVATE_KEY` / `INTERNAL_JWT_PUBLIC_KEY` | Optional RS256 key pair for internal tokens; left empty, identity-service generates one once and keeps it in its database |
| `APP_SESSION_COOKIE_SECURE`, `SESSION_COOKIE_NAME` | `true` / `__Host-mdl_session` behind HTTPS |
| `TRUSTED_PROXIES`, `IDENTITY_TRUSTED_PROXIES` | Who may report client addresses (the reverse proxy, the gateway) |
| `PUBLIC_BASE_URL`, `APP_FRONTEND_URL`, `APP_CORS_ALLOWED_ORIGINS` | Public URLs (OAuth redirects, reset links, CORS) |
| `GOOGLE_CLIENT_ID` / `_SECRET`, `FACEBOOK_CLIENT_ID` / `_SECRET` | OAuth2 sign-in |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | SMTP (password reset mail) |
| `STORAGE_TYPE`, `S3_*` | Where uploads and profile pictures are kept; see below |
| `FLYWAY_LOCATIONS` | `classpath:db/migration` starts without the sample accounts and courses; set it before the first start and keep it |
| `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD` | The administrator to create when there is none |

---

## With or without AWS

The platform needs no AWS account. Two things can use one, each chosen on its own:

| | Without AWS (free) | With AWS |
|---|---|---|
| Uploads and profile pictures | `STORAGE_TYPE=local` (the default): on the server, in Docker volumes | `STORAGE_TYPE=s3`: in a private S3 bucket |
| Secrets, when deploying with GitHub Actions | repository variable `SECRETS_SOURCE=file`: `deploy/.env` on the server, written by hand | `SECRETS_SOURCE` not set (the default): SSM Parameter Store |

With `local`, the files live only on that server: back up its Docker volumes together with the database.

### Keeping files in S3

1. Create a bucket for this installation alone (the services clean up files in it they do not know), with public access blocked, as S3 does by default. Browsers never reach it: downloads still go through the services, which check who may have them.
2. Create an IAM user with an access key and only this policy:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {"Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::BUCKET"},
       {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/*"}
     ]
   }
   ```
3. Set in `deploy/.env` (or in SSM):
   ```bash
   STORAGE_TYPE=s3
   S3_BUCKET=BUCKET
   S3_REGION=eu-north-1
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   ```
   For another S3-compatible server, also set `S3_ENDPOINT` to its URL. A wrong setting stops the services at startup, with the reason in their log.

The choice applies to new and existing files alike, so when changing it on a running installation, copy the files first. File names are the same on both sides:

```bash
cd /var/lib/docker/volumes
aws s3 sync moodle_academic-uploads/_data s3://BUCKET/academic-uploads/
aws s3 sync moodle_assessment-uploads/_data s3://BUCKET/assessment-uploads/
aws s3 sync moodle_identity-profile-pictures/_data s3://BUCKET/profile-pictures/
```

To go back, swap source and destination, then `chown -R 10001:10001` the copied files (the user the services run as).

---

## Database

One MySQL server, **one database and account per service**; an account can only reach its own database. Each service owns its Flyway history. Services keep other services' ids (users, courses) as plain columns, never foreign keys: what cascades used to do is done by reacting to events (an account deletion removes enrollments, submissions, attempts, grades and chat history in their own services).

| Database | Owner | Tables |
|----------|-------|--------|
| `identity` | identity-service | `users`, `user_roles`, `classes`, `user_sessions`, `password_reset_tokens`, `profile_pictures` |
| `academic` | academic-service | `courses`, `course_classes`, `enrollments`, `course_modules`, `module_items`, `announcements`, `assignment_submissions` |
| `assessment` | assessment-service | `quizzes`, `quiz_questions`, `quiz_options`, `quiz_attempts`, `quiz_responses`, `proctor_events`, question bank tables |
| `progress` | progress-service | `grades`, `calendar_events` |
| `messaging` | messaging-service | `chat_messages` |

Services that publish events also have `EVENT_PUBLICATION`, the transactional outbox.

---

## API Overview

All endpoints are under `/api` on the gateway; the frontend never sees which service answers. Authentication is required unless noted.

| Prefix | Service | Description |
|--------|---------|-------------|
| `/api/auth`, `/oauth2`, `/login/oauth2` | identity | Login, register, forgot/reset password, 2FA, OAuth2 |
| `/api/users` (except `/me`) | identity | Change password, sessions, profile picture, teachers list |
| `/api/admin/students`, `/api/admin/classes`, `/api/classes` | identity | Account and class administration |
| `/api/users/me` | academic | Profile with enrolled or taught courses |
| `/api/courses`, `/api/resources`, `/api/assignments`, `/api/teacher/dashboard` | academic | Dashboard, course CRUD, modules, resources, assignments, grading |
| `/api/admin/teachers` | academic | Courses a teacher teaches |
| `/api/quizzes`, `/api/teacher/quizzes`, `/api/question-bank` | assessment | Quizzes, attempts, results, question bank |
| `/api/grades`, `/api/admin/grades`, `/api/calendar` | progress | Grades, gradebook, calendar |
| `/api/chat`, `/ws` | messaging | Chat history (REST) and live messages (WebSocket) |

---

## Architecture

```
 Browser (Angular SPA)
   │  HttpOnly session cookie + X-XSRF-TOKEN header
   ▼
 gateway (Spring Cloud Gateway) ── CORS · CSRF check · session cookie → 60 s user token · routing
   │                    │ REST + RS256 bearer token
   ▼                    ▼
 identity-service    academic-service   assessment-service   progress-service   messaging-service
 (cookie, sessions,  (courses,          (quizzes,            (grades,           (chat,
  tokens, JWKS)       coursework)        question bank)       calendar)          WebSocket)
   │                    │                  │                    │                  │
 identity DB         academic DB        assessment DB        progress DB        messaging DB
   └──────────── Kafka: identity.user · identity.session · academic.course ·
                        academic.coursework · assessment.attempt ────────────────┘
```

**Bounded contexts.** Each service owns one area of the domain and its data. They ask each other synchronously only when they need an answer to serve a request (`/internal/**` REST APIs, which the gateway never routes), and otherwise react to each other's events.

**Authentication (phantom token).** The browser keeps an opaque HttpOnly session cookie, set and read only by identity-service. On every other route the gateway exchanges it at identity-service for a 60-second RS256 token carrying the user id, email, roles and class, caches it briefly, and forwards it as a bearer token; the cookie never leaves the gateway. Services validate tokens against identity-service's JWKS. Service-to-service calls use OAuth2 client-credentials tokens from the same issuer. Logging out or an admin change (email, role, 2FA reset, deletion) evicts the gateway's cache at once through `identity.session` / `identity.user` events.

**Events.** Changes other services must hear about are written to a transactional outbox (Spring Modulith's event publication registry) in the same transaction as the change, then published to Kafka as JSON with a logical `event-type` header, keyed by the id they must stay ordered by. Consumers are idempotent; a record that keeps failing goes to `<topic>.DLT` after retries with backoff.

| Topic | Events | Consumed by |
|-------|--------|-------------|
| `identity.user` | `UserEmailChanged`, `UserDeleted` | academic, assessment, progress, messaging, gateway |
| `identity.session` | `SessionsRevoked` | messaging (closes sockets), gateway (cache) |
| `academic.course` | `ModuleRemoved` | assessment (unfiles the module's quizzes) |
| `academic.coursework` | `AssignmentPublished` | progress (calendar deadline) |
| `assessment.attempt` | `QuizAttemptChanged` | messaging (locks chat during a proctored quiz) |

**Resilience.** Every client has short timeouts, one retry for reads and a circuit breaker per downstream service. Pages degrade instead of failing where they can (a dashboard without its calendar when progress-service is down); without identity-service, which every request needs, services answer 503 quickly.

**Inside each service** the original layered / hexagonal structure stays: `web/` → `application/` → ports → `infrastructure/` adapters, with service-per-use-case classes (e.g. `GetCourseDetailsService`, `QuizEngineService`).

---

## CI/CD Pipeline

GitHub Actions workflows are defined in `.github/workflows/`.

### CI — runs on pushes & PRs to `main` / `develop`

| Workflow | When | What it does |
|----------|------|--------------|
| **`<service>.yml`** (one per service and the gateway) | That folder changes | From the folder: Spotless, unit tests, integration tests (Testcontainers), SpotBugs, and the Docker image builds |
| **`platform.yml`** | Any service, `deploy/` or `e2e/` changes | Starts the whole stack with Docker Compose and runs the end-to-end suite through the gateway |
| **`installer.yml`** | PRs that change `deploy/`, the web image or service settings | Installs, updates, rolls back and restores the platform on a clean machine |
| **`ci.yml`** | Every push & PR | Frontend lint, typecheck and unit tests; branch name convention |

The per-service workflows share one reusable workflow, `service.yml`.

| `ci.yml` job | What it does |
|-----|--------------|
| **Frontend · Lint & Typecheck** | Production Angular build |
| **Frontend · Unit Tests** | Karma/Jasmine headless tests |
| **Branch Name Convention** | Rejects PRs from incorrectly named branches |

### Deploy (`deploy.yml`) — runs on every push to `main`

- Deploys the frontend to the VPS.
- Once the server runs the services (repository variable `BACKEND_DEPLOY=compose`, see [deploy/PRODUCTION.md](deploy/PRODUCTION.md)): builds each service's image, pushes it to GitHub's container registry, then pulls it on the server and restarts what changed, before the frontend.

### CD (`cd.yml`) — runs on version tags (`v*`)

- Builds every image into the private registry on AWS, then installs and updates them on a clean machine
- Builds every service's JAR and the frontend dist
- Creates a GitHub Release, and offers the version on the portal, from which every school with a license installs it that night ([deploy/INSTALL.md](deploy/INSTALL.md#publishing-a-release))

---

## Code Quality

| Tool | Layer | Command |
|------|-------|---------|
| **Spotless** | Services | `./mvnw -f services/<name>/pom.xml spotless:apply` (checked in `verify`) |
| **SpotBugs** | Services | runs in `./mvnw verify` |
| **Prettier** | Frontend | Configured in `package.json` |
| **EditorConfig** | All | `.editorconfig` at project root |

### Git Hooks

Install with:
```bash
bash scripts/setup-hooks.sh
```

| Hook | Checks |
|------|--------|
| `pre-commit` | Branch naming, forbidden patterns, Spotless (changed services), Angular build |
| `commit-msg` | Conventional Commits format (`feat(scope): message`) |
| `pre-push` | Spotless, unit tests and SpotBugs per changed service, frontend build & tests |

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide, including:
- Branch naming convention (`feature/`, `bugfix/`, `hotfix/`, etc.)
- Conventional Commits format
- Code quality tooling
- Pull request workflow

---

## License

This project is licensed under the [MIT License](LICENSE).
