import fs from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";

export { default as Runtime } from "../../../lib/plugins/runtime.js";
export { default as Handler } from "../../../lib/plugins/handler.js";
export { default as puppeteer } from "../../../lib/puppeteer/puppeteer.js";

export const srcDir = dirname(fileURLToPath(import.meta.url));
export const pluginPath = join(srcDir, "..");

export function getTime(offsetDays = 0) {
  const now = new Date();
  now.setHours(now.getHours() + 8);
  if (offsetDays) now.setDate(now.getDate() + offsetDays);
  return now.toISOString().slice(0, 10);
}

export async function importJS(relPath, exportName = "default") {
  try {
    const mod = await import(pathToFileURL(join(pluginPath, relPath)).href);
    return exportName ? mod[exportName] : mod;
  } catch {
    return false;
  }
}

export async function importTemplate(name) {
  for (const dir of ["src/template", "Model/template"]) {
    const val = await importJS(`${dir}/${name}.js`);
    if (val !== false && val !== undefined) return val;
  }
  return false;
}

export function templateFilePath(name) {
  for (const dir of ["src/template", "Model/template"]) {
    const p = join(pluginPath, dir, `${name}.js`);
    if (fs.existsSync(p)) return p;
  }
  return join(pluginPath, "src/template", `${name}.js`);
}

export function splitMarkDownTemplate(text) {
  const rand = randomUUID();
  for (const reg of [
    /(!?\[.*?\])(\s*\(.*?\))/g,
    /(\[.*?\])(\[.*?\])/g,
    /(\*)([^*]+?\*)/g,
    /(`)([^`]+?`)/g,
    /(_)([^_]*?_)/g,
    /(~)(~)/g,
    /^(#)/g,
    /(``)(`)/g,
  ]) {
    text = text.replace(reg, (match, ...groups) => groups.slice(0, -2).join(rand));
  }
  return text.split(rand);
}

export function getMustacheTemplating(template, context) {
  try {
    return new Function("context", `with(context){return \`${template.replace(/\{\{([^}]+)\}\}/g, "${$1}")}\`;}`)(
      context,
    ).replace(/\n/g, "\r");
  } catch (err) {
    logger.error(`[QQBot] 模板表达式解析失败：${err.message}`);
    return "";
  }
}
