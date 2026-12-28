# NEED ELECTRO — Automated CI/CD, Supabase Migrations & Rollback Guide

## 1. End-to-End Architecture

```
Developer Push / PR
  │
  ├── Pull Request / `develop` branch
  │     ├── ci.yml (Prisma Validate → Typecheck → Unit Tests → Next.js Build)
  │     └── deploy-staging.yml (Staging Preview on Cloudflare Workers)
  │
  └── `main` branch (Production)
        ├── 1. validate-and-build (Prisma Validate → tsc → Tests → OpenNext cf:build)
        ├── 2. supabase-migrate (Runs ONLY if supabase/migrations/** changed, BEFORE Worker deploy)
        ├── 3. deploy-cloudflare (Deploys verified .open-next bundle via Wrangler)
        └── 4. verify-production (Verifies HTTP 200 on /api/health & matching GITHUB_SHA on /api/version)
```

---

## 2. Required GitHub Repository / Environment Secrets

Configure these encrypted secrets under **GitHub Repository → Settings → Secrets and variables → Actions** (and optionally separate `staging` and `production` environments with required reviewers for `production`):

| Secret Name | Scope | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Required | Scoped Cloudflare API Token (`Workers Scripts: Edit`, `Workers Routes: Edit`, `Account Settings: Read`) |
| `CLOUDFLARE_ACCOUNT_ID` | Required | `28a8c93050d1157b5bc82a443dff5cbf` |
| `DATABASE_URL` | Optional (build-time) | Pooled PostgreSQL connection string for SSR/SSG pre-rendering |
| `DIRECT_URL` | Optional (build-time) | Direct PostgreSQL connection string |
| `SUPABASE_ACCESS_TOKEN` | Required for DB migrations | Personal access token from Supabase Dashboard → Account → Access Tokens |
| `SUPABASE_PROJECT_REF` | Required for DB migrations | Target Supabase project ref (separate ref per `staging` / `production` environment) |
| `SUPABASE_DB_PASSWORD` | Required for DB migrations | Database password for `supabase link` / `supabase db push` |

Optional Repository Variable (`Settings → Variables → Actions`):
- `PRODUCTION_URL` — e.g. `https://www.needelectro.store` (for `needelectrostore`) or `https://need-electro.needelectro23.workers.dev` (for `need-electro`).

---

## 3. Supabase Database Migration Workflow

Never edit production tables manually or run `supabase db reset` in production.

```bash
# 1. Create a new timestamped SQL migration
npx supabase migration new add_product_seo_columns

# 2. Write idempotent, non-destructive SQL in supabase/migrations/<timestamp>_add_product_seo_columns.sql
# 3. Test locally or on staging (`develop` branch)
# 4. Merge via PR into `main` -> GitHub Actions automatically validates and runs `supabase db push`
```

---

## 4. Monitoring & Live Version Endpoints

Every deployment embeds `NEXT_PUBLIC_GIT_SHA`, `NEXT_PUBLIC_DEPLOYED_AT`, and `NEXT_PUBLIC_DEPLOY_ENV`:
- **`GET /api/version`** — Returns `{ appName, service, version, commitSha, deployedAt, environment }` with `Cache-Control: no-store`.
- **`GET /api/health`** — Verifies application + live PostgreSQL connectivity (`SELECT 1`), returning HTTP `200` (`ok`) or `503` (`degraded`) with `Cache-Control: no-store`.

---

## 5. Instant Rollback & Disaster Recovery Procedures

### A. Cloudflare Worker Instant Rollback (< 10 seconds)
If a production deployment causes an unexpected error:
```bash
# List recent deployed versions
npx wrangler deployments list

# Immediately roll back to the previous healthy Worker version
npx wrangler rollback
```
Or in **Cloudflare Dashboard → Workers & Pages → `<worker>` → Deployments → Rollback**.

### B. Database Recovery (Kept Strictly Separate from App Rollback)
- **Never auto-reverse production SQL migrations** (dropping columns/tables can cause irreversible data loss).
- Prefer a **forward-fix migration** (`supabase migration new fix_...`) reviewed via PR.
- For severe incidents, restore from **Supabase Point-in-Time Recovery (PITR)** or daily encrypted backups in the Supabase Dashboard.
