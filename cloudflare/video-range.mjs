import { handleVoice } from "./voice.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/voice/")) return handleVoice(request, env, url);

    const asset = await env.ASSETS.fetch(request);
    const length = Number(asset.headers.get("Content-Length") ?? env.VIDEO_BYTES?.[url.pathname]);
    if (asset.status !== 200 || !Number.isSafeInteger(length) || length < 1 || asset.headers.has("Content-Encoding")) {
      return asset;
    }

    const headers = new Headers(asset.headers);
    headers.set("Accept-Ranges", "bytes");
    const range = /^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("Range") ?? "");
    const ifRange = request.headers.get("If-Range");
    const validator = ifRange?.startsWith('"') ? headers.get("ETag") : headers.get("Last-Modified");
    if (request.method !== "GET" || !asset.body || !range || (!range[1] && !range[2]) || (ifRange && ifRange !== validator)) {
      return new Response(asset.body, { status: asset.status, headers });
    }

    const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(length - 1, Number(range[2])) : length - 1;
    if (start > end) {
      await asset.body.cancel();
      return new Response(null, {
        status: 416,
        headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes */${length}` },
      });
    }

    let position = 0;
    const slice = new TransformStream({
      transform(chunk, controller) {
        const from = Math.max(0, start - position);
        const to = Math.min(chunk.byteLength, end + 1 - position);
        position += chunk.byteLength;
        if (from < to) controller.enqueue(chunk.subarray(from, to));
        if (position > end) controller.terminate();
      },
    });
    const rangeLength = end - start + 1;
    const output = new FixedLengthStream(rangeLength);
    ctx.waitUntil(asset.body.pipeThrough(slice).pipeTo(output.writable));
    headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
    headers.set("Content-Length", String(rangeLength));
    return new Response(output.readable, { status: 206, headers });
  },
};
