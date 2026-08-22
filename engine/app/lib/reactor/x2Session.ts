import { LIVE_KEEP_BACKLOG } from "./x2Policy";

export const SOURCE_TRACK = "source";

export type X2LiveTransport = {
  publish: (name: string, track: MediaStreamTrack) => Promise<void>;
  unpublish: (name: string) => Promise<void>;
  setPrompt: (params: { prompt?: string }) => Promise<void>;
  setKeepBacklog: (params: { keep_backlog?: boolean }) => Promise<void>;
  reset: () => Promise<void>;
};

/** Newest-frame policy for a live camera. Call once the session is ready. */
export async function applyLiveBacklogPolicy(
  transport: Pick<X2LiveTransport, "setKeepBacklog">,
): Promise<void> {
  await transport.setKeepBacklog({ keep_backlog: LIVE_KEEP_BACKLOG });
}

export async function publishLiveSource(
  transport: Pick<X2LiveTransport, "publish">,
  track: MediaStreamTrack,
): Promise<void> {
  await transport.publish(SOURCE_TRACK, track);
}

export async function unpublishLiveSource(
  transport: Pick<X2LiveTransport, "unpublish">,
): Promise<void> {
  await transport.unpublish(SOURCE_TRACK);
}
