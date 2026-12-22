# Installing the platform at a school

One command installs it on a server; from then on it updates itself at night. The school needs a
license code, but no AWS account, no programming tools and no web server of its own.

## What it needs

- A license code (`MDL-...`), which comes by email. One license is for one server.
- A server or virtual machine with Ubuntu 22.04+ or Debian 12+ (64-bit Intel/AMD), 8 GB of memory
  and 30 GB of free disk, plus room for the files people upload. On Windows, use a virtual machine.
- Nothing else on ports 80 and 443.
- An address, one of:
  - **a domain** (`moodle.school.ro`) that points to the server, with ports 80 and 443 reachable from
    the internet: the certificate is obtained and renewed by itself;
  - **the server's address in the local network** (`192.168.1.10`): works only inside the school, with
    a certificate of the server's own.

## Install

```bash
curl -fsSL https://PORTAL/install.sh | sudo bash
```

`PORTAL` is the address of the schools' portal; the exact command is in the email with the code. It
asks for the code, the address and the administrator's email, installs Docker if it is missing, makes
up every password, starts the platform and prints the administrator's password, once. To answer
beforehand:

```bash
curl -fsSL https://PORTAL/install.sh | sudo bash -s -- --license MDL-... --address moodle.school.ro --email it@school.ro
```

`--local` gives a domain a certificate of the server's own, for one that is not reachable from the
internet. If the installation stops halfway, run the same command again.

Then sign in, change the password, and turn on two-factor sign-in. Everyone else registers by
themselves, as a student; to make someone a teacher:

```bash
sudo moodle role ana@school.ro teacher
```

**In the local network**, browsers warn about the certificate until each computer trusts it: save it
with `sudo moodle certificate > moodle.crt` and add it to the trusted root certificates.

## Updates

Every night, within 20 minutes after 02:30, the server looks for a new release and installs it. The
site is then unavailable for a few minutes. The hour is not midnight because homework is often due at
23:59. A server that was off at that hour looks when it starts.

Before each update the databases are copied. If the new release does not start, the databases and the
old release are put back, and that release is not tried again. If the power goes out in the middle of
an update, the server does the same when it starts, and tries that release again the next night.

```bash
sudo moodle status                 # version, whether it works, last and next update
sudo moodle update                 # now
sudo moodle auto-update 04:00      # at another hour; off to stop, on to start again
```

## The license and the portal

On the portal, the school signs in with its email address (it receives a link; there is no password)
and sees the version it has, what is new in each one, and until when the license is valid.

For that, the server tells the portal every night its version, whether the platform works and how the
last update went. Nothing about the people who use it, and nothing they wrote, leaves the server.

**When a license ends, the platform keeps working**, with everything on it; it only stops getting new
releases until the license is renewed. The same if the portal cannot be reached.

```bash
sudo moodle license                # until when it is valid
sudo moodle license MDL-...        # use another code
```

To move to another server, ask for the license to be released from the old one first.

## Backups

`sudo moodle backup` saves the databases, the uploaded files and the settings in
`/opt/moodle/backups`; `sudo moodle restore FOLDER` puts one back, on this server or on a newly
installed one. The copies made before updates hold only the databases, stay on the same disk and are
not a substitute: schedule a backup and copy it to another computer. For a daily one, in `sudo crontab -e`:

```
0 1 * * * /usr/local/bin/moodle backup && find /opt/moodle/backups -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} +
```

A backup holds passwords, personal data and the site's keys: keep it private.

## Settings

In `/opt/moodle/.env`; after a change, `sudo moodle apply`.

| Setting | For |
|---|---|
| `MAIL_USERNAME`, `MAIL_PASSWORD` | password reset mail, through a Gmail account and an [app password](https://support.google.com/accounts/answer/185833) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_*` | sign-in with Google or Facebook |
| `STORAGE_TYPE`, `S3_*` | uploads in S3 instead of on the server; see "With or without AWS" in the [README](../README.md#with-or-without-aws) |
| `SITE_ADDRESS`, `SITE_TLS`, `PUBLIC_BASE_URL`, `APP_FRONTEND_URL`, `APP_CORS_ALLOWED_ORIGINS` | the address; change it in all of them |

The database passwords and the lines under "Leave the rest as it is" must stay as they are.

## When something is wrong

`sudo moodle status`, then `sudo moodle logs`, or `sudo moodle logs gateway` for one service. An update
that did not work leaves its messages in `/opt/moodle/state/failed-<version>.log`, and
`journalctl -u moodle-update` shows what each night did.

To remove the platform **with everything on it**:

```bash
sudo systemctl disable --now moodle-update.timer moodle-recover.service
```

```bash
sudo docker compose -p moodle down --volumes
```

```bash
sudo rm -rf /opt/moodle /usr/local/bin/moodle /etc/systemd/system/moodle-*
```

---

# Publishing a release

For the developers. `main` deploys to our own server at every push; schools get only releases:

```bash
git tag v1.1.0 && git push origin v1.1.0
```

`cd.yml` then builds the images, puts them in the private registry, installs and updates them on a
clean machine (`deploy/install/test.sh`), and only if that works offers the release on the portal
([portal/README.md](../portal/README.md)). **Every school with a valid license installs it that night**,
so tag what already ran on our server. `v1.2.0-rc1` goes through the same steps, but no school gets it.

Then write what is new, in words a school understands, on the portal's "Versiuni" page.

- To stop a release that went wrong, press "Retrage" on that page before the night: no other school
  gets it. Those that already have it stay on it until a higher version, since a server never moves to
  a lower one.
- A version is never published twice. If publishing fails halfway, run the failed jobs again; if the
  code has to change, use the next number.
- An update must work from any earlier release, since a server may have been off for months: never
  edit a migration that was released, only add.
- Going back puts back the databases, but not MySQL's own files: a new major version of MySQL or
  Kafka needs a plan of its own.
- A new secret in `compose.yml` is generated on each server if its name ends in `_PASSWORD` or
  `_SECRET` and its default contains `dev`.
- Whoever can push a tag can run code on every school's server: protect `v*` tags, and use two-factor
  sign-in on GitHub and on AWS.
