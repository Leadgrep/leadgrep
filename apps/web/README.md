# @leadgrep/web

Next.js 16 (App Router, Turbopack) application: marketing pages, auth, dashboard,
lead inbox and REST API route handlers. Business logic lives in `@leadgrep/core`;
route handlers stay thin.

```bash
pnpm --filter @leadgrep/web dev     # http://localhost:3000
pnpm --filter @leadgrep/web build   # standalone production build
```
