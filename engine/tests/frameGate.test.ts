import { describe, expect, it } from "vitest";
import { createFrameGate } from "../app/lib/camera/frameGate";

/** Decoder whose completion time is controlled per frame id. */
function controllableDecoder() {
  const resolvers = new Map<number, (v: string) => void>();
  const decode = (jpeg: Uint8Array) =>
    new Promise<string>((resolve) => {
      resolvers.set(jpeg[0]!, resolve);
    });
  return {
    decode,
    finish(id: number) {
      const r = resolvers.get(id);
      if (!r) throw new Error(`no pending decode for ${id}`);
      resolvers.delete(id);
      r(`frame-${id}`);
    },
    pendingIds: () => [...resolvers.keys()],
  };
}

const jpegFor = (id: number) => new Uint8Array([id]);
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createFrameGate", () => {
  it("presents frames in submission order", async () => {
    const painted: number[] = [];
    const gate = createFrameGate<string>({
      decode: async (jpeg) => `frame-${jpeg[0]}`,
      present: (_v, frameId) => painted.push(frameId),
    });

    gate.submit(1, jpegFor(1));
    await tick();
    gate.submit(2, jpegFor(2));
    await tick();
    gate.submit(3, jpegFor(3));
    await tick();

    expect(painted).toEqual([1, 2, 3]);
  });

  it("never paints a frame older than what is already on screen", async () => {
    // This is the regression: with an unserialized decode per frame, a slow
    // frame 1 would land after a fast frame 2 and rewind the canvas.
    const painted: number[] = [];
    const gate = createFrameGate<string>({
      decode: async (jpeg) => `frame-${jpeg[0]}`,
      present: (_v, frameId) => painted.push(frameId),
    });

    gate.submit(5, jpegFor(5));
    await tick();
    gate.submit(3, jpegFor(3));
    gate.submit(4, jpegFor(4));
    await tick();

    expect(painted).toEqual([5]);
    expect(gate.presentedFrameId).toBe(5);
    expect(gate.stats.droppedStale).toBe(2);
  });

  it("serializes decodes — only one is ever in flight", async () => {
    const decoder = controllableDecoder();
    const painted: number[] = [];
    const gate = createFrameGate<string>({
      decode: decoder.decode,
      present: (_v, frameId) => painted.push(frameId),
    });

    gate.submit(1, jpegFor(1));
    await tick();
    gate.submit(2, jpegFor(2));
    gate.submit(3, jpegFor(3));
    await tick();

    // Frames 2 and 3 must not have started decoding while 1 is outstanding.
    expect(decoder.pendingIds()).toEqual([1]);

    decoder.finish(1);
    await tick();
    await tick();

    // Only the newest queued frame survives the wait.
    expect(decoder.pendingIds()).toEqual([3]);
    expect(painted).toEqual([1]);
  });

  it("drops superseded frames instead of showing them late", async () => {
    const decoder = controllableDecoder();
    const painted: number[] = [];
    const gate = createFrameGate<string>({
      decode: decoder.decode,
      present: (_v, frameId) => painted.push(frameId),
    });

    gate.submit(1, jpegFor(1));
    await tick();
    for (const id of [2, 3, 4, 5]) gate.submit(id, jpegFor(id));
    await tick();

    decoder.finish(1);
    await tick();
    await tick();
    decoder.finish(5);
    await tick();
    await tick();

    expect(painted).toEqual([1, 5]);
    expect(gate.stats.droppedSuperseded).toBe(3);
  });

  it("disposes a decoded frame that lost the race", async () => {
    const decoder = controllableDecoder();
    const disposed: string[] = [];
    const gate = createFrameGate<string>({
      decode: decoder.decode,
      present: () => {},
      dispose: (v) => disposed.push(v),
    });

    gate.submit(1, jpegFor(1));
    await tick();
    gate.stop();
    decoder.finish(1);
    await tick();

    expect(disposed).toEqual(["frame-1"]);
  });

  it("survives a corrupt frame and keeps going", async () => {
    const painted: number[] = [];
    const gate = createFrameGate<string>({
      decode: async (jpeg) => {
        if (jpeg[0] === 2) throw new Error("corrupt");
        return `frame-${jpeg[0]}`;
      },
      present: (_v, frameId) => painted.push(frameId),
    });

    gate.submit(1, jpegFor(1));
    await tick();
    gate.submit(2, jpegFor(2));
    await tick();
    gate.submit(3, jpegFor(3));
    await tick();

    expect(painted).toEqual([1, 3]);
    expect(gate.stats.droppedUndecodable).toBe(1);
  });

  it("accepts nothing after stop", async () => {
    const gate = createFrameGate<string>({
      decode: async () => "x",
      present: () => {},
    });
    gate.stop();
    expect(gate.submit(1, jpegFor(1))).toBe(false);
  });
});
