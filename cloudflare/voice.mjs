const CHAT_ENDPOINT = "https://www.abc-ai.cn/v1/chat/completions";
const MODELS = [["deepseek-v4-pro", 9500], ["qwen3.5-397b-a17b", 6500]];
const MAX_AUDIO_BYTES = 2.5 * 1024 * 1024;
const MAX_BODY_BYTES = MAX_AUDIO_BYTES + 16 * 1024;
const MAX_TEXT_LENGTH = 500;
const AUDIO_TYPES = new Set(["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/x-wav", "audio/mpeg"]);
const SYSTEM_GUIDANCE = [
  "你是 LEEF 的桌边工作情境助手。用自然口语回答，最多三句，直接给出下一步，不使用 Markdown、星号或标题。",
  "你可以解释功能或建议步骤。你无法看到访客的电脑、文件、屏幕和历史应用，也没有替访客执行操作。分析文件内容前，请访客主动提供可分享的片段。",
  "不要增加下方场景说明之外的界面功能、按钮、文件、链接或设备状态。需要更多信息时只问一个问题。",
].join(" ");
const HOME_SCENE = "官网的「智能恢复工作情境」案例用样例展示流程：点紫色样机的屏幕查看关联资源，勾选要恢复的内容并按 A 左键确认。";
const SCENES = new Map([
  ["workbench", "工作台的语音面板在访客要求按格式整理时提供「按格式整理样例」。它按扩展名归类示例桌面文件。用户已经指定按格式时，直接说明点该按钮或说「确认演示」即可，不用再问分类偏好。工作台还有「02 智能恢复工作情境」示例：指向电脑上的示例文件，在硬件屏幕查看相关资源，按样机左键进入恢复前确认，勾选需要的资源并点「确认恢复」。语音面板可在用户确认后演示整理或恢复，但你不能声称已经替用户执行。"],
  ["hardware", "硬件体验的「路演提纲.md」是比赛样例，包含文件卡片、恢复工作情境、整理与撤销三个演示环节。访客可能切换到其他样例。可以建议打开样例查看摘要或启动样例整理，不能声称已读访客的真实文件。"],
]);

// The model selects an existing demonstration. Spoken control names come from
// this inventory so a previous turn in the other frame cannot invent a button.
const DEMOS = {
  workbench: {
    organize: "点「按格式整理样例」，或说“确认演示”。示例桌面会按文件扩展名分组。",
    recover: "点「演示恢复工作情境」，或说“确认演示”。你会看到如何勾选关联资源并确认恢复。",
    file: "点「查看样例文件」，或说“确认演示”，就能在硬件屏幕上查看文件卡片。",
  },
  hardware: {
    organize: "点「演示整理样例」，或说“确认演示”。样机会打开路演资料的整理流程，供你查看和确认。",
    file: "点「打开路演提纲」，或说“确认演示”，就能在样机上查看文件摘要和修改记录。",
  },
};

function demoQuestion(text, scene) {
  if (!Object.hasOwn(DEMOS, scene) || !/硬件|样机|样例|示例|工作台|按格式|路演提纲/.test(text)) return;
  if (!/如何|怎么|怎样|请|帮我|开始|演示|按格式|打开|查看/.test(text)) return;
  if (/不要|不想|不用|失败|出错|没反应|为什么|原理|区别|建议|策略|写一|优化/.test(text)) return;
  const candidates = [];
  if (/整理|归类|分类/.test(text)) candidates.push("organize");
  if (scene === "workbench" && /恢复|找回/.test(text)) candidates.push("recover");
  if (/提纲|摘要|文件内容/.test(text)) candidates.push("file");
  return candidates.length ? candidates : undefined;
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

function failure(status, code, error, headers) {
  return json({ error, code }, status, headers);
}

async function boundedBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return new Blob();

  const parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts);
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
}

function parseHistory(value) {
  if (value === null || value === "") return [];
  if (typeof value !== "string" || value.length > 8000) return null;

  let messages;
  try {
    messages = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(messages)) return null;

  const history = [];
  for (const message of messages.slice(-6)) {
    if (
      !message || !["user", "assistant"].includes(message.role) ||
      typeof message.content !== "string" || message.content.length > MAX_TEXT_LENGTH
    ) return null;
    const content = message.content.trim();
    if (content) history.push({ role: message.role, content });
  }
  return history;
}

