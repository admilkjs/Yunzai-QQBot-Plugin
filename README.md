<div align="center">

# QQBot-Plugin

**TRSS-Yunzai 的 QQ 官方机器人适配器插件（Fork 增强版）**

[![Yunzai](https://img.shields.io/badge/Framework-TRSS--Yunzai%203.x-12B7F5?style=flat-square)](https://github.com/TimeRainStarSky/Yunzai)
[![Runtime](https://img.shields.io/badge/Node.js-%3E%3D%2018-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Panel](https://img.shields.io/badge/Panel-Guoba--Plugin-FF6A00?style=flat-square)](https://github.com/guoba-yunzai/guoba-plugin)
[![SDK](https://img.shields.io/badge/SDK-qq--official--bot%401.3.6-blue?style=flat-square)](https://www.npmjs.com/package/qq-official-bot)

支持 **QQ 群聊 / 单聊（C2C）/ 频道 / 频道私聊**，提供 Markdown 多模式发送、图片压缩与多图床上传、文件分片上传、DAU/调用统计，以及 **Guoba-Plugin（锅巴）可视化配置面板**。

</div>

> [!IMPORTANT]
> 本仓库为个人维护分支，基于 [XasYer/Yunzai-QQBot-Plugin](https://github.com/XasYer/Yunzai-QQBot-Plugin)，同步了 [TimeRainStarSky/Yunzai-QQBot-Plugin](https://github.com/TimeRainStarSky/Yunzai-QQBot-Plugin) 的部分修复，并进行了模块化重构。
> **原 YePanel 面板已全部移除**，所有可视化配置与状态运维均迁移至 **Guoba-Plugin（锅巴）**。

---

## 目录

- [✨ 功能特性](#-功能特性)
- [🚀 快速上手](#-快速上手)
- [🍳 锅巴面板使用指南](#-锅巴面板使用指南)
- [⌨️ 指令一览](#️-指令一览)
- [⚙️ 配置说明](#️-配置说明)
- [🧩 进阶与开发对接](#-进阶与开发对接)
- [❓ 常见问题](#-常见问题)
- [🙏 致谢](#-致谢)

---

## ✨ 功能特性

| 模块                | 能力说明                                                                                                                                                     |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **多场景收发**      | 群聊、C2C 好友私聊、频道子频道、频道私聊（DMS）；支持文本、图片、语音（silk/ffmpeg 转码）、视频、表情、按钮、文件                                            |
| **引用与回复修复**  | 普通回复通过 `msg_id`（`source.id`）发送，`event_` 回调回复通过 `event_id` 发送；自动限制 **300 秒被动回复窗口**，避免「消息 ID 过期」报错                   |
| **Markdown 多模式** | 支持模板 MD（模板 ID 或自定义 `customMD`）、原生 MD（`raw`）、普通消息（`legacy`）；支持 `e.toQQBotMD` 按消息覆盖、`mdSuffix` 自动补参、`btnSuffix` 底部按钮 |
| **图片链路**        | 支持 Bot 自带图床与 ChatGLM / Ukaka / 星野第三方图床；内置 `sharp` 超限图片自动压缩（阈值可调，支持 `0.5`MB 等小数）与尺寸缩放 `markdownImgScale`            |
| **文件链路**        | 支持 URL 直传、Base64 上传、分片上传与自动降级；支持强制分片参数、自动推断文件名、合并撤回 ID                                                                |
| **统计与过滤**      | DAU / 日活趋势截图（`#QQBotDAU`、`#QQBotDAUpro`）、插件调用统计、用户留存统计（LevelDB）、前台日志精确过滤                                                   |
| **面板与配置**      | 基于锅巴面板渲染；`config/QQBot.yaml` 自带详尽中文注释，面板保存不丢注释，普通选项实时生效                                                                   |

---

## 🚀 快速上手

### 1. 前置要求

- **框架**：[TRSS-Yunzai](https://github.com/TimeRainStarSky/Yunzai) 3.x（Node.js ≥ 18）
- **可视化面板（推荐）**：[Guoba-Plugin](https://github.com/guoba-yunzai/guoba-plugin)（未安装时也可直接改 `config/QQBot.yaml` 或使用聊天指令）
- **语音转码**：服务器需安装 `ffmpeg`（发送语音时会先尝试复用其他机器人的语音上传接口）
- **可选联动**：[ws-plugin](https://github.com/Admilkk/ws-plugin)（用于合并转发渲染图片 `toImg` 与 `toQQUin` QQ 号互通）
- **中转后端（可选）**：[QQBotWs](https://github.com/Admilkk/QQBotWs)（使用 `bus` 中转时部署）

### 2. 克隆与安装依赖

进入 Yunzai 的 `plugins` 目录执行：

```bash
git clone https://github.com/admilkjs/Yunzai-QQBot-Plugin.git
cd Yunzai-QQBot-Plugin
npm install
```

> [!NOTE]
> `sharp` 在 `npm install` 时会自动安装对应平台的预编译二进制。若使用 pnpm/yarn 请注意允许 `sharp` 的安装脚本或直接使用 npm 安装。未安装成功时插件仍可运行，仅图片压缩功能自动关闭并输出错误日志。

### 3. 获取 QQ 开放平台参数

1. 打开 [QQ 开放平台](https://q.qq.com) → **创建机器人**。
2. 进入 **开发设置** → 记下 `AppID`、`Token`、`AppSecret`，以及 **机器人QQ号**。
3. 按需确认机器人能力权限：
   - 群聊/C2C 场景需在 **功能配置 / 沙箱配置** 添加测试群或白名单用户（未过审机器人）。
   - 使用模板 Markdown 需先在 **Markdown 模板** 页面创建模板获取模板 ID；原生 MD 按钮模式需对应接口权限。

### 4. 添加机器人账号（三选一）

账号字符串格式固定为 6 段，以英文冒号分隔：

```text
机器人QQ:AppID:Token:AppSecret:是否群Bot(1/0):是否频道私域(1/0)
```

- **方式 A：锅巴面板（推荐）**  
  打开 锅巴 → 插件配置 → **QQBot 适配器** → **账号与连接** → 添加账号子表单（Token/Secret 使用密码框输入），保存后**重启 Yunzai** 上线新账号。
- **方式 B：聊天指令（即时上线）**  
  以主人身份发送（无需重启即可连接，并自动追加到 `config/QQBot.yaml`）：
  ```text
  #QQBot设置114:514:1919:810:1:1
  ```
  再次发送相同字符串则删除该账号（删除后重启生效）。
- **方式 D：扫码自动登录（推荐免填密钥）**  
  在群聊/私聊中（默认需主人权限）发送：
  ```text
  #QQBot扫码登录
  ```
  插件会回复一张 QQ 官方授权二维码图片（并附扫码链接，同时在服务器终端打印 ASCII 二维码备用）。用手机 QQ 扫码确认后：
  - 自动解密拿到 `AppID` / `AppSecret`（协议来自腾讯官方 `@tencent-connect/qqbot-connector` 与 `dsh-qqbot` 绑定状态机，已内嵌实现，无外部新依赖）；
  - 自动通过 QQ 接口查询机器人信息补齐账号 ID，按现有配置规范生成 `QQ号:AppID:qrcode:AppSecret:1:1` 账号串（SDK 用 AppSecret OAuth 鉴权，`qrcode` 仅作占位标记）；
  - **自动写入 `config/QQBot.yaml`（保留注释、原子写入、权限 0600）并立即连接上线**；同 AppID 重复扫码会原地更新 Secret，保留原有开关参数；
  - 二维码过期自动刷新并推送新码，**5 分钟未完成自动结束**；中途可发送 **`#QQBot取消扫码`** 终止，也可发送 `#QQBot扫码登录` 重新发起（自动替换旧任务）。  
  若已在群聊绑定过同 AppID 账号，优先更新原条目。

- **方式 C：手动修改 YAML**  
  编辑 `config/QQBot.yaml` 的 `token` 数组（文件内有每段含义注释），然后重启 Yunzai。

---

## 🍳 锅巴面板使用指南

安装并启动 [Guoba-Plugin](https://github.com/guoba-yunzai/guoba-plugin) 后，在锅巴后台左侧菜单找到 **QQBot 适配器**（若菜单未刷新，重启 Yunzai 或强制刷新插件列表）。

### 六个页签一览（原生锅巴 Schema 组件）

面板组件统一采用与锅巴生态（如 DF 插件 `CodeUpdate` schema）一致的原生表单组件风格：`Switch` 开关、`Input` / `InputPassword`（带 `placeholder`）、`InputNumber`、`Select` / `RadioGroup` / `AutoComplete`、字符串列表 `GTags` 与 `Select`（`mode: 'tags'`）、多行配置 `GSubForm`（必填项带 `rules` 校验）和进阶参数折叠组 `GCollapse`，不含自定义按钮操作组。

| 页签 | 主要内容与组件 |
| :--- | :--- |
| **基础与权限** | `permission`（`Select`）、分隔符 `sep`（`Input`），以及二维码、按钮回调、`toQQUin`、`toImg`、按钮开关、入群欢迎、一键群发等一组 `Switch` |
| **账号与连接** | 账号子表单 `panel.tokens`（`GSubForm` + `InputPassword` + `Switch`）、WS 中转站（`GSubForm`）、SDK 连接参数（`GCollapse`），以及下方「扫码添加 QQBot」配置区 |
| **Markdown 与图片** | 模板占位（`Input`）、各机器人模式/模板（`GSubForm` + `AutoComplete` 自由输入 `raw`/`legacy`/模板 ID）、图床渠道（`Select`）、压缩阈值与缩放（`InputNumber`），折叠收纳 `customMD` / `mdSuffix` / `btnSuffix` |
| **文件发送** | 文件策略 `Switch` 组 + 高级文件选项（`GCollapse` 内 `Switch`） |
| **统计与过滤** | `dauDB` 单选组（`RadioGroup`）、调用/用户统计 `Switch`，以及按机器人配置过滤文本的 `GSubForm`（关键词用 `Select` `mode: 'tags'`，支持逗号/空格分隔输入） |
| **状态与维护** | SDK 日志级别 `bot.logLevel`（`Select`）、简化日志 `simplifiedSdkLog`（`Switch`）、断线自动重连 `bot.autoReconnect`（`Switch`）以及心跳间隔、重连间隔（`GCollapse` 内 `InputNumber`）等真实生效的维护参数 |

> 需要手动重连机器人或查看连接状态时，可在聊天中使用 `#QQBot扫码登录` 后重扫覆盖凭据、或重启 Yunzai；日常参数修改后直接点锅巴自带「保存」即可持久化并自动刷新表单。

### 锅巴面板扫码添加 QQBot

在 **「账号与连接」→「扫码添加 QQBot」** 区块中，直接点击按钮即可发起扫码，不需要手动输入 `AppSecret`：

1. （可选）先展开 **「扫码参数与推送设置」** 调整超时时间、绑定后是否自动上线、`source` 标识，或在 **「二维码私聊推送列表」**（`GTags`）填入好友 `user_openid`（保存后生效）。填了推送列表时，生成二维码会自动私发给这些用户。
2. 点击 **「扫码登录」按钮**：立即启动/复用扫码任务（无需先点保存），尝试在服务器默认浏览器弹出实时扫码网页，并在按钮提示中返回挂在**锅巴路由下**的完整链接（可整段复制到本地浏览器打开）。
3. 扫码页每秒钟自动同步状态、二维码过期自动换码，扫码确认后自动显示「已上线」。凭据自动写入 `config/QQBot.yaml`（保留注释、原子写入、权限 `0600`）并按设置自动连接。
4. 随时可点 **「查询扫码状态」** 查看进度，或点 **「取消扫码」**（带二次确认）终止任务。

### 保存与生效规则

- **不丢注释**：面板保存通过 YAML AST 按路径写入 `config/QQBot.yaml`，保留默认模板和所有已有的中文注释，也不会覆盖面板未涉及的其他自定义键。
- **不会写脏配置**：`panel.*` 前缀的表单辅助字段（如重连目标输入框、状态快照框）仅作界面交互，保存时会被自动过滤，不会写进 YAML。
- **实时生效 vs 重启/重连生效**：
  - **立即生效**：权限、各类开关、`markdown` / `customMD` / `mdSuffix` / `btnSuffix`、图床渠道、`imageLength`、图片缩放、文件策略、日志过滤等。
  - **需重启或重连后生效**：`token` 账号列表变更、`bot.sandbox` / `bot.maxRetry` / `bot.timeout`、新增 `bus` 中转、`dauDB` 存储引擎切换、`imageLength` 由非 0 改为 0 关闭 sharp 加载等。

---

## ⌨️ 指令一览

> 管理类指令默认受 `permission`（默认 `master`）权限约束；所有正则前缀均不区分大小写，且支持多个 `q`（如 `#QQQBot帮助`）。

| 指令格式                          | 示例                                                              | 说明                                                                                   |
| :-------------------------------- | :---------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| `#QQBot帮助` / `#QQBotHelp`       | `#QQBot帮助`                                                      | 查看带按钮的帮助卡片与当前图片上传状态                                                 |
| `#QQBot账号`                      | `#QQBot账号`                                                      | 列出已配置的机器人账号（脱敏与否请注意发送群环境）                                     |
| `#QQBot设置` + 账号串             | `#QQBot设置114:514:1919:810:1:1`                                  | 添加并立即连接一个账号；重复发送则删除（重启后移除配置）                               |
| `#QQBot扫码登录` | `#QQBot扫码登录` | 生成官方绑定二维码，手机 QQ 扫码后自动获取凭据、保存并连接上线（二维码自动刷新，5 分钟超时） |
| `#QQBot取消扫码` | `#QQBot取消扫码` | 取消当前正在进行的扫码登录任务 |
| `#QQBot设置` + 开关名 + 开启/关闭 | `#QQBot设置按钮回调开启`                                          | 切换开关：`二维码`、`按钮回调`、`转换`、`转图片`、`调用统计`、`用户统计`               |
| `#QQBotMD` + 机器人QQ + `:` + 值  | `#QQBotMD114:raw`<br>`#QQBotMD114:legacy`<br>`#QQBotMD114:123456` | 设置某机器人模式：`raw` 原生 MD、`legacy` 普通消息、或模板 ID                          |
| `#QQBot图片限制` + 数字           | `#QQBot图片限制0.5`                                               | 设置图片压缩大小上限（MB），需 `sharp` 可用                                            |
| `#QQBotDAU` / `#QQBotDAUpro`      | `#QQBotDAU114`<br>`#QQBotDAUpro114`                               | 查看文本版今日/昨日/近 N 日均值统计 / 截图版日活与调用占比图（可带 QQ 号查指定机器人） |
| `#QQBot调用统计`                  | `#QQBot调用统计`                                                  | 查看调用次数 Top10（需开启 `callStats`）                                               |
| `#QQBot用户统计`                  | `#QQBot用户统计`                                                  | 查看用户总量/新增/留存对比（需开启 `userStats` 且 `dauDB` 为 `level`）                 |
| `#QQBot刷新config`                | `#QQBot刷新config`                                                | 从磁盘重新读取 `config/QQBot.yaml` 覆盖内存配置                                        |
| `#QQBot添加/删除过滤日志`         | `#QQBot添加过滤日志某条刷屏消息`                                  | 为当前机器人精确添加/删除一条日志过滤文本                                              |
| `#QQBot一键群发`                  | `#QQBot一键群发`                                                  | 按群发模板向所有已知群发送主动消息（模板见下节）                                       |

---

## ⚙️ 配置说明

所有配置位于 Yunzai 根目录下的 **`config/QQBot.yaml`**。**每个字段的详细作用、取值说明与修改示例都直接写在 YAML 注释里**，可直接打开查看；锅巴面板中每个表单项的「?」悬停提示和底部灰色说明也有对应解释。

常用核心配置速查：

| 键名                  | 默认值   | 说明                                                                |
| :-------------------- | :------- | :------------------------------------------------------------------ |
| `permission`          | `master` | 管理指令权限（`master` / `owner` / `admin` / `all`）                |
| `toQRCode`            | `true`   | 文本链接自动转二维码图片+按钮（可在 YAML 改为正则字符串自定义匹配） |
| `toCallback`          | `true`   | 回调按钮触发时是否转为普通指令消息                                  |
| `toBotUpload`         | `true`   | 是否允许调用机器人接口上传图片/语音                                 |
| `imageUploadProvider` | `bot`    | 图片上传渠道：`bot` / `chatglm` / `ukaka` / `xingye`                |
| `imageLength`         | `3`      | 图片压缩阈值（MB），超限时压缩为 JPEG，`0` 关闭                     |
| `markdownImgScale`    | `1`      | Markdown 图片声明宽高缩放倍数                                       |
| `sendButton`          | `true`   | 非 MD 消息是否发送按钮键盘                                          |
| `simplifiedSdkLog`    | `false`  | 简化 SDK 收发日志，减少刷屏                                         |
| `sep`                 | `''`     | 内部分隔符（留空自动判断，勿随意改动）                              |
| `dauDB`               | `redis`  | 统计存储：`redis` / `level` / `false`                               |

<details>
<summary><b>📄 点击展开完整 YAML 示例</b></summary>

```yaml
permission: master
toQRCode: true
toCallback: true
toBotUpload: true
imageUploadProvider: bot
hideGuildRecall: false
groupIncreaseMsg: true
oneKeySendGroupMsg: true
toQQUin: false
toImg: true
callStats: false
userStats: false

markdown:
  template: abcdefghij
  # 例如按机器人覆盖：
  # "114514": raw

sendButton: true
customMD: {}
mdSuffix: {}
btnSuffix: {}
filterLog: {}
simplifiedSdkLog: false
markdownImgScale: 1
imageLength: 3
sep: ''

file:
  enable: true
  preferUrlUpload: true
  groupBase64Upload: true
  privateForceChunk: true
  allowForceChunk: true
  autoExtractName: true
  appendRecallIds: true

bus: {}
dauDB: redis

bot:
  sandbox: false
  maxRetry: .inf
  timeout: 30000

token:
  - "114:514:1919:810:1:1"
```

</details>

> [!NOTE]
> `bot.maxRetry` 在锅巴面板中显示为 `0` 代表无限重连（保存时自动写为 `Infinity`）；手动写 YAML 时建议写 `.inf` 或较大的整数，不要写 `0`（`0` 在 YAML 加载时也会被规范化为无限重连）。

---

## 🧩 进阶与开发对接

### 1. Markdown 发送模式与局部控制

`markdown` 节点同时存放全局占位符 `template` 和各机器人的模式/模板 ID：

- `markdown[botId]` 填 **模板 ID** → 走 `makeMarkdownTemplate` 模板消息。
- 填 **`raw`** → 原生 Markdown 文本 + 按钮键盘（适合发送富文本链接、图片混排）。
- 填 **`legacy`** → 强制普通消息（不走 MD）。发送普通消息后若 SDK 报错，也会自动降级为普通消息重试一次。
- **代码内局部控制**：给消息事件设置 `e.toQQBotMD = true` 可在未配置全局 MD 时借用 `customMD[botId]` 或配置发送 MD；在全局 MD 模式下设置 `e.toQQBotMD = false` 可让某条回复强制走普通消息。

<details>
<summary><b>customMD / mdSuffix / btnSuffix 配置片段</b></summary>

```yaml
customMD:
  "114514":              # key 为机器人QQ
    custom_template_id: 你的模板ID
    keys: [key1, key2]   # 与模板参数 key 顺序对应

mdSuffix:
  "114514":
    - key: key1
      values:
        - "{{ e.msg.replace(/^#/g, '\\/') }}"   # {{}} 内可用 JS 表达式，上下文变量为 e

btnSuffix:
  "114514":
    position: 1          # 插入到第几行按钮
    values:
      - text: 测试按钮
        callback: test   # 也可写 link 或 input
        show:
          type: random
          data: 50       # 50% 概率显示
```

</details>

### 2. 自定义模板文件（`src/template/`）

系统只读取**不带 `_default` 后缀**的同名文件，请勿直接修改 `_default.js`：

| 功能                             | 复制源文件                                   | 重命名为                             | 导出约定                                                                              |
| :------------------------------- | :------------------------------------------- | :----------------------------------- | :------------------------------------------------------------------------------------ |
| 入群欢迎消息                     | `src/template/groupIncreaseMsg_default.js`   | `src/template/groupIncreaseMsg.js`   | 消息数组，或 `async (group_id, user_id, self_id) => msg[]`                            |
| 一键群发内容                     | `src/template/oneKeySendGroupMsg_default.js` | `src/template/oneKeySendGroupMsg.js` | 消息数组，或 `async (group_id) => msg[]`                                              |
| 全局自定义 MD 模板（可选旧方式） | 自行新建                                     | `src/template/markdownTemplate.js`   | `export default { custom_template_id: '...', params: [{ key, values: ['\u200B'] }] }` |

> 兼容性：若目录中已存在旧版 `Model/template/*.js` 自定义文件，插件也会自动回退读取，老配置无需迁移。
> 自定义 MD 更推荐使用 YAML 中的 `customMD`（或在锅巴面板里配置），便于多机器人管理。

### 3. Handler 扩展钩子

插件保留了面向其他插件的 `Handler` 插口（来自 Yunzai `lib/plugins/handler.js`）：

| Handler 名称               | 触发时机                 | 返回值约定                                                                                  |
| :------------------------- | :----------------------- | :------------------------------------------------------------------------------------------ |
| `QQBot.group.sendMsg`      | 发送群消息前             | 返回非 `false` 时接管发送并直接返回该结果；返回 `false` 走默认发送                          |
| `QQBot.makeMarkdownImage`  | 生成 Markdown 图片链接前 | 返回对象合并进 `image`（含 `url`/`width`/`height`），返回字符串则覆盖 `image.url`           |
| `QQBot.makeRawMarkdownMsg` | 构造原生 MD 消息段时     | 返回非空且非 `false` 时接管消息数组结果；`payload.make(nextMsg)` 可递归构造不走钩子的子消息 |
| `QQBot.makeMarkdownMsg`    | 构造模板 MD 消息段时     | 同上                                                                                        |
| `QQBot.makeMsg`            | 构造普通消息段时         | 同上                                                                                        |

内置监听的外部 Handler：

- `ws.tool.toImg`：合并转发消息渲染为图片（需 `config.toImg` 开启）。
- `ws.tool.findUserId`：`toQQUin` 开启时把 openid 映射为绑定的 QQ 号。

### 4. 文件消息 `segment.file`

```js
// 普通发送
segment.file('https://example.com/a.zip', '示例压缩包.zip')

// 第 3 个参数或对象字段强制走分片（需 file.allowForceChunk: true）
segment.file('https://example.com/big.iso', 'big.iso', true)
segment.file({ file: '/path/to/big.bin', name: 'big.bin', force_chunk: true })
```

若 `file.appendRecallIds` 为 `true`，文件消息的 ID 会并入 `e.reply` 返回的 `message_id` 数组，可直接调用 `recallGroupMsg` / `recallFriendMsg` 统一撤回。

### 5. WS 中转站 `bus`

将机器人 API 与 WS 请求经由自建中转域名转发，便于用固定公网 IP 通过 QQ 开放平台 IP 白名单验证：

```yaml
bus:
  "114514": "bus.example.com"
```

- API 请求：`https://bus.example.com/proxy?url=https://api.sgroup.qq.com`
- WS 连接：`wss://bus.example.com/ws?url=<官方ws地址>&appid=<AppID>`
- 中转服务端程序：[Admilkk/QQBotWs](https://github.com/Admilkk/QQBotWs)

### 6. DAU 存储对比（`dauDB`）

| 引擎    | 数据位置                      | 优点                                                 | 限制                                      |
| :------ | :---------------------------- | :--------------------------------------------------- | :---------------------------------------- |
| `level` | `plugins/<本插件>/db/<QQ号>/` | 指标最完整（用户留存、历史趋势归档、群成员维度统计） | 数据同时缓存在内存并在本地落盘            |
| `redis` | Redis 键 `QQBot:<QQ号>:*`     | 不额外占用本地数据库，内存占用轻                     | 部分统计维度受限，`#QQBot用户统计` 不可用 |
| `false` | 不写入                        | 关闭 DAU 统计开销                                    | `#QQBotDAU` 等统计指令不可用              |

每日 `00:00` 插件会将昨日统计追加到 `data/QQBotDAU/<QQ号>/<YYYY-MM>.json` 作为历史趋势数据源。

---

## ❓ 常见问题

<details>
<summary><b>Q：连接时报 <code>连接失败，无效的会话</code>、<code>连接关闭：intent无权限</code>（4014）怎么办？</b></summary>

4014 表示 WebSocket 订阅的 intent 里包含了该机器人**没有开通权限的事件类型**。最常见的是账号串第 6 位写了 `1` 订阅了私域全量频道消息（`GUILD_MESSAGES`），或默认订阅了成员变更（`GUILD_MEMBERS`）、消息审核（`MESSAGE_AUDIT`）等受限事件。

插件已内置 **4 档 intents 自动降级重试**：完整默认 → 去掉成员/审核且私域降级公域 → 公共消息集 → 单一 intent 位（仅群@/单聊或公域频道@）。遇到 4014 会自动按顺序重试到能连通的档位，并在日志打印实际使用的档位说明。

如果降级后能连上但你希望恢复完整功能（例如按钮互动回调 `INTERACTION`、私域频道消息），请到 [QQ 开放平台](https://q.qq.com) 给该机器人开通对应事件权限，或调整账号 token 的第 5、6 位开关（`1`/`0`）后重连。
</details>


<details>
<summary><b>Q：Markdown 图片发不出去或提示需要公网 URL？</b></summary>

Markdown 图片通常需要 QQ 可访问的公网地址。可尝试：

1. 保持 `toBotUpload: true` 让 Bot 先上传换取图床 URL；
2. 在 `config/QQBot.yaml` 配置 `url`（Yunzai `config/config/server.yaml` 中的公网服务地址），使 `Bot.fileToUrl` 生成可公网访问的链接；
3. 临时切换该机器人到 `legacy`（`#QQBotMD机器人QQ:legacy`）发送普通图片消息。

</details>

<details>
<summary><b>Q：为什么有时回复没有引用原消息，或者图片以文件形式发送？</b></summary>

QQ 官方被动回复接口要求消息发送时间距原消息在 **5 分钟（300 秒）** 内。超过窗口后插件会主动省略 `msg_id`，避免接口报「消息 ID 过期」。另外 SDK 在 `source` 携带 `msg_id` 时图片走富媒体 `uploadMedia` 通道，不携带时走文件上传通道，这是预期行为。
</details>

---

## 🙏 致谢

- [TimeRainStarSky](https://github.com/TimeRainStarSky) — 原版 QQBot 适配器与部分修复同步来源
- [XasYer](https://github.com/XasYer/Yunzai-QQBot-Plugin) — 版本上游
- [Guoba-Plugin（锅巴）](https://github.com/guoba-yunzai/guoba-plugin) — 强大的 Yunzai 可视化配置面板
