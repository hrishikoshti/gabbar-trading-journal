# GABBAR

🌐 [**Live Demo**](https://gabbar.hrishikoshti.com) · **Live in Read-Only Recruiter Mode**. All `GET` endpoints and UI skins are publicly browsable. All `POST`/`PUT`/`PATCH`/`DELETE` routes fail closed (`401`) behind single-owner `scrypt` + HMAC-SHA256 cookie authentication.

![GABBAR desktop interface](docs/Screenshot.png)

All AWS EC2 provisioning, Linux hardening, Nginx TLS/media routing, Docker networking, PostgreSQL role security, backups, and CI/CD pipelines were architected, deployed, and operated independently.

---

## Architecture

GABBAR runs on an AWS EC2 `t3.micro` instance. Nginx terminates TLS and separates static media traffic from application requests. Docker Compose isolates the application and database on an internal bridge network.

```text
                         Browser
                         HTTPS :443
                             |
                             v
                  AWS Security Group
                             |
                             v
              +-----------------------------+
              |       AWS EC2 t3.micro      |
              |                             |
              |         Nginx TLS           |
              |             |               |
              +-------------+---------------+
                            |
             +--------------+---------------+
             |                              |
             v                              v
      /assets/themes/                Application & API
             |                              |
             v                              v
 /var/www/gabbar-media/themes/       127.0.0.1:3000
             |                              |
             v                              v
     .webm audio files            +-------------------+
     HTTP 206 Partial Content     |      gabbar       |
     Served directly from disk    |  Node.js/Express  |
                                  +---------+---------+
                                            |
                                     Docker Bridge
                                         db:5432
                                            |
                                            v
                                  +-------------------+
                                  |     gabbar-db     |
                                  |   PostgreSQL 18   |
                                  +-------------------+
```

- **Public entry point**: Nginx handles HTTPS traffic on port `443`.
- **Application isolation**: Node.js is published exclusively on the host's loopback interface.
- **Database isolation**: PostgreSQL is accessible through the internal Docker network without a publicly published database port.
- **Media delivery**: Nginx serves audio directly from disk with HTTP byte-range support, bypassing the application process.

---

## Key Infrastructure & Security Decisions

| Layer | Implementation | Failure Mode Prevented |
|---|---|---|
| **Host & Network Isolation** | Loopback binding on `127.0.0.1:3000`, internal Docker bridge at `db:5432`, and `chmod 600 .env` | Direct external access to application and database ports, unauthorized local reads of environment secrets |
| **Nginx Media Offloading** | `/assets/themes/` mapped to host storage with `Accept-Ranges: bytes` and `HTTP 206` support | Git repository bloat, unnecessary PostgreSQL storage, and Node.js memory pressure from audio delivery |
| **PostgreSQL 18 Dual Roles** | `gabbar_admin` handles bootstrap DDL and migrations. `gabbar_app` has restricted runtime DML privileges | Destructive operations such as `DROP TABLE` and `TRUNCATE` through the application role |
| **Fail-Closed Auth Gate** | `scrypt` password hashing, HMAC-SHA256 signed cookies, `HttpOnly`, `Secure`, `SameSite=Lax`, proxy-aware request handling via `trust proxy`, and `429` rate limiting | Unauthorized writes, client-side cookie access, session tampering, and repeated authentication attempts |
| **CI/CD Guardrails** | Deterministic `npm ci`, 13 unit tests, and an isolated PostgreSQL 18 `/health` smoke test before SSH deployment | Missing dependencies, application regressions, and broken database connectivity reaching production |

---

## Repository Layout

```text
.
├── .github/workflows/deploy.yml   # CI checks and SSH deployment
├── db/
│   └── migrations/               # PostgreSQL schema migrations
├── docs/screenshot.png           # Production UI preview
├── scripts/                      # Operational and maintenance scripts
├── src/                          # Application source and API routes
├── docker-compose.yml            # Services, networking and persistence
├── Dockerfile                    # Application container build
└── package.json                  # Dependencies and test commands
```

---

## CI/CD Pipeline

Production deployments are gated by dependency installation, automated testing, and database-backed application verification.

```text
                  GitHub Actions
                         |
                         v
                  Checkout source
                         |
                         v
                      npm ci
                         |
                         v
                npm test (13 tests)
                         |
                         v
             Isolated PostgreSQL 18
                         |
                         v
                GET /health smoke test
                         |
                    All checks pass
                         |
                         v
                  SSH deployment
                         |
                         v
                AWS EC2 Production
```

A failed validation step stops the deployment before production is modified.

---

## Production Verification

These checks validate media delivery, unauthenticated write protection, and database privilege separation.

### 1. Verify HTTP 206 audio streaming

Run on the EC2 host. The command automatically selects an existing `.webm` file from the production media directory.

```bash
curl -sS -D - -o /dev/null \
  --range 0-1023 \
  "https://gabbar.hrishikoshti.com/assets/themes/$(find /var/www/gabbar-media/themes/ -type f -name '*.webm' -printf '%P' -quit | sed 's/ /%20/g')"
```

**Expected response**

```http
HTTP/2 206
content-type: audio/webm
content-range: bytes 0-1023/<total-file-size>
content-length: 1024
```

Confirms that the server can deliver a requested byte range without transferring the entire audio file.

### 2. Verify unauthenticated write protection

Set `WRITE_PATH` to an existing protected POST route, including its leading `/`. Send the request without an authentication cookie.

```bash
curl -sS -o /dev/null -w "HTTP %{http_code}\n" \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{}' \
  "https://gabbar.hrishikoshti.com${WRITE_PATH:?Set WRITE_PATH to a protected POST route}"
```

**Expected response**

```text
HTTP 401
```

Confirms that an unauthenticated request is rejected before the protected operation executes.

### 3. Verify PostgreSQL least privilege

Run on the EC2 host. This read-only inspection checks the runtime role's effective privileges across application tables without executing destructive SQL.

```bash
docker exec -i gabbar-db sh -c \
  'psql -X -v ON_ERROR_STOP=1 -U gabbar_app -d "${POSTGRES_DB:-$POSTGRES_USER}"' <<'SQL'
SELECT
    current_user AS role,
    c.relname AS table_name,
    has_table_privilege(c.oid, 'SELECT')   AS can_select,
    has_table_privilege(c.oid, 'INSERT')   AS can_insert,
    has_table_privilege(c.oid, 'UPDATE')   AS can_update,
    has_table_privilege(c.oid, 'DELETE')   AS can_delete,
    has_table_privilege(c.oid, 'TRUNCATE') AS can_truncate,
    pg_has_role(c.relowner, 'USAGE')       AS has_owner_privileges
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;
SQL
```

**Expected privilege model**

| Operation | `gabbar_admin` | `gabbar_app` |
|---|:---:|:---:|
| SELECT | ✅ | ✅ |
| INSERT | ✅ | ✅ |
| UPDATE | ✅ | ✅ |
| DELETE | ✅ | ✅ |
| TRUNCATE | ✅ | ❌ |
| Schema migrations | ✅ | ❌ |
| DROP TABLE | ✅ | ❌ |

The runtime role should report `false` for both `can_truncate` and `has_owner_privileges` across application tables. PostgreSQL table ownership matters because the ability to drop a table is an ownership capability, rather than a separately grantable `DROP` privilege.

---

## Real Production Issues Diagnosed & Fixed

### 01. PostgreSQL connection failures caused by Base64 credentials

**Problem**

Randomly generated Base64 passwords contained `/` characters that interfered with PostgreSQL connection URI parsing, causing connection failures despite valid database credentials.

**Root cause**

Raw credentials were interpolated directly into a connection URI without accounting for reserved URI characters.

**Resolution**

Introduced a URI-encoded password variable with a backward-compatible fallback for URI-safe passwords.

```bash
${POSTGRES_PASSWORD_URI:-${POSTGRES_PASSWORD}}
```

PostgreSQL retains the original password while the application can consume its URI-encoded representation.

**Takeaway**: Credential generation and credential serialization are separate concerns. A valid database password can still produce an invalid connection URI.

### 02. GitHub Actions failed on a clean runner

**Problem**

Tests passed locally but failed in GitHub Actions with a missing dependency.

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'express'
```

**Root cause**

The local development environment already contained `node_modules`. The clean Actions runner attempted to execute tests before installing project dependencies.

**Resolution**

Added deterministic dependency installation before test execution.

```yaml
- name: Install dependencies
  run: npm ci

- name: Run unit tests
  run: npm test
```

The pipeline now installs dependencies from the committed lockfile before running the test suite.

**Takeaway**: A reproducible CI pipeline must establish its own environment from a clean checkout.

### 03. Memory headroom on a resource-constrained EC2 instance

**Problem**

Running Node.js, PostgreSQL 18, Docker, and Nginx together on a `t3.micro` left limited memory headroom for deployment activity and concurrent requests.

**Root cause**

The instance's 1 GiB of RAM had to accommodate application processes, database memory, container overhead, and operating system requirements.

**Resolution**

- Enabled Linux swap to provide additional headroom during temporary memory spikes.
- Moved `.webm` media delivery directly to Nginx.
- Kept audio files outside Git, PostgreSQL, and the application container.
- Enabled byte-range delivery to support partial playback and seeking.

**Takeaway**: On small instances, separating static media delivery from application processing reduces avoidable workload. Swap provides a buffer for transient pressure, while sustained memory usage still requires monitoring.

---

## Technology Stack

| Category | Technology |
|---|---|
| Cloud Infrastructure | AWS EC2 (`t3.micro`), Security Groups |
| Operating System | Linux |
| Reverse Proxy | Nginx, TLS, HTTP Range Requests |
| Application | Node.js, Express |
| Database | PostgreSQL 18 |
| Containerization | Docker, Docker Compose |
| Authentication | `scrypt`, HMAC-SHA256, signed cookies |
| CI/CD | GitHub Actions, SSH |
| Media Storage | Host filesystem, Nginx static serving |

---

## Live Demo Access

**[Explore GABBAR →](https://gabbar.hrishikoshti.com)**

The production deployment intentionally supports public, read-only exploration.

| Capability | Public Visitor | Authenticated Owner |
|---|:---:|:---:|
| Browse application UI | ✅ | ✅ |
| Explore available skins | ✅ | ✅ |
| Access public GET endpoints | ✅ | ✅ |
| Play theme audio | ✅ | ✅ |
| Create records | ❌ | ✅ |
| Update records | ❌ | ✅ |
| Delete records | ❌ | ✅ |

Write protection is enforced server-side. Visitors can explore the live application without credentials while production data remains protected against unauthorized changes.
