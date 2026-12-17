/**
 * `screenShare`: how the screen is captured. What reaches `getDisplayMedia`,
 * what is refused and when, and that leaving it out changes nothing.
 */
import { describe, expect, it } from "vitest";

import { FakeMediaDevices } from "../lab/fakeMediaDevices";
import { SCREEN_CONSTRAINTS, VoqalizeMediaManager } from "../src/mediaManager";
import type { ScreenShareOptions } from "../src/mediaManager";
import { createVoqalizeTransport } from "../src/transport";

/** A fake that also keeps the raw `getDisplayMedia` argument, `max` included. */
class RecordingDevices extends FakeMediaDevices {
  readonly rawDisplayCalls: (DisplayMediaStreamOptions | undefined)[] = [];
  override getDisplayMedia(constraints?: DisplayMediaStreamOptions) {
    this.rawDisplayCalls.push(constraints);
    return super.getDisplayMedia(constraints);
  }
}

async function videoAskedFor(screenShare?: ScreenShareOptions): Promise<MediaTrackConstraints> {
  const devices = new RecordingDevices();
  const manager = new VoqalizeMediaManager({
    mediaDevices: devices,
    publishWatchdogMs: 0,
    ...(screenShare ? { screenShare } : {}),
  });
  await expect(manager.enableScreenShare(true)).resolves.toBe("started");
  expect(devices.rawDisplayCalls).toHaveLength(1);
  const video = devices.rawDisplayCalls[0]?.video;
  expect(typeof video).toBe("object");
  await manager.enableScreenShare(false);
  return video as MediaTrackConstraints;
}

describe("screenShare", () => {
  it("left out, asks for exactly what it asked for before the option existed", async () => {
    expect(await videoAskedFor()).toEqual({
      width: { max: 1920 },
      height: { max: 1080 },
      frameRate: { ideal: 5 },
    });
    expect(await videoAskedFor({})).toEqual(SCREEN_CONSTRAINTS);
  });

  it("maxFrameRate is sent as both the ideal and the ceiling", async () => {
    expect(await videoAskedFor({ maxFrameRate: 15 })).toEqual({
      width: { max: 1920 },
      height: { max: 1080 },
      frameRate: { ideal: 15, max: 15 },
    });
  });

  it("maxWidth and maxHeight bound the captured frame, each on its own", async () => {
    expect(await videoAskedFor({ maxWidth: 1280 })).toEqual({
      width: { max: 1280 },
      height: { max: 1080 },
      frameRate: { ideal: 5 },
    });
    expect(await videoAskedFor({ maxWidth: 2560, maxHeight: 1440, maxFrameRate: 30 })).toEqual({
      width: { max: 2560 },
      height: { max: 1440 },
      frameRate: { ideal: 30, max: 30 },
    });
  });

  it("does not disturb the picker hints", async () => {
    const devices = new RecordingDevices();
    const manager = new VoqalizeMediaManager({
      mediaDevices: devices,
      publishWatchdogMs: 0,
      screenShare: { maxFrameRate: 15 },
    });
    await manager.enableScreenShare(true, { displaySurface: "window" });
    expect(devices.rawDisplayCalls[0]?.video).toMatchObject({
      displaySurface: "window",
      frameRate: { ideal: 15, max: 15 },
    });
    await manager.enableScreenShare(false);
  });

  it("the screen's sender policy follows maxFrameRate", () => {
    const devices = new FakeMediaDevices();
    const plain = new VoqalizeMediaManager({ mediaDevices: devices, publishWatchdogMs: 0 });
    const faster = new VoqalizeMediaManager({
      mediaDevices: devices,
      publishWatchdogMs: 0,
      screenShare: { maxFrameRate: 20 },
    });
    expect(plain.encodingPolicy().screenVideo.maxFramerate).toBe(5);
    expect(faster.encodingPolicy().screenVideo.maxFramerate).toBe(20);
    expect(faster.encodingPolicy().video).toEqual(plain.encodingPolicy().video);
  });

  it.each([
    [{ maxFrameRate: 0 }, /maxFrameRate must be a whole number from 1 to 30, got 0/],
    [{ maxFrameRate: 31 }, /maxFrameRate/],
    [{ maxFrameRate: 7.5 }, /maxFrameRate/],
    [{ maxFrameRate: Number.NaN }, /maxFrameRate/],
    [{ maxFrameRate: "15" }, /maxFrameRate/],
    [{ maxWidth: 100 }, /maxWidth must be a whole number from 160 to 3840/],
    [{ maxHeight: 5000 }, /maxHeight must be a whole number from 120 to 2160/],
  ])("refuses %o when the manager is built", (screenShare, message) => {
    expect(
      () =>
        new VoqalizeMediaManager({
          mediaDevices: new FakeMediaDevices(),
          screenShare: screenShare as ScreenShareOptions,
        }),
    ).toThrow(RangeError);
    expect(
      () =>
        new VoqalizeMediaManager({
          mediaDevices: new FakeMediaDevices(),
          screenShare: screenShare as ScreenShareOptions,
        }),
    ).toThrow(message);
  });

  it("refuses a field it does not know, such as frameRate", () => {
    expect(
      () =>
        new VoqalizeMediaManager({
          mediaDevices: new FakeMediaDevices(),
          screenShare: { frameRate: 15 } as ScreenShareOptions,
        }),
    ).toThrow(/screenShare\.frameRate is not an option; use maxFrameRate, maxWidth, maxHeight/);
  });

  it("createVoqalizeTransport refuses screenShare beside a mediaManager", () => {
    const mediaManager = new VoqalizeMediaManager({
      mediaDevices: new FakeMediaDevices(),
      publishWatchdogMs: 0,
    });
    expect(() =>
      createVoqalizeTransport({ mediaManager, screenShare: { maxFrameRate: 15 } }),
    ).toThrow(TypeError);
  });

  it("createVoqalizeTransport checks screenShare before building anything", () => {
    expect(() => createVoqalizeTransport({ screenShare: { maxFrameRate: 60 } })).toThrow(
      RangeError,
    );
  });
});
