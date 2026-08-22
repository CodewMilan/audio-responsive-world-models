import { describe, expect, it, vi } from "vitest";
import {
  SOURCE_TRACK,
  applyLiveBacklogPolicy,
  publishLiveSource,
  unpublishLiveSource,
} from "../app/lib/reactor/x2Session";

describe("x2Session transport helpers", () => {
  it("forces newest-frame backlog policy", async () => {
    const setKeepBacklog = vi.fn(async () => {});
    await applyLiveBacklogPolicy({ setKeepBacklog });
    expect(setKeepBacklog).toHaveBeenCalledWith({ keep_backlog: false });
  });

  it("publishes the live camera on the source track", async () => {
    const publish = vi.fn(async () => {});
    const track = { id: "cam" } as MediaStreamTrack;
    await publishLiveSource({ publish }, track);
    expect(publish).toHaveBeenCalledWith(SOURCE_TRACK, track);
  });

  it("unpublishes the source track", async () => {
    const unpublish = vi.fn(async () => {});
    await unpublishLiveSource({ unpublish });
    expect(unpublish).toHaveBeenCalledWith(SOURCE_TRACK);
  });
});
