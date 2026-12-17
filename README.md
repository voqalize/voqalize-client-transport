# @voqalize/client-transport

Local media for [pipecat](https://github.com/pipecat-ai/pipecat)'s
`SmallWebRTCTransport`.

[![CI](https://github.com/voqalize/voqalize-client-transport/actions/workflows/ci.yml/badge.svg)](https://github.com/voqalize/voqalize-client-transport/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@voqalize/client-transport.svg)](https://www.npmjs.com/package/@voqalize/client-transport)
[![license](https://img.shields.io/npm/l/@voqalize/client-transport.svg)](./LICENSE)

`SmallWebRTCTransport` ships with a proprietary `MediaManager` as its default;
this is an open implementation of the same `MediaManager` protocol, built on
`navigator.mediaDevices` alone.

```bash
npm install @voqalize/client-transport @pipecat-ai/client-js
```

This package carries pipecat's `SmallWebRTCTransport` itself, built without
daily-js, so you do not install `@pipecat-ai/small-webrtc-transport` and no
bundler configuration is needed to keep daily out of your app.

## Use it

```ts
import { PipecatClient } from "@pipecat-ai/client-js";
import { createVoqalizeTransport } from "@voqalize/client-transport";

const transport = createVoqalizeTransport({
  webrtcRequestParams: { endpoint: "https://your-server.example.com/api/offer" },
});

const client = new PipecatClient({ transport, enableMic: true, enableCam: false });
await client.connect();
```

Everything else stays as it is. `client.enableMic()`, `client.updateCam()`,
`client.enableScreenShare()`, `client.getAllMics()` and the `onTrackStarted` /
`onDeviceError` / `onLocalAudioLevel` callbacks all behave the way pipecat
documents them, because
this is pipecat's own transport with one class swapped out.

`createVoqalizeTransport` accepts every `SmallWebRTCTransport` option, and
`screenShare` (see [Screen share: frame rate and size](#screen-share-frame-rate-and-size)).
The rest of the manager's behaviour is fixed: the camera is released when the
user turns it off (a camera light still on afterwards is a trust problem), and
the microphone is held (re-acquiring it costs a gap in the conversation).

### Play the agent on an element the manager knows

`SmallWebRTCTransport` owns no playback element. Give the manager yours, and
keep setting its `srcObject` from `onTrackStarted` as you do today:

```ts
import { VoqalizeMediaManager, createVoqalizeTransport } from "@voqalize/client-transport";

const mediaManager = new VoqalizeMediaManager();
const transport = createVoqalizeTransport({ mediaManager, webrtcRequestParams });
const detach = mediaManager.bindOutputElement(audioEl);
detach(); // on unmount
```

A bound element gets what pipecat has no channel for, with nothing for the app
to handle:

- **Speaker routing.** It follows `updateSpeaker()`, now and on every later
  change.
- **Blocked autoplay.** A browser that has not seen a user gesture refuses to
  play, silently. The manager retries from inside the user's next tap or key
  press on the page.
- **An element that stops playing.** On Android Chrome, a page that takes over
  a live call can give the element the agent's track, resolve `play()`, and
  output nothing: packets arrive, the samples played stand still, and about a
  second in the element errors and pauses for good. The manager re-attaches
  the same track and plays it again. An element you paused is left alone.
  [The measurement](docs/FINDINGS.md#android-chrome-stops-playing-a-taken-over-call).

### Know what is wrong with the call

`onCallHealthChanged` tells the page what is wrong with the microphone, camera,
speaker, screen share and connection, and what the user can do about it. It
calls the listener at once with the current state, and again whenever a part
changes. Every snapshot is frozen.

```ts
const stop = mediaManager.onCallHealthChanged(({ mic, connection }) => {
  if (mic.state === "failed") showMicHelp(mic.problem, mic.fixes);
  if (connection.state === "disconnected" && connection.reason === "unreachable") {
    showNetworkHelp();
  }
});
```

It starts before `connect()`, so a page can catch a blocked or silent
microphone on its join screen rather than after the agent's greeting. Before
then, `connection` is `{ state: "disconnected" }` with no `reason`: no call
has been tried yet.

Every list here is open. A later version may add a state, a problem code, a
fix or a trait, so give each `switch` a default that shows something generic
rather than nothing.

pipecat's client already has `client.mediaState`, which says whether each
device was granted. Use it if that is all your page needs. `onCallHealthChanged`
adds only what `mediaState` cannot say: a microphone that is open and silent,
a black camera, a device another app takes mid-call, recovery, what the user
can do about it, and the speaker, screen share and connection. Where the two
name the same problem they use the same word (`blocked`, `already-in-use`,
`not-found`, `not-supported`, `unknown`).

The package exports `CallHealth`, `CallHealthListener` and the type of each
part (`CaptureHealth`, `SpeakerHealth`, `ScreenHealth`, `ConnectionHealth`).
Name anything inside them through those: `CallHealth["connection"]["uplink"]`,
or `Extract<CaptureHealth, { state: "failed" }>["problem"]`.

**`mic` and `cam`**

| State        | What it means                                                                                                                  | What a page might say                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `off`        | Not wanted, or not opened yet.                                                                                                 | Nothing.                                       |
| `asking`     | The browser is showing its permission prompt.                                                                                  | "Allow the microphone to talk to the agent."   |
| `starting`   | Open, and listening for the first sound or picture.                                                                            | Nothing, or a spinner.                         |
| `live`       | Working. `signal` says how it was measured.                                                                                    | Nothing.                                       |
| `muted`      | Open, and the user turned it off in the page.                                                                                  | Your own mute indicator.                       |
| `degraded`   | Was working and has gone silent or still. `problem` and `fixes` say why.                                                       | "We can't hear you. Is your microphone muted?" |
| `recovering` | Being reopened: `cause` is `device-lost` (unplugged), `interrupted` (the system took it), `permission-granted` or `no-signal`. | "Reconnecting your microphone…"                |
| `failed`     | It will not work until the user does something. `problem` and `fixes` say what.                                                | See the tables below.                          |

`live.signal.local` is measured in the page once its audio context runs, which
a browser may hold until the page's first gesture: until then it is
`unmeasured`. `live.signal.server` is what the voice runtime decoded; `none`
means no packets reached it. A microphone that gives nothing is reopened once
before it is `failed` with `no-signal`. A quiet room is not silence, a single
click is not a voice, and a muted microphone is never judged silent. Nor is a
`virtual` one: a noise-gated microphone (Krisp, NVIDIA Broadcast) gives exact
zeros whenever nobody speaks. Where the
page can measure, its own reading decides; the voice runtime's `silent` stands
in only where it cannot. The camera is judged by the voice runtime alone: its
`signal.local` is always `unmeasured`, and `signal.server` is `silent` for a
black picture and `none` for no frames. No frames is `degraded`, with only
`choose-another-device` to offer, while the voice runtime still receives the
microphone and the uplink grades better than `poor`; otherwise the connection
explains it, and the camera stays `live`. A closed shutter is reported a little
over 2 s after the camera switches on, and only once the call is up: there is
no camera verdict before it, so a pre-join screen that wants one keeps its own
preview check. When `live` follows `recovering`, `live.recovered`
says which device it came from and why.

| `problem.code`     | What it means                                                                                                                                 | What a page might say                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `blocked`          | Permission refused. `by` says who: `user`, `page` (its embedding forbids capture), `policy` (an admin), `os`, `in-app-browser`, or `unknown`. | "Microphone access is blocked." Then the fixes.      |
| `prompt-dismissed` | The user closed the prompt without answering.                                                                                                 | "Allow the microphone to continue."                  |
| `already-in-use`   | The system would not open the device; usually another app holds it.                                                                           | "Another app is using your microphone."              |
| `not-found`        | There is no such device.                                                                                                                      | "No microphone found."                               |
| `no-signal`        | Open, but nothing comes out: a hardware mute, a volume at zero, a closed camera shutter, or an OS privacy switch.                             | "We can't hear you."                                 |
| `interrupted`      | Comes back muted again and again with the page in front: something else holds the device. Clears by itself once it lets go.                   | "Your microphone was taken by another app or call."  |
| `not-supported`    | This browser cannot capture at all.                                                                                                           | "Open this page in Chrome, Safari, Edge or Firefox." |
| `unknown`          | The browser gave an error nobody recognises.                                                                                                  | "Something stopped your microphone."                 |

| Fix                     | What the user does                                                            |
| ----------------------- | ----------------------------------------------------------------------------- |
| `ask-again`             | Tries again; the page calls `enableMic(true)` / `enableCam(true)` from a tap. |
| `allow-in-browser`      | Allows the site in the browser's address-bar or site settings.                |
| `allow-in-os-settings`  | Allows the browser in the operating system's privacy settings.                |
| `open-in-browser`       | Leaves the in-app browser for a real one.                                     |
| `contact-admin`         | Asks whoever manages the device.                                              |
| `fix-page-embedding`    | For the site's developer: the iframe needs `allow="microphone; camera"`.      |
| `unmute-hardware`       | Flips the mute switch on the headset or keyboard.                             |
| `raise-input-volume`    | Turns the input volume up.                                                    |
| `close-other-apps`      | Quits the app that holds the device.                                          |
| `open-camera-shutter`   | Slides the privacy shutter open.                                              |
| `start-camera-app`      | Starts the app behind a virtual camera (NVIDIA Broadcast, OBS, a phone link). |
| `connect-a-device`      | Plugs one in.                                                                 |
| `choose-another-device` | Picks another from the device list.                                           |

`fixes` is ordered most likely first. Devices carry `traits`: `loopback`,
`virtual`, `bluetooth-handsfree` and `display-audio`. A loopback device that
is only the system default is passed over for a real microphone; one the user
picked is kept.

**`speaker`** is `idle`, `playing`, `blocked` (the browser holds audio back
until a gesture: show a "tap to hear" button that calls `resumePlayback()`) or
`recovering` with `cause: "stalled"`. `playing` carries `signal: "unmeasured"`
today: the page does not yet measure what reaches the speaker, so it never
claims `sound`.

**`screen`** is `not-supported`, `off`, `asking`, `live` or `failed`. It ends
`off` with `ended: "user"` when the browser's own Stop button ended it, and
`"app"` when the page did. Closing the picker is not a failure:
`enableScreenShare` resolves `"cancelled"`.

**`connection`** is `connecting`, `connected`, `reconnecting` or
`disconnected`. Its `reason` is `ended` when the call was hung up, and
`unreachable` when no media path formed: at once when ICE fails before the
call was ever up, or after 30 s of `connecting` or `reconnecting`. It is
`refused` when the server turned the call down with a 4xx: an expired or ended
session, a quota, a key it does not accept. Retrying will not help there, and
a page usually needs a new session. The 30 s
does not run out while the browser's permission prompt is open. When the call
is given up as unreachable while `connect()` is still pending, `connect()`
rejects as a disconnect does; read `connection.reason` for why. `connected`
grades the `uplink` (as the voice runtime sees it) and the `downlink` (as this
page sees it) as `good`, `fair`, `poor`, `bad` or `unknown`.

The voice runtime's readings arrive on their own RTVI label, `voqalize`
(`caller-audio`, `caller-video` and `network-quality`). The transport reads them and does not
pass them to your app. Use one page per call: a second tab on the same
session is not supported yet.

`enableScreenShare(true, hints)` passes `hints` such as `displaySurface` to the
browser's picker, and resolves `"cancelled"` when the user closes the picker.
That is not an error.

### Screen share: frame rate and size

By default the screen is captured at up to 5 frames per second and up to
1920 × 1080. That suits a screen people read. When motion matters, such as
typing, scrolling or code being edited, raise the frame rate:

```ts
const transport = createVoqalizeTransport({
  webrtcRequestParams,
  screenShare: { maxFrameRate: 15 },
});
```

With your own manager, give it to the manager instead. Passing `screenShare`
to `createVoqalizeTransport` beside a `mediaManager` throws a `TypeError`.

```ts
const mediaManager = new VoqalizeMediaManager({ screenShare: { maxFrameRate: 15 } });
const transport = createVoqalizeTransport({ mediaManager, webrtcRequestParams });
```

| Field          | Default | Allowed               | Meaning                                     |
| -------------- | ------- | --------------------- | ------------------------------------------- |
| `maxFrameRate` | 5       | whole number 1–30     | Up to this many frames per second.          |
| `maxWidth`     | 1920    | whole number 160–3840 | The captured frame fits inside this width.  |
| `maxHeight`    | 1080    | whole number 120–2160 | The captured frame fits inside this height. |

Every field is a ceiling, not a promise. A screen is captured only when
something on it changes, so a still screen sends fewer frames, and on a busy
uplink the browser drops frames rather than resolution. The frame keeps the
screen's aspect ratio inside `maxWidth` × `maxHeight`, and a smaller screen is
never scaled up. A value outside the range, or a field not in the table,
throws when the transport or manager is built, not when someone first shares.

More frames need more bits. Your server caps the screen lane's bitrate; at a
higher frame rate, check that cap leaves room for the motion you expect.

### Keep the call across page loads

A full page load — a reload, or a link to another page of the same site —
closes the connection. If your server holds a dropped call for a few seconds
and takes the same request again as the same call, the next page can carry on
where the last one stopped:

```ts
const transport = createVoqalizeTransport({ keepAcrossPageLoads: true, mediaManager });
const client = new PipecatClient({ transport, enableMic: true });

// On every page load:
if (transport.hasLiveCall) await client.connect(); // rejoin, no arguments
// …and from your "Start" button, as before:
// await client.startBotAndConnect(...) or client.connect(params)

// From your "End call" button:
client.disconnectBot();
await client.disconnect();
```

- The transport remembers, in `sessionStorage`, the request each `connect()`
  used: per tab, so a second tab starts its own call. A request you pass to
  `connect()` always wins.
- It forgets the call on `disconnectBot()`, and when the server refuses an
  offer (a 4xx), so a call that ended while nobody was looking makes
  `connect()` reject once and `hasLiveCall` turn false.
- It never connects by itself, and never hangs up when the page unloads. Don't
  call `client.disconnect()` on `pagehide` either: that is the page load you
  want to survive, and the server ends an abandoned call on its own.
- Rejoin on load without asking for a tap, with the microphone on: an open
  microphone is what lets the new page play the agent without one. Initialize
  devices before `connect()`; for a user who was muted, disable the mic after
  it opens rather than never opening it. Where the browser still holds the
  agent's audio back, the manager plays it when the mic opens or on the user's
  next tap or key press.
  [The measurement](docs/FINDINGS.md#a-page-load-mid-call-plays-without-a-tap-when-the-mic-is-open).
- The saved request carries the session's credentials. It never leaves the
  origin, but anything that can run script on your page can read it, as it can
  read the live client.
- A page restored from the back/forward cache brings back a client whose
  connection is gone: reload it (`pageshow` with `event.persisted`).

### If you build your transport somewhere else

Use the manager directly — but wire it, or mid-call device switches will never
reach the peer connection. This is not optional; see
[the injection seam](docs/DESIGN.md#the-injection-seam).

```ts
import { VoqalizeMediaManager, attachTrackChangedHandler } from "@voqalize/client-transport";

const mediaManager = new VoqalizeMediaManager();
const transport = new SmallWebRTCTransport({ ...yourOptions, mediaManager } as never);
attachTrackChangedHandler(transport, mediaManager);
```

The package exports `createVoqalizeTransport`, `VoqalizeMediaManager`,
`attachTrackChangedHandler` and the `VoqalizeTransportOptions` and
`ScreenShareOptions` types. The manager's members are pipecat's `MediaManager`
and `bindOutputElement()`, and its constructor takes `screenShare`; nothing else
is public.

## What it does that a thin wrapper would not

- **Publishes a clone, keeps the original.** The peer connection is handed
  `track.clone()`; the manager owns the capture track. pipecat stops sender
  tracks when it rebuilds a peer connection, and it rebuilds one on every
  reconnect — without this, reconnecting kills the microphone.
- **Republishes a clone that was stopped underneath it.** The failure is
  silent: `connected`, three m-lines, capture `live`, `packetsSent: 0` forever.
  [The measurement, and why the fix has to be a poll](docs/FINDINGS.md#every-reconnect-left-the-call-connected-and-silent).
- **Fixes the SDP shape.** Three `sendonly` transceivers — mic, camera, screen
  — created before the first offer. Starting a screen share mid-call adds no
  m-line and triggers no renegotiation.
- **Tunes each lane for what it carries.** Speech at 32 kbps on the mic;
  `maintain-framerate` on the camera; `maintain-resolution` at 1080p and 5 fps
  on the screen by default, because a shared screen is mostly read, not
  watched. `screenShare` raises the screen's frame rate where it is watched.
- **Serializes every mutation.** One queue. pipecat's interface declares
  `enableMic`/`updateCam` as returning `void`, so the transport never awaits a
  device switch and a user double-clicking a toggle would otherwise interleave
  two `getUserMedia` calls against one device.
- **Keeps the agent audible when the network changes.** pipecat's transport
  rebuilds the peer connection when the path dies, and then never reports the
  new connection's audio, so an app that plays the agent on `trackStarted`
  hears nothing for the rest of the call. This keeps that report, and rebuilds
  after 1.5 s of ICE `disconnected` instead of 5 s, or at once when the phone
  moves between Wi-Fi and cellular. `attachTrackChangedHandler()` installs it
  too.
- **Recovers from the things that actually happen.** A device that vanishes
  mid-acquire, a track that mutes and never unmutes, a `devicechange` burst
  Chrome fires before `enumerateDevices()` settles, a headset unplugged
  mid-sentence, the browser's own "Stop sharing" button.

## What it does not do

- **No screen audio.** pipecat's `MediaManager` has a `screenVideo` member and
  no `screenAudio`; capturing tab audio would need a fourth transceiver the
  interface cannot describe, and it would put system audio into the echo
  canceller's reference path.
- **No Web Audio in the capture path.** Neither the capture track nor the track
  the call sends goes through an `AudioContext`. `onLocalAudioLevel` (pipecat's
  `RTVIEvent.LocalAudioLevel`) is still emitted, on the scale and cadence
  Daily's manager uses, from a separate clone of the microphone that is
  analysed and played nowhere. `userStartedSpeaking()` and `bufferBotAudio()`
  are inert here; VAD belongs on the server.
- **No transport of its own.** Signalling, ICE, reconnection and renegotiation
  are all still pipecat's; the network-change fix above changes when pipecat
  rebuilds and what it reports, not how.

## Requirements

|                         |                                                              |
| ----------------------- | ------------------------------------------------------------ |
| `@pipecat-ai/client-js` | `>=1.13.0 <2` (peer)                                         |
| Browsers                | Chromium, Firefox and WebKit/Safari, all tested every commit |

This is a browser package. It is built for a page, has no Node entry point and
declares no `engines` — Node appears here only as the tool that builds and
tests it.

`@pipecat-ai/client-js` is a peer dependency and is never bundled — a second
copy in your tree would break `instanceof DeviceError`.

`@pipecat-ai/small-webrtc-transport` is bundled, at the version pinned in
`package.json`, with `@daily-co/daily-js` replaced by a stub. pipecat's
transport imports daily for `DailyMediaManager`, its default media manager,
which loads daily's call machine from `c.daily.co`; `createVoqalizeTransport()`
always supplies `VoqalizeMediaManager` instead, so that default is never built,
but a bundler keeps the import anyway. Import `SmallWebRTCTransport` from this
package if you need the type or `instanceof`. Constructing one yourself without
a `mediaManager` throws rather than reaching for daily. The bundled licences
are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Another package that imports `@pipecat-ai/small-webrtc-transport` or daily-js
itself, such as `@pipecat-ai/voice-ui-kit`, still brings daily into your app.
This package cannot remove that.

## More

[docs/DESIGN.md](docs/DESIGN.md) — the decisions the implementation turns on.
[docs/FINDINGS.md](docs/FINDINGS.md) — what was measured rather than assumed.
[CONTRIBUTING.md](CONTRIBUTING.md) — running the suites locally.

MIT © Voqalize. See [LICENSE](./LICENSE).
