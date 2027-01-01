// 一键群发消息模板（不会被插件直接读取）
// 使用方法：将本文件复制为同目录下的 oneKeySendGroupMsg.js 后再修改。
// 导出形式：
//   1) export default [segment.text('群发内容...')]   // 固定消息数组
//   2) export default async group_id => [...]          // 按目标群动态生成，group_id 带 `${self_id}:` 前缀
// 也可导出 async (group_id) => msg 返回非空数组；返回空数组/空值跳过该群。

export default async function (group_id) {
  void group_id
  return []
}
