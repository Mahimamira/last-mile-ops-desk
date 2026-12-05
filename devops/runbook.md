# Runbook: Last Mile Ops Desk

What to do to run, ship and fix the live app. Keep it short and true. Update it whenever something changes.

## Where things are

| What                                                       | Where                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Live site (Vercel, always on)                              | https://last-mile-ops-desk-h6nl1f5qz-mahimas-projects-1fbc86ad.vercel.app |
| Live site (Render, Docker image; sleeps after 15 min idle) | https://last-mile-ops-desk.onrender.com                                   |
| Health check                                               | add `/api/health` to either URL; healthy = `"ok": true`                   |
| Code                                                       | https://github.com/Mahimamira/last-mile-ops-desk                          |
| Pipeline runs                                              | GitHub → Actions tab                                                      |
| Logs                                                       | Vercel → project → Logs · Render → service → Logs                         |
| Uptime check                                               | GitHub → Actions → "Uptime check" (every 30 minutes; emails on failure)   |

## How a change goes live

1. Make a branch, commit, push, open a pull request.
2. CI runs lint, 63 unit tests, 292 Postman assertions, 31 Selenium tests and a Docker build.
   `main` is protected, so the PR cannot be merged until all of them pass.
3. Merge. Vercel deploys main straight away. Render deploys main only after the CI checks pass.

## Site is down: checklist

1. Open `/api/health` on both URLs. Is one down, or both?
2. If it's Render and it's just slow: it may be waking up from sleep. Wait 1 minute and retry.
3. Check the hosting status pages: https://www.vercel-status.com and https://status.render.com
4. Open the logs (see above). Look at the newest error.
5. Was there a deploy just before it broke? If yes, **roll back first, investigate after.**

## How to roll back

- **Vercel:** project → Deployments → the last good one → "…" → Promote to Production.
- **Render:** service → Events → the last good deploy → Rollback.
- **Git (fixes both):** `git revert <bad commit>` in a branch, open a PR, merge. The pipeline ships the fix.

## Reset the demo data

Click "Reset demo" in the app header, or send `POST /api/system/reset`.

## Owner

Mahima Mira. Contact: (your email)
