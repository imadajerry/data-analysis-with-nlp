# Table monitor service

Watches the camera all the time, keeps table states, timers and alerts, and pushes live updates to every open screen. It does the detecting itself, so it keeps working when no browser is open, a phone locks, or a screen sleeps. Needs Node 20+ and `ffmpeg`.

```
CAMERA_URL='rtsp://user:password@192.168.1.20:554/stream1' npm run service
```

It prints an access token. In the monitor, choose **Live camera**, keep the address `http://localhost:8787`, paste the token, and connect. Draw tables and the waiting area on the picture once; they are saved on the service and shown on every screen.

## Settings (environment variables)
| Variable | Meaning |
|---|---|
| `CAMERA_URL` | Camera address (`rtsp://`, `rtsps://`, `http(s)://`). Only ever read from here. |
| `SERVICE_TOKEN` | Your own access token. Without it one is generated and printed per run. Required for a non-local `HOST`. |
| `HOST`, `PORT` | Default `127.0.0.1:8787` (this computer only). |
| `ALLOWED_ORIGIN` | The page's address, default `http://localhost:5173`. |
| `WEBHOOK_URL` | Optional `https://` address (Slack, n8n…). Gets each new alert as `{text, type, severity}`. One post per 2 s. |
| `DATA_DIR` | Where layout and table state are saved (default `./data`, git-ignored). |
| `EVENT_DAYS` | Table events older than this many days are deleted (default 14). |
| `MAX_SCREENS`, `MAX_VIEWERS` | Caps on live screens (20) and picture viewers (4). |
| `ALLOW_FILE=1` | Test only: let `CAMERA_URL` be a video file played on a loop. |
| `DETECTOR=demo` | Test only: scripted people instead of the model. |

## Staying up
- If the camera, the network or ffmpeg fails, it restarts ffmpeg with a growing delay (2 s up to 30 s), forever. A hung camera (no picture for 20 s) is restarted too.
- After 8 s without pictures the feed counts as **stale**: screens grey out the tables and say so, timers keep counting, and no new alerts are raised from old data. When pictures return, nobody is treated as having left or arrived during the gap.
- Table state is saved every 5 s and on shutdown. After a restart or crash the tables, timers, dismissed and snoozed alerts carry on; alerts are not repeated.
- Detection drops frames rather than queueing them, history is capped (500 events), and the saved data holds only table events.

## Security
- A token is always required (`?token=` for the picture and event streams, `Authorization: Bearer` for changes). Requests with a wrong `Host` or from other sites are refused.
- Binds to this computer only. Setting `HOST` to expose it needs your own `SERVICE_TOKEN`. Use a VPN or an HTTPS reverse proxy if it leaves the machine: RTSP and plain HTTP are not encrypted.
- The browser cannot choose what the service connects to; there is exactly one camera, set by `CAMERA_URL`.
- No pictures are saved, only table events. Person boxes are sent to open screens for the overlay and never stored. The camera address shows in this computer's process list, so run it on a machine you control.
- Webhook messages carry alert text only. The webhook call refuses redirects.
- A self-chosen `SERVICE_TOKEN` must be at least 16 characters. Ten wrong tokens in a minute from one address lock that address out for the rest of the minute. Idle or slow connections time out before authentication.
- The `?token=` address used by the picture and event streams can end up in browser history and proxy logs. Rotate the token (restart with a new `SERVICE_TOKEN`) when a screen is retired.
- The camera address is passed to ffmpeg, so other users on the same computer can read the password from the process list. Run the service on a single-user machine (or mount `/proc` with `hidepid=2`), and give it a view-only camera account with a unique password.
- The data folder is restricted to your user (mode 0700, files 0600).

## Privacy
The monitor only looks for people-shaped boxes. It doesn't identify anyone. Tell guests and staff that a camera is used for table monitoring, for example with a sign.

## Testing
`npm test` covers the logic. `node scripts/soak.js 10 coco` runs the service against a fake camera that drops out every minute, hard-kills the service halfway, and reports memory and recovery.
