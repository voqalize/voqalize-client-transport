# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.6.0] — 2026-12-17

### Added

- **`screenShare: { maxFrameRate, maxWidth, maxHeight }`**, on
  `createVoqalizeTransport` and on the `VoqalizeMediaManager` constructor: how
  the screen is captured. Each field is optional and a ceiling. Left out, the
  screen is captured exactly as before, at up to 5 fps and 1920 × 1080. A value
  out of range, or a field the type does not have, throws when the transport or
  manager is built. Passing `screenShare` to `createVoqalizeTransport` beside a
  `mediaManager` throws a `TypeError`. See the README's "Screen share: frame
  rate and size". The `ScreenShareOptions` type is exported.

## [0.5.0] — 2026-11-16

`mic.signal.server`, `cam.signal.server` and `connection.uplink` come from
Voqalize's voice runtime. Until it sends them they stay `unmeasured` and
`unknown`.

### Added

- **`onCallHealthChanged(listener)`** on `VoqalizeMediaManager`: the state of
  the microphone, camera, speaker, screen share and connection, why any of them
  is not working, and what would fix it. See the README. The `CallHealth`
  types are exported: `CallHealth`, its listener and the type of each part.
  Where pipecat's `mediaState` has a word for a problem, `CallHealth` uses it.
  Every list in them is open: handle values you do not know.
- `enableScreenShare(true, hints)` takes `ScreenPickerHints` for the browser's
  picker, and resolves `"started"` or `"cancelled"`; its type says so, with no
  `void` to handle. `enableScreenShare(false)` resolves nothing.
- A capture error the browser names in a way nobody recognises is `unknown`,
  pipecat's word, with `ask-again` and `choose-another-device`.
- A microphone that produces nothing is reopened once. If it is still silent,
  it is reported as `no-signal`.
- On first open, a loopback device that is only the system default is passed
  over for a real microphone.
- The transport reads the voice runtime's reports, under the RTVI label
  `voqalize`: whether the caller's audio arrived, whether their camera's picture
  did, and the uplink grade. A camera the voice runtime sees black is `no-signal`; its fixes
  are `open-camera-shutter`, or `start-camera-app` for a virtual camera.
- `connection.reason` is `refused` when the server answers the offer with a
  4xx: an expired or ended session, a quota, a key it does not accept.

### Changed

- **A call that cannot reach the server now ends.** Before, `connect()` kept
  retrying. Now the transport disconnects, and `connect()` rejects. This
  happens at once when ICE fails before the call was ever up, and after 30 s
  with no media path; the 30 s does not run out while a permission prompt is
  open. `connection.reason` is `unreachable`.
- A screen-share picker the user closes resolves `"cancelled"`. It no longer
  raises a `DeviceError` or an `onDeviceError`.
- Screen capture size is now a `max` of 1920×1080 rather than an `ideal`.
- `new VoqalizeMediaManager()` no longer throws on a page without
  `getUserMedia`. `mic` reports `failed` with `not-supported` instead.
- A missing or broken camera no longer takes the microphone down with it.
  When the combined request fails for any reason but a refusal, each device
  is opened on its own: the microphone opens, and `cam` reports why the
  camera did not. A refusal is not retried, because a second prompt would
  get the same answer.
- **daily-js is gone from apps that use this package.** pipecat's
  `SmallWebRTCTransport` imports `@daily-co/daily-js` at the top of its module
  for its default media manager. This package never builds that manager, but
  every bundler kept the import, so each app shipped daily's SDK and had to
  configure its own bundler to avoid it. The package now bundles pipecat's
  transport (1.10.8, unmodified) with daily replaced by a stub, and the build
  fails if daily's code or any import other than `@pipecat-ai/client-js`
  reaches `dist/`.
- `@pipecat-ai/small-webrtc-transport` is no longer a peer dependency. Remove
  it from your app unless something else there imports it.
  `SmallWebRTCTransport` and its option types (`IceConfig`,
  `SmallWebRTCTransportConnectionOptions`,
  `SmallWebRTCTransportConstructorOptions`) are exported from here.
- `events` and `lodash`, which pipecat's transport imports, are now
  dependencies of this package.
- The bundled transport's licence ships in `THIRD_PARTY_NOTICES.md`.

### Migrating

