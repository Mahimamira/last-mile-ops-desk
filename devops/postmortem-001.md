# Postmortem 001: bad database setting on Render

Blameless: this is about what happened and how to stop it happening again, not about who did it.

|          |                                                                                                          |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Date     | 2026-12-05                                                                                               |
| Duration | 15 minutes 16 seconds                                                                                    |
| Impact   | (Was the site down for users? Or did the bad deploy fail while the old version kept running? Say which.) |
| Status   | Resolved                                                                                                 |

## Summary

A deploy to Render used a database path the app was not allowed to write to (`OPS_DB_PATH=/nope/ops.db`).
The app could not create its database, so `/api/health` failed. (One more sentence on what users saw.)

## Timeline (IST)

| Time  | What happened                                                              |
| ----- | -------------------------------------------------------------------------- |
| 00:00 | Set `OPS_DB_PATH=/nope/ops.db` on Render and saved, which started a deploy |
| 00:00 | (What did Render show? Deploy failed / health check failed?)               |
| 00:00 | (Did the uptime check go red? When did the email arrive?)                  |
| 00:00 | Opened the runbook and followed the "Site is down" checklist               |
| 00:00 | Found the cause in the Render logs: (copy the error line)                  |
| 00:00 | Removed the bad setting and redeployed                                     |
| 00:00 | `/api/health` showed `"ok": true` again                                    |

## Root cause

The setting pointed to a folder that the app's user (`node`, not root) cannot create. The app needs a folder
it can write to for its database.

## What went well

- (For example: the health check caught it, Render did not switch to the broken version, the runbook was clear.)

## What went badly

- (For example: nothing tested the setting before it went live.)

## What we'll change

| Action                                                                                 | Done? |
| -------------------------------------------------------------------------------------- | ----- |
| Only change hosting settings in a quiet moment, and check `/api/health` straight after | ☐     |
