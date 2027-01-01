import { createRequire } from "node:module";
import { Bot as QQBot } from "qq-official-bot";
import { config } from "./config.js";
import Dau from "./stats/dau.js";

const require = createRequire(import.meta.url);
const now = () => Date.now();
const errText = (err) => (typeof err === "string" ? err : err?.message || JSON.stringify(err || ""));

function bindHealth(bot) {
  if (bot.__qqBotHealthBound) return;
  bot.__qqBotHealthBound = true;
  const touch = (patch) =>
    Object.assign(bot.health, typeof patch === "function" ? patch() : patch, { updatedAt: now() });

  const bindWs = () => {
    const ws = bot.sdk.ws;
    if (!ws || ws.__qqBotHealthBound) return;
    ws.__qqBotHealthBound = true;
    ws.on("open", () => touch({ status: "connected", lastConnectAt: now() }));
    for (const ev of ["message", "ping", "pong"]) ws.on(ev, () => touch({ lastHeartbeatAt: now() }));
    ws.on("close", (code, reason) =>
      touch({ status: "disconnected", lastDisconnectAt: now(), closeCode: code, closeReason: String(reason || "") }),
    );
    ws.on("error", (err) => touch({ status: "error", lastErrorAt: now(), lastError: errText(err) }));
  };

  const sm = bot.sdk.sessionManager;
  sm?.on?.("READY", () => {
    touch((h) => ({
      status: "connected",
      lastReadyAt: now(),
      lastConnectAt: h.lastConnectAt || now(),
      lastHeartbeatAt: now(),
    }));
    bindWs();
  });
  sm?.on?.("RESUMED", () => {
    touch({ status: "connected", lastHeartbeatAt: now() });
    bindWs();
  });
  sm?.on?.("CLOSED", () => touch({ status: "disconnected", lastDisconnectAt: now() }));
  sm?.on?.("RECONNECTING", () =>
    touch((h) => ({ status: "reconnecting", reconnectCount: (h.reconnectCount || 0) + 1 })),
  );
  sm?.on?.("ERROR", (err) => touch({ status: "error", lastErrorAt: now(), lastError: errText(err) }));
}

function patchBus(sdk, opts, domain) {
  const base = `https://${domain}/proxy?url=https://${opts.sandbox ? "sandbox." : ""}api.sgroup.qq.com`;
  sdk.request.defaults.baseURL = base;
  const { SessionManager } = require("qq-official-bot/lib/sessionManager.js");
  SessionManager.prototype.getWsUrl = async function () {
    const res = await this.bot.request.get("/gateway/bot", {
      headers: {
        Accept: "*/*",
        "Accept-Encoding": "utf-8",
        Connection: "keep-alive",
        "User-Agent": "v1",
        Authorization: "",
      },
    });
    if (!res.data) throw new Error("获取 ws 连接信息异常");
    this.wsUrl = `wss://${domain}/ws?url=${res.data.url}&appid=${opts.appid}`;
    logger.info(`[QQBot] WebSocket URL 已更新: ${this.wsUrl}`);
    return this.wsUrl;
  };
}

