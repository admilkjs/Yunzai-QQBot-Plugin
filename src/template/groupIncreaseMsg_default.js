// 入群欢迎消息模板（不会被插件直接读取）
// 使用方法：将本文件复制为同目录下的 groupIncreaseMsg.js 后再修改。
// 导出形式：
//   1) export default [segment.text('欢迎...')]            // 固定消息数组
//   2) export default async (group_id, user_id, self_id) => [...] // 按群/用户动态生成
// group_id 已带 `${self_id}:` 前缀。

export default async function (group_id, user_id, self_id) {
  void group_id
  void user_id
  void self_id
  return []
}
