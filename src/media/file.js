import fs from "node:fs";
import crypto from "node:crypto";
import { basename, extname } from "node:path";

export function patchSegmentFile(seg) {
  if (seg.__qqBotFilePatched || !seg?.file) return;
  const raw = seg.file.bind(seg);
  seg.file = (file, name, forceChunk) => {
    const ret = typeof file === "object" && file !== null && !Buffer.isBuffer(file) ? raw(file) : raw(file, name);
    const fc = typeof file === "object" && file !== null && !Buffer.isBuffer(file) ? file.force_chunk : forceChunk;
    if (fc !== undefined) ret.force_chunk = fc;
    return ret;
  };
  seg.__qqBotFilePatched = true;
}

export function extractFileNameFromUrl(url) {
  try {
    const last = new URL(url).pathname.split("/").pop() || "";
    return last.includes(".") ? decodeURIComponent(last) : "";
  } catch {
    return "";
  }
}

const MAGIC = [
  ["89504E47", ".png"],
  ["47494638", ".gif"],
  ["FFD8FF", ".jpg"],
  ["25504446", ".pdf"],
  ["494433", ".mp3"],
  ["504B0304", ".zip"],
  ["D0CF11E0", ".doc"],
  ["7B22", ".json"],
  ["3C3F786D", ".xml"],
];