export async function connect(ctx, token) {
  const { adapter } = ctx;
  const parts = token.split(":");
  const id = parts[0];
  const opts = {
    ...config.bot,
    real_self_id: id,
    appid: parts[1],
    token: parts[2],
    secret: parts[3],
    maxRetry: Number.isFinite(config.bot?.maxRetry) && config.bot.maxRetry > 0 ? config.bot.maxRetry : Infinity,
    intents: ["GUILDS", "GUILD_MEMBERS", "GUILD_MESSAGE_REACTIONS", "DIRECT_MESSAGE", "INTERACTION", "MESSAGE_AUDIT"],
    mode: "websocket",
  };
  if (Number(parts[4])) opts.intents.push("GROUP_AT_MESSAGE_CREATE", "C2C_MESSAGE_CREATE");
  opts.intents.push(Number(parts[5]) ? "GUILD_MESSAGES" : "PUBLIC_GUILD_MESSAGES");

  const sdk = new QQBot(opts);
  if (config.bus?.[id]) patchBus(sdk, opts, config.bus[id]);

  Bot[id] = {
    adapter,
    sdk,
    login: () =>
      new Promise((resolve) => {
        sdk.sessionManager.once("READY", resolve);
        sdk.start();
      }),
    logout: () =>
      new Promise((resolve) => {
        sdk.ws?.once("close", resolve);
        sdk.stop();
      }),
    uin: id,
    info: { id, ...opts },
    get nickname() {
      return sdk.nickname;
    },
    get avatar() {
      return `https://q.qlogo.cn/g?b=qq&s=0&nk=${id}`;
    },
    version: { id: adapter.id, name: adapter.name, version: adapter.version },
    stat: { start_time: Date.now() / 1000, recv_msg_cnt: 0 },
    pickFriend: (uid) => adapter.pickFriend(id, uid),
    get pickUser() {
      return this.pickFriend;
    },
    getFriendMap() {
      return this.fl;
    },
    fl: await adapter.getFriendMap(id),
    pickMember: (gid, uid) => adapter.pickMember(id, gid, uid),
    pickGroup: (gid) => adapter.pickGroup(id, gid),
    getGroupMap() {
      return this.gl;
    },
    gl: await adapter.getGroupMap(id),
    gml: await adapter.getMemberMap(id),
    dau: new Dau(id, adapter.sep, config.dauDB),
    callback: {},
    health: {
      status: "connecting",
      startedAt: now(),
      updatedAt: now(),
      lastConnectAt: null,
      lastReadyAt: null,
      lastDisconnectAt: null,
      lastHeartbeatAt: null,
      lastErrorAt: null,
      lastError: "",
      reconnectCount: 0,
      closeCode: null,
      closeReason: "",
      isUsingBus: !!config.bus?.[id],
      wsUrl: "",
    },
  };

  const bot = Bot[id];
  sdk.logger = {};
  for (const level of ["trace", "debug", "info", "mark", "warn", "error", "fatal"]) {
    sdk.logger[level] = (...args) => {
      if (config.simplifiedSdkLog) {
        if (args?.[0]?.match?.(/^send to/)) args[0] = args[0].replace(/<(.+?)(,.*?)>/g, (v, k1) => `<${k1}>`);
        else if (args?.[0]?.match?.(/^recv from/)) return;
      }
      Bot.makeLog(level, args, id);
    };
  }

  bindHealth(bot);
  await bot.login();
  await bot.dau.init();
  bot.sdk.on("message", (event) => {
    bot.health.lastHeartbeatAt = now();
    adapter.makeMessage(id, event);
  });
  bot.sdk.on("notice", (event) => {
    bot.health.lastHeartbeatAt = now();
    adapter.makeNotice(id, event);
  });
  bot.health.wsUrl = sdk.sessionManager?.wsUrl || sdk.ws?.url || "";
  Bot.makeLog("mark", `${adapter.name}(${adapter.id}) ${adapter.version} 已连接`, id);
  Bot.em(`connect.${id}`, { self_id: id });
  return true;
}

export async function load(ctx) {
  for (const token of config.token || []) {
    await new Promise((resolve) => {
      ctx.adapter.connect(token).then(resolve, (err) => {
        logger.error("[QQBot] 连接失败：", err);
        resolve();
      });
      setTimeout(resolve, 5000);
    });
  }
}

export async function reconnectBot(uin) {
  uin = String(uin || "").trim();
  if (!uin) return { ok: false, message: "缺少机器人账号" };
  const token = (config.token || []).find((item) => item.startsWith(`${uin}:`));
  if (!token) return { ok: false, message: `未找到机器人 ${uin} 的 token 配置` };
  try {
    if (Bot[uin]?.health) {
      Object.assign(Bot[uin].health, {
        status: "reconnecting",
        updatedAt: now(),
        reconnectCount: (Bot[uin].health.reconnectCount || 0) + 1,
      });
    }
    if (Bot[uin]?.logout) await Promise.race([Bot[uin].logout(), new Promise((r) => setTimeout(r, 5000))]);
    const ok = await Bot[uin]?.adapter?.connect(token);
    return { ok: !!ok, message: ok ? `机器人 ${uin} 重连成功` : `机器人 ${uin} 重连失败` };
  } catch (err) {
    return { ok: false, message: `重连失败：${err.message}` };
  }
}

export function statusSummary() {
  const bots = (Bot.uin || [])
    .filter((u) => Bot[u]?.adapter?.name === "QQBot")
    .map((u) => {
      const b = Bot[u];
      const h = b.health || {};
      const labels = {
        connected: "已连接",
        connecting: "连接中",
        reconnecting: "重连中",
        disconnected: "已断开",
        error: "异常",
      };
      const age = h.lastHeartbeatAt ? `${Math.round((Date.now() - h.lastHeartbeatAt) / 1000)}s 前` : "未知";
      return `${b.nickname || u}(${u})：${labels[h.status] || h.status || "未知"}，重连 ${h.reconnectCount || 0} 次，最后心跳 ${age}，群 ${b.gl?.size || 0}，好友 ${b.fl?.size || 0}，收消息 ${b.stat?.recv_msg_cnt || 0}${h.lastError ? `，错误：${h.lastError}` : ""}`;
    });
  return bots.length ? bots.join("\n") : "当前没有已加载的 QQBot 机器人实例";
}
