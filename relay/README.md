# Camera relay

Lets the table monitor use a live camera. Needs `ffmpeg` installed.

```
CAMERA_URL='rtsp://user:password@192.168.1.20:554/stream1' npm run relay
```

Then in the monitor choose **Live camera**, keep the default address `http://localhost:8787/stream.mjpg` and paste the token the relay printed.

- The camera address is only read from the `CAMERA_URL` environment variable. Don't commit it or put it in a `.env` file that is tracked.
- Listens on `127.0.0.1` only and allows the dev page origin (`ALLOWED_ORIGIN`, default `http://localhost:5173`). Setting `HOST=0.0.0.0` exposes the camera to your network, so add authentication first.
- A token is always required, so other web pages can't load the stream. Without `RELAY_TOKEN` one is generated and printed at startup; paste it into the monitor's token box. To reach the relay from another machine set `HOST` **and** your own `RELAY_TOKEN`. Requests with the wrong `Host` header or from other sites are refused, and ffmpeg gets read timeouts and only the protocols it needs. Caps at `MAX_VIEWERS` (4) watchers.
- RTSP and plain HTTP are not encrypted. Keep the camera on a private network or VPN, and put the relay behind HTTPS (reverse proxy) if it leaves this computer.
- Only the one camera named in `CAMERA_URL` can be streamed. The browser never sends camera addresses, so it can't be used to probe your network.
- Pulls from the camera only while a page is watching. Options: `PORT`, `FPS` (5), `WIDTH` (960).
- To try it without a camera: `ALLOW_FILE=1 CAMERA_URL=clip.mp4 npm run relay` plays a file on a loop like a live feed.

## Privacy
The monitor only draws boxes around people. It doesn't identify anyone, and no frames are stored or sent anywhere (webhooks carry only the alert text). Tell guests and staff that a camera is used for table monitoring, for example with a sign.
