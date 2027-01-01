const toList = (obj) => (obj && typeof obj === "object" ? Object.entries(obj) : []);
const cleanStr = (v) => String(v ?? "").trim();

export function toPanelExtra(cfg) {
  const tokens = (cfg.token || []).map((t) => {
    const [id = "", appid = "", token = "", secret = "", g = "1", p = "0"] = String(t).split(":");
    return { id, appid, token, secret, groupBot: g === "1" || g === "true", guildPrivate: p === "1" || p === "true" };
  });
  const busList = toList(cfg.bus).map(([botId, domain]) => ({ botId, domain: String(domain || "") }));
  const markdownList = Object.entries(cfg.markdown || {})
    .filter(([k]) => k !== "template")
    .map(([botId, mode]) => ({ botId, mode: String(mode) }));
  const customMDList = toList(cfg.customMD).map(([botId, v]) => ({
    botId,
    templateId: String(v?.custom_template_id || ""),
    keysText: (v?.keys || []).join(","),
  }));
  const mdSuffixList = [];
  for (const [botId, arr] of toList(cfg.mdSuffix)) {
    for (const item of arr || []) mdSuffixList.push({ botId, key: item.key || "", template: item.values?.[0] || "" });
  }
  const btnSuffixList = [];
  for (const [botId, v] of toList(cfg.btnSuffix)) {
    for (const b of v?.values || []) {
      btnSuffixList.push({
        botId,
        position: v.position || 1,
        text: b.text || "",
        link: b.link || "",
        callback: b.callback || "",
        input: b.input || "",
        chance: b.show?.type === "random" ? Number(b.show.data ?? 100) : 100,
      });
    }
  }
  const filterLogList = toList(cfg.filterLog).map(([botId, list]) => ({
    botId,
    keywords: Array.isArray(list) ? list : [],
  }));
  return { tokens, busList, markdownList, customMDList, mdSuffixList, btnSuffixList, filterLogList };
}

export function applyPanelData(config, data) {
  if (data["panel.tokens"]) {
    const rows = data["panel.tokens"];
    for (const r of rows) {
      if (!cleanStr(r.id) || !cleanStr(r.appid) || !cleanStr(r.token) || !cleanStr(r.secret)) {
        return "账号子表单中存在未填完整的行：QQ、AppID、Token、AppSecret 均为必填";
      }
    }
    config.token = rows.map((r) =>
      [
        cleanStr(r.id),
        cleanStr(r.appid),
        cleanStr(r.token),
        cleanStr(r.secret),
        r.groupBot ? 1 : 0,
        r.guildPrivate ? 1 : 0,
      ].join(":"),
    );
  }
  if (data["panel.busList"]) {
    config.bus = Object.fromEntries(
      data["panel.busList"]
        .filter((r) => cleanStr(r.botId) && cleanStr(r.domain))
        .map((r) => [
          cleanStr(r.botId),
          cleanStr(r.domain)
            .replace(/^https?:\/\//, "")
            .replace(/\/+$/, ""),
        ]),
    );
  }
  if (data["panel.markdownList"]) {
    const map = {};
    for (const r of data["panel.markdownList"])
      if (cleanStr(r.botId) && cleanStr(r.mode)) map[cleanStr(r.botId)] = cleanStr(r.mode);
    config.markdown = { template: config.markdown?.template || "abcdefghij", ...map };
  }
  if (data["panel.customMDList"]) {
    config.customMD = {};
    for (const r of data["panel.customMDList"]) {
      if (!cleanStr(r.botId)) continue;
      config.customMD[cleanStr(r.botId)] = {
        custom_template_id: cleanStr(r.templateId),
        keys: cleanStr(r.keysText)
          .split(/[,，\s]+/)
          .filter(Boolean),
      };
    }
  }
  if (data["panel.mdSuffixList"]) {
    config.mdSuffix = {};
    for (const r of data["panel.mdSuffixList"]) {
      if (!cleanStr(r.botId) || !cleanStr(r.key)) continue;
      (config.mdSuffix[cleanStr(r.botId)] ||= []).push({ key: cleanStr(r.key), values: [r.template ?? ""] });
    }
  }
  if (data["panel.btnSuffixList"]) {
    config.btnSuffix = {};
    for (const r of data["panel.btnSuffixList"]) {
      if (!cleanStr(r.botId) || !cleanStr(r.text)) continue;
      const bot = cleanStr(r.botId);
      config.btnSuffix[bot] ||= { position: Number(r.position) || 1, values: [] };
      const btn = { text: String(r.text) };
      if (cleanStr(r.link)) btn.link = cleanStr(r.link);
      else if (cleanStr(r.callback)) btn.callback = String(r.callback);
      else if (cleanStr(r.input)) btn.input = String(r.input);
      if (Number(r.chance) < 100) btn.show = { type: "random", data: Number(r.chance) || 0 };
      config.btnSuffix[bot].values.push(btn);
    }
  }
  if (data["panel.filterLogList"]) {
    config.filterLog = {};
    for (const r of data["panel.filterLogList"]) {
      if (cleanStr(r.botId))
        config.filterLog[cleanStr(r.botId)] = (Array.isArray(r.keywords) ? r.keywords : []).map(String);
    }
  }
  return null;
}

export function setPath(obj, path, value) {
  let cur = obj;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i];
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k];
  }
  cur[path[path.length - 1]] = value;
}