- **`network-quality` no longer reaches `onServerMessage`.** The voice runtime now sends it
  under the `voqalize` label, which pipecat does not pass to the app. Read
  `connection.uplink` from `onCallHealthChanged` instead.
- One page per call. A second tab on the same session is not supported yet.

## [0.4.1] — 2026-11-01

### Changed

- The `@pipecat-ai/small-webrtc-transport` peer floor is now 1.10.7. Before it,
  a 4xx from the offer endpoint was retried every 2 s and the transport then
  stopped with no error, so `connect()` rejected with `undefined` and a page
  had nothing to show. It also left `keepAcrossPageLoads` holding a call the
  server had refused: forgetting one needs the `.status` that 1.10.7 puts on
  the `TransportStartError` it stops with. 1.10.7 stops at the first 4xx.

## [0.4.0] — 2026-10-15

### Added

- `onLocalAudioLevel` (pipecat's `RTVIEvent.LocalAudioLevel`) is emitted again,
  as `DailyMediaManager` emits it: the microphone's peak level as linear
  amplitude from 0 to 1, held with a quarter decay, every 100 ms, from the
  moment the microphone is live and before any call. It stops while the
  microphone is disabled, follows a device switch, carries on through a
  reconnect, and stops with `disconnect()`. Its absence was a regression for
  anything that listens to the user, avatars included. Unlike Daily's, the
  level is a `number`, not a string, and it needs no `AudioWorklet`.
- The level is measured on its own clone of the microphone through an
  `AnalyserNode` connected to nothing (and, in Chromium, an `AudioContext` with
  no output device), so the capture track and the track the call sends still
  never pass through Web Audio. Where there is no `AudioContext` it is not
  emitted; while the autoplay policy holds the context it is not emitted until
  the next tap or key press.

## [0.3.2] — 2026-10-07

### Fixed

- 0.3.1's ICE fix, installed through `attachTrackChangedHandler(client.transport)`,
  broke every ICE state but `disconnected`: `client.transport` is pipecat's
  proxy, whose methods look themselves up again on each call, so the fix's
  call to the stock handler reached the fix again until the stack ran out. ICE
  `failed` no longer rebuilt the connection at all. `createVoqalizeTransport()`
  was unaffected.
- A network move now rebuilds a call on Safari. Whether a call was up was read
  from `connectionState`, which WebKit can leave at "connecting" for a call
  that is carrying audio; it is now read from ICE.

## [0.3.1] — 2026-10-07

### Fixed

- The agent is heard again after the network changes under a call. When the
  path dies (a phone leaving Wi-Fi for cellular), pipecat's transport rebuilds
  the peer connection, and closing the old one dropped the new connection's
  audio from its bookkeeping, so `trackStarted` never fired for it and an app
  that plays the agent from `trackStarted` stayed silent while the transcript
  kept coming. Stock pipecat 1.10.6 through 1.10.8 all do this; the fix is
  applied to the transport instance, without forking it.
- A dead path is rebuilt sooner: after 1.5 s of ICE `disconnected` rather than
  pipecat's 5 s, and at once when the browser reports a move between networks
  (`navigator.connection.type`, which Android Chrome reports) or comes back
  online. Nothing is rebuilt while the browser is offline.

Both are installed by `createVoqalizeTransport()` and by
`attachTrackChangedHandler()`.

## [0.3.0] — 2026-10-07

The public surface is now only what an application needs; everything else is
internal. 0.2.0 is deprecated.

### Removed (breaking)

- Every export but `createVoqalizeTransport`, `VoqalizeMediaManager`,
  `attachTrackChangedHandler` and the `VoqalizeTransportOptions` type: the
  `PlayoutGuard` class and its types, `normalizeDeviceError`, the
  `ENCODING_POLICY`, `CAMERA_CONSTRAINTS` and `SCREEN_CONSTRAINTS` constants,
  and the platform and pipecat structural types.
- `createVoqalizeTransport({ media })` and `transport.voqalizeMedia`. Construct
  the manager and pass it as `mediaManager` to reach `bindOutputElement()`.
- The manager's options. `new VoqalizeMediaManager()` takes none.
- `onPlaybackBlocked`, `onPlaybackRecovered`, `playoutGuard` and
  `resumePlayback()`, along with `playbackBlocked`, `setStatsSource()`,
  `setLocalTrackChangedHandler()`, `destroy()`, `encodingPolicy()`,
  `requestedMicId`, `requestedCamId` and `captureTracks()` on the manager.

### Added

- `createVoqalizeTransport({ keepAcrossPageLoads: true })` keeps a call
  through a reload or a link to another page on the same site: the transport
  remembers, for the tab, the request it connected with, and `connect()` with
  no arguments rejoins it. `transport.hasLiveCall` says there is one.
  `disconnectBot()` and a refused rejoin forget it. Nothing connects or hangs
  up by itself.

### Changed

- A bound element the browser refused to play is retried when the microphone
  opens, and from the user's next `pointerdown` or `keydown` on the page, by
  the manager. No app code.
- Playout recovery is judged tightly for 2 s after the agent's packets start
  (120 ms still, 5 packets) and loosely after (300 ms, 10 packets), so the
  measured Android failure is answered sooner and a healthy call later is left
  alone.

### Fixed

- Playout recovery no longer treats an engine whose stats lack
  `totalSamplesReceived` or `packetsReceived` as stalled forever; it answers
  the element's `error` alone there.
- A recovered `<video>` keeps its video track.
- Recoveries back off (500 ms, doubling) instead of spending the budget at
  once.
- The guard tells its own re-attach from the app's by the stream it set, not
  by `loadstart`, which every engine queues.
- A stats read the app overtook with a pause or a new source no longer
  re-attaches; a stall needs two still reads in a row; an aborted load is not
  an error to recover from.

## [0.2.0] — 2026-10-06

### Added

- Playout recovery for bound output elements. When packets for the element's
  track arrive and nothing is played, or the element raises `error`, the
  manager re-attaches the same track and plays it again, and reports it
  through `media.onPlaybackRecovered`. Measured on Android Chrome, where a
  page taking over a live call played nothing.
  [The measurement](docs/FINDINGS.md#android-chrome-stops-playing-a-taken-over-call).
  `media.playoutGuard` tunes it or, with `false`, turns it off.
- `PlayoutGuard`, the same logic for an element the manager does not own.
- `VoqalizeMediaManager.setStatsSource()`, which `attachTrackChangedHandler`
  now calls with the peer connection's `getStats`.

## [0.1.0] — 2026-09-07

First release.

### Added

- `VoqalizeMediaManager` — an implementation of pipecat's `MediaManager`
  protocol that owns the microphone, camera and screen share using nothing but
  `navigator.mediaDevices`.
- `createVoqalizeTransport()` — a stock `SmallWebRTCTransport` with the manager
  injected _and wired_. Injection alone is not enough; see
  [the injection seam](docs/DESIGN.md#the-injection-seam).
- `attachTrackChangedHandler()` — that wiring on its own, for an application
  that builds its transport elsewhere.
- Three fixed `sendonly` transceivers (audio, camera, screen) created before
  the first offer, so starting or stopping a screen share mid-call never
  renegotiates.
- Per-lane encoder policy: speech/32 kbps for the mic, motion +
  `maintain-framerate` for the camera, detail + `maintain-resolution` at
  1080p/5 fps for the screen.
- A watchdog that republishes a clone the transport stopped underneath us —
  without it, every reconnect leaves the call `connected` and silent.
  [The measurement](docs/FINDINGS.md#every-reconnect-left-the-call-connected-and-silent).
- Speaker routing (`bindOutputElement`) and blocked-autoplay recovery
  (`resumePlayback`), neither of which pipecat's callback surface has a place
  for.
- 70 contract cases run in two harnesses — node with a fake `MediaDevices`, and
  chromium/firefox/webkit with real ones — plus a controllable UDP relay that
  breaks and moves the network path under a live call.

[Unreleased]: https://github.com/voqalize/voqalize-client-transport/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/voqalize/voqalize-client-transport/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/voqalize/voqalize-client-transport/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/voqalize/voqalize-client-transport/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/voqalize/voqalize-client-transport/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/voqalize/voqalize-client-transport/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/voqalize/voqalize-client-transport/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/voqalize/voqalize-client-transport/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/voqalize/voqalize-client-transport/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/voqalize/voqalize-client-transport/releases/tag/v0.1.0