function extractFileName(file, buf) {
  let name = "";
  if (typeof file === "string") {
    name = basename(file.startsWith("http") ? extractFileNameFromUrl(file) || "" : file.replace(/^file:\/\//, ""));
  }
  let ext = extname(name);
  if (!ext && Buffer.isBuffer(buf)) {
    const hex = buf.subarray(0, 16).toString("hex").toUpperCase();
    ext = MAGIC.find(([sig]) => hex.startsWith(sig))?.[1] || "";
    if (!ext && hex.startsWith("52494646"))
      ext = buf.subarray(8, 12).toString("hex").toUpperCase() === "57454250" ? ".webp" : ".wav";
  }
  if (!name || !ext) name = `file_${Date.now().toString(36)}${ext || ".bin"}`;
  if (name.length > 100) name = `${name.slice(0, 95 - ext.length)}...${ext || ".bin"}`;
  return name;
}

export function normalizeFileSegment(item) {
  if (!item || item.file === undefined || item.file === null) return null;
  let file = item.file;
  let name = item.name ?? null;
  let forceChunk = !!item.force_chunk;
  if (name && typeof name === "object") {
    forceChunk = name.force_chunk !== undefined ? !!name.force_chunk : forceChunk;
    name = name.name || null;
  }
  if (file && typeof file === "object" && !Buffer.isBuffer(file) && !(file instanceof Uint8Array)) {
    if (file.force_chunk !== undefined) forceChunk = !!file.force_chunk;
    if ("file" in file) {
      name = file.name || name;
      file = file.file;
    }
  }
  if (!file) return null;
  if (!name && typeof file === "string") name = extractFileNameFromUrl(file) || null;
  return { file, name, force_chunk: forceChunk };
}

async function toBuffer(file) {
  if (Buffer.isBuffer(file)) return file;
  if (file instanceof Uint8Array) return Buffer.from(file);
  if (typeof file !== "string") throw new Error("不支持的文件数据类型");
  if (file.startsWith("http")) return Buffer.from(await (await fetch(file)).arrayBuffer());
  if (file.startsWith("base64://")) return Buffer.from(file.slice(9), "base64");
  const p = file.replace(/^file:\/\//, "");
  try {
    return fs.readFileSync(p);
  } catch {
    return Buffer.from(file);
  }
}

function resolveTarget(data, sep) {
  const sid = `${data.self_id}${sep}`;
  if (data.group_id && !String(data.group_id).startsWith("qg_")) {
    return { targetType: "group", targetId: data.raw?.group_id || String(data.group_id).replace(sid, "") };
  }
  if (data.guild_id && data.channel_id && String(data.group_id).startsWith("qg_")) return null;
  const rawId =
    data.raw?.sender?.user_id ||
    String(data.user_id || "")
      .replace(sid, "")
      .replace(/^qg_/, "");
  return { targetType: "user", targetId: rawId };
}

export async function uploadFileToQQ({
  data,
  targetId,
  targetType,
  fileData,
  fileName,
  forceChunk = false,
  fileConfig = {},
}) {
  const post = (path, body) => data.bot.sdk.request.post(`/v2/${targetType}s/${targetId}${path}`, body);
  const urlFile = typeof fileData === "string" && fileData.startsWith("http");
  const preferUrl = fileConfig.preferUrlUpload !== false;
  const allowChunk = fileConfig.allowForceChunk !== false && forceChunk;

  if (preferUrl && urlFile && !allowChunk) {
    try {
      const { data: res } = await post("/files", {
        file_type: 4,
        srv_send_msg: false,
        url: fileData,
        file_name: fileName || extractFileNameFromUrl(fileData) || `file_${Date.now()}.bin`,
      });
      return res;
    } catch (err) {
      Bot.makeLog("warn", ["文件 URL 直传失败，降级上传", err.message], data.self_id);
    }
  }

  const base64Body = (buf, name) => ({
    file_type: 4,
    srv_send_msg: false,
    file_data: buf.toString("base64"),
    file_name: name,
  });
  const buf = await toBuffer(fileData);
  const finalName =
    fileName || (fileConfig.autoExtractName !== false ? extractFileName(fileData, buf) : `file_${Date.now()}.bin`);

  try {
    if (!allowChunk && targetType === "group" && fileConfig.groupBase64Upload !== false) {
      return (await post("/files", base64Body(buf, finalName))).data;
    }
    if (fileConfig.privateForceChunk !== false || allowChunk || targetType === "group") {
      const md5 = crypto.createHash("md5").update(buf).digest("hex");
      const sha1 = crypto.createHash("sha1").update(buf).digest("hex");
      const md5_10m = crypto
        .createHash("md5")
        .update(buf.subarray(0, Math.min(10002432, buf.length)))
        .digest("hex");
      const { data: prep } = await post("/upload_prepare", {
        file_type: 4,
        file_name: finalName,
        file_size: buf.length,
        md5,
        sha1,
        md5_10m,
      });
      const blockSize = Number(prep.block_size);
      for (const part of prep.parts || []) {
        const partBuf = buf.subarray((part.index - 1) * blockSize, Math.min(part.index * blockSize, buf.length));
        const res = await fetch(part.presigned_url, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: partBuf,
        });
        if (!res.ok) throw new Error(`分片上传 HTTP ${res.status}`);
        await post("/upload_part_finish", {
          upload_id: prep.upload_id,
          part_index: part.index,
          block_size: partBuf.length,
          md5: crypto.createHash("md5").update(partBuf).digest("hex"),
        });
      }
      return (await post("/files", { upload_id: prep.upload_id })).data;
    }
  } catch (err) {
    Bot.makeLog("warn", ["文件分片/分块上传失败，降级 base64/URL", err.message], data.self_id);
  }

  const fallback =
    urlFile && preferUrl
      ? { file_type: 4, srv_send_msg: false, url: fileData, file_name: finalName }
      : base64Body(buf, finalName);
  return (await post("/files", fallback)).data;
}

export async function sendFiles({ data, files, sep, fileConfig }) {
  if (!files?.length || fileConfig?.enable === false) return [];
  const target = resolveTarget(data, sep);
  if (!target?.targetId) {
    Bot.makeLog("warn", ["当前场景暂不支持文件发送", { group_id: data.group_id, user_id: data.user_id }], data.self_id);
    return [];
  }
  const results = [];
  for (const f of files) {
    try {
      const uploaded = await uploadFileToQQ({
        data,
        ...target,
        fileData: f.file,
        fileName: f.name,
        forceChunk: f.force_chunk,
        fileConfig,
      });
      const { data: res } = await data.bot.sdk.request.post(`/v2/${target.targetType}s/${target.targetId}/messages`, {
        msg_type: 7,
        media: { file_info: uploaded.file_info },
        ...(data.message_id ? { msg_id: data.message_id } : {}),
      });
      results.push({ id: res.id, data: res });
    } catch (err) {
      Bot.makeLog("error", ["发送文件失败", f, err.message], data.self_id);
    }
  }
  return results;
}