async function getReply(transcript, history, scene, key) {
  const sceneGuidance = SCENES.get(scene) ?? HOME_SCENE;
  const candidates = demoQuestion(transcript, scene);
  const instruction = candidates
    ? `用户在询问当前界面的样例操作。organize 代表整理，recover 代表恢复工作，file 代表查看文件卡片。根据当前请求，仅输出一个最匹配的英文操作名：${candidates.join("、")}。`
    : `${SYSTEM_GUIDANCE} ${sceneGuidance}`;
  const messages = [{role: "system", content: instruction}, ...(candidates ? [] : history), {role: "user", content: transcript}];
  for (const [model, timeout] of MODELS) {
    try {
      const response = await fetch(CHAT_ENDPOINT, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: candidates ? 24 : 220,
          temperature: 0.2,
          thinking: { type: "disabled" },
          enable_thinking: false,
        }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if ([401, 402, 403].includes(response.status)) break;
        continue;
      }
      const result = await response.json();
      const content = result?.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) continue;
      if (candidates) {
        const selected = content.trim().toLowerCase().match(/\b(organize|recover|file)\b/)?.[1];
        const action = candidates.includes(selected) ? selected : candidates[0];
        return {reply: DEMOS[scene][action], action};
      }
      return {reply: content.trim().slice(0, MAX_TEXT_LENGTH)};
    } catch {
      // Try the next model on transport, timeout, and decoding errors.
    }
  }
  return null;
}

export async function handleVoice(request, env, url) {
  if (url.pathname !== "/api/voice/turn" && url.pathname !== "/api/voice/speech") {
    return failure(404, "not_found", "这个语音入口不存在。");
  }
  if (request.method !== "POST") {
    return failure(405, "method_not_allowed", "请使用 POST 请求。", { Allow: "POST" });
  }
  if (request.headers.get("Origin") !== url.origin) {
    return failure(403, "origin_not_allowed", "请从 LEEF 官网发起对话。");
  }
  if (!env.VOICE_RATE_LIMITER) return failure(503, "service_unavailable", "对话服务暂不可用。");

  try {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const { success } = await env.VOICE_RATE_LIMITER.limit({ key: ip });
    if (!success) return failure(429, "rate_limited", "请求太频繁，请稍后再试。", { "Retry-After": "60" });
  } catch {
    return failure(503, "service_unavailable", "对话服务暂不可用。");
  }

  if (url.pathname === "/api/voice/speech") {
    return failure(501, "speech_synthesis_unavailable", "当前模型账号没有语音合成渠道，请使用设备播报。");
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!/^multipart\/form-data\s*;/i.test(contentType)) {
    return failure(415, "unsupported_media_type", "请用 multipart/form-data 发送对话。");
  }
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
    return failure(413, "payload_too_large", "对话内容太长，请缩短后再试。");
  }

  let fields;
  try {
    const body = await boundedBody(request);
    if (!body) return failure(413, "payload_too_large", "对话内容太长，请缩短后再试。");
    fields = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    return failure(400, "invalid_form", "无法读取对话内容，请再试一次。");
  }

  const audio = fields.get("audio");
  if (audio !== null) {
    if (typeof audio === "string" || !audio.size || !AUDIO_TYPES.has(audio.type.split(";")[0].toLowerCase())) {
      return failure(415, "invalid_audio", "录音格式不受支持或内容为空。");
    }
    if (audio.size > MAX_AUDIO_BYTES) return failure(413, "payload_too_large", "录音内容太长，请缩短后再试。");
  }

  const text = fields.get("text") ?? "";
  if (typeof text !== "string" || text.length > MAX_TEXT_LENGTH) {
    return failure(400, "invalid_text", "请输入 500 字以内的内容。");
  }
  const transcript = text.trim();
  if (!transcript && audio) {
    return failure(501, "speech_recognition_unavailable", "当前模型账号没有录音转写渠道，请使用设备听写或键盘输入。");
  }
  if (!transcript) return failure(400, "empty_input", "请先输入或说出想问的内容。");

  const history = parseHistory(fields.get("history"));
  if (!history) return failure(400, "invalid_history", "无法读取对话历史，请重试。");
  const key = env.ABC_AI_API_KEY?.trim();
  if (!key) return failure(503, "model_not_configured", "对话模型暂未配置，请稍后再试。");

  const answer = await getReply(transcript, history, fields.get("scene"), key);
  if (!answer) return failure(502, "model_unavailable", "对话模型暂未响应，请重试。");
  return json({transcript, ...answer});
}
