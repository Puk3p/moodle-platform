# syntax=docker/dockerfile:1.7
# The built site and its web server, for an installation without a web server of its own
# (deploy/INSTALL.md), built from this folder alone:
#   docker build -t moodle/web .

FROM node:20-alpine AS build
WORKDIR /src
# Dependencies first, so editing sources does not re-download them.
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
# Tests run in CI, not in the image build.
RUN npx ng build --configuration production

FROM caddy:2.10-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist/frontend/browser /srv
