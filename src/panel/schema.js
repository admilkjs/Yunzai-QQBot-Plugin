// 组件风格参考 Yunzai-DF-Plugin 的 CodeUpdate schema：原生组件 + placeholder + rules，不使用自定义按钮组
const sw = (field, label, bottomHelpMessage, defaultValue = false, extra = {}) => ({
  field, label, bottomHelpMessage, component: 'Switch', defaultValue, ...extra,
})

const num = (field, label, bottomHelpMessage, componentProps = {}, extra = {}) => ({
  field, label, bottomHelpMessage, component: 'InputNumber', componentProps, ...extra,
})

const input = (field, label, bottomHelpMessage, componentProps = {}, extra = {}) => ({
  field, label, bottomHelpMessage, component: 'Input', componentProps, ...extra,
})

const requiredRule = [{ required: true, message: '不可以为空哦' }]
const divider = label => ({ component: 'Divider', label })
const group = label => ({ component: 'SOFT_GROUP_BEGIN', label })
const collapse = (label, schemas, defaultExpand = false) => ({
  label,
  component: 'GCollapse',
  componentProps: { defaultExpand, schemas },
})

export function buildSchemas () {
  return [
    group('基础与权限'),
    {
      field: 'permission',
      label: '管理指令权限',
      bottomHelpMessage: '控制 #QQBot设置 / #QQBotMD / #QQBot账号 等管理指令的使用权限，修改后立即生效',
      component: 'Select',
      defaultValue: 'master',
      componentProps: {
        placeholder: '请选择管理指令权限',
        allowClear: true,
        options: [
          { label: 'master（仅主人）', value: 'master' },
          { label: 'owner（主人/群主）', value: 'owner' },
          { label: 'admin（管理员）', value: 'admin' },
          { label: 'all（所有人）', value: 'all' },
        ],
      },
    },
    input('sep', 'ID 内部分隔符', '默认留空：Windows 自动使用私有字符，其他系统使用冒号；一般无需修改（重启生效）', {
      placeholder: '留空自动选择分隔符',
      allowClear: true,
    }, { defaultValue: '' }),
    divider('消息与按钮行为'),
    sw('toQRCode', '链接自动转二维码', '开启后文本中的公网 URL 会生成二维码图片并附链接按钮；关闭则原样发送', true),
    sw('toCallback', '按钮回调转指令', '开启后点击 type=1 回调按钮时，自动把按钮回调内容作为指令消息触发插件', true),
    sw('toQQUin', '转换 QQ 号（toQQUin）', '配合 ws-plugin 的 #ws绑定 数据把 openid 转为 QQ 号显示'),
    sw('toImg', '转发消息渲染图片（toImg）', '依赖 ws-plugin 的 ws.tool.toImg；开启后合并转发 node 消息优先渲染为图片', true),
    sw('sendButton', '普通消息附带按钮（sendButton）', '未开启全局 Markdown（或消息设置 toQQBotMD=false）时，是否发送按钮键盘', true),
    sw('groupIncreaseMsg', '入群欢迎消息', '被拉入群时主动发一条欢迎消息；文案复制 src/template/groupIncreaseMsg_default.js 为 groupIncreaseMsg.js 自定义', true),
    sw('oneKeySendGroupMsg', '一键群发开关', '开启后主人可发送 #QQBot一键群发 按模板向所有群发送消息', true),

    group('账号与连接'),
    {
      field: 'panel.tokens',
      label: '机器人账号列表（token）',
      bottomHelpMessage: '密码框编辑 AppID/Secret，保存后自动拼装为「QQ:AppID:Token:AppSecret:1:0」格式；新账号重启后自动上线（也可展开下方扫码添加）',
      component: 'GSubForm',
      componentProps: {
        multiple: true,
        schemas: [
          {
            field: 'id',
            label: '机器人QQ号',
            bottomHelpMessage: 'QQ 开放平台显示的机器人 QQ 号（纯数字）',
            component: 'Input',
            componentProps: { placeholder: '请输入机器人QQ号' },
            rules: requiredRule,
          },
          {
            field: 'appid',
            label: 'AppID',
            bottomHelpMessage: 'QQ 开放平台「开发设置」里的 AppID',
            component: 'Input',
            componentProps: { placeholder: '请输入AppID' },
            rules: requiredRule,
          },
          {
            field: 'token',
            label: 'Token',
            bottomHelpMessage: '扫码添加的账号此段自动标记为 qrcode（SDK 使用 AppSecret OAuth 鉴权）',
            component: 'InputPassword',
            componentProps: { placeholder: '请输入Token（扫码账号可填 qrcode）' },
            rules: requiredRule,
          },
          {
            field: 'secret',
            label: 'AppSecret',
            component: 'InputPassword',
            componentProps: { placeholder: '请输入AppSecret' },
            rules: requiredRule,
          },
          sw('groupBot', '群聊/单聊能力', '开启订阅群与单聊事件（格式第 5 位为 1），关闭则仅订阅频道', true),
          sw('guildPrivate', '频道私域权限', '开启订阅 GUILD_MESSAGES（第 6 位为 1），关闭则用 PUBLIC_GUILD_MESSAGES 公域', true),
        ],
      },
    },
    {
      field: 'panel.busList',
      label: 'WS 中转站（bus）',
      bottomHelpMessage: '用一台固定公网 IP 服务器中转以通过 IP 白名单验证；域名不带 https://，修改后需重连/重启。中转后端：https://github.com/Admilkk/QQBotWs',
      component: 'GSubForm',
      componentProps: {
        multiple: true,
        schemas: [
          input('botId', '机器人QQ', '与账号列表里的机器人 QQ 号一致', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
          input('domain', '中转域名', '例如 example.com 或 ip:端口', { placeholder: '请输入中转域名' }, { rules: requiredRule }),
        ],
      },
    },
    collapse('SDK 连接参数（bot）', [
      sw('bot.sandbox', '沙箱环境（bot.sandbox）', 'QQ 沙箱仅用于审核前测试，正式使用请关闭'),
      num('bot.maxRetry', '最大重连次数', '填 0 表示无限重连（保存自动转为 Infinity）', { min: 0, precision: 0, placeholder: '请输入最大重连次数，0 为无限' }, { defaultValue: 0 }),
      num('bot.timeout', '请求超时时间（ms）', 'SDK HTTP 请求超时时间', { min: 1000, max: 120000, step: 1000, placeholder: '默认 30000' }, { defaultValue: 30000 }),
    ]),

    divider('扫码添加 QQBot'),
    {
      label: '扫码登录操作',
      component: 'GButtons',
      componentProps: {
        spaceSize: 12,
        buttons: [
          {
            label: '扫码登录',
            action: 'qrStart',
            type: 'primary',
            icon: 'ant-design:qrcode-outlined',
            tooltip: { title: '点击即开始扫码登录（无需先保存），自动生成二维码并尝试在浏览器打开扫码页', placement: 'top' },
          },
          { label: '查询扫码状态', action: 'qrStatus', type: 'default' },
          {
            label: '取消扫码',
            action: 'qrCancel',
            type: 'default',
            danger: true,
            confirm: { title: '取消扫码', content: '确定终止当前正在进行的扫码登录任务吗？' },
          },
        ],
      },
    },
    collapse('扫码参数与推送设置', [
      num('scan.timeoutMinutes', '任务超时时间', '单位分钟（1~30），超时未完成自动结束扫码任务', { min: 1, max: 30, precision: 0, placeholder: '默认 5' }, { defaultValue: 5 }),
      sw('scan.autoConnect', '绑定后自动连接上线', '关闭则扫码成功后只把凭据保存到 token 列表，不立即连接', true),
      {
        field: 'scan.notifyUsers',
        label: '二维码私聊推送列表',
        bottomHelpMessage: '填写 QQBot 好友的 user_openid（或 机器人QQ:openid 指定发送账号），开启扫码保存时自动私发二维码图片；需至少一台 QQBot 在线且与接收人为好友',
        component: 'GTags',
        defaultValue: [],
        componentProps: { allowAdd: true, allowDel: true },
      },
      input('scan.source', '接入来源标识（source）', '拼入二维码链接的 source 参数；官方授权页默认显示为“第三方机器人”', {
        placeholder: '留空使用默认 guoba-panel 标识',
        allowClear: true,
      }, { defaultValue: '' }),
    ]),

    group('Markdown 与图片'),
    input('markdown.template', '全局模板 Key 占位', '与模板参数顺序一一对应的占位字母串（如 abcdefghij），只是占位顺序', {
      placeholder: '请输入占位字母串，例如 abcdefghij',
    }, { defaultValue: 'abcdefghij' }),
    {
      field: 'panel.markdownList',
      label: '每个机器人的 Markdown 模式/模板',
      bottomHelpMessage: 'robotQQ 填 token 里的机器人 QQ；选 raw 为原生 MD 文本+按钮，选 legacy 为普通消息，也可直接输入 QQ 开放平台模板 ID',
      component: 'GSubForm',
      componentProps: {
        multiple: true,
        schemas: [
          input('botId', '机器人QQ', '与 token 配置中的机器人 QQ 一致', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
          {
            field: 'mode',
            label: '模式或模板ID',
            bottomHelpMessage: '支持 raw / legacy 或任意自定义 Markdown 模板 ID',
            component: 'AutoComplete',
            componentProps: {
              placeholder: '请选择 raw / legacy 或输入模板ID',
              allowClear: true,
              options: [
                { label: 'raw（原生 MD 文本+按钮）', value: 'raw' },
                { label: 'legacy（普通消息）', value: 'legacy' },
              ],
            },
            rules: requiredRule,
          },
        ],
      },
    },
    divider('图片与压缩上传'),
    sw('toBotUpload', '启用图片上传（toBotUpload）', 'Markdown 图片先尝试上传换取图床 URL；使用第三方图床时建议保持开启作兜底', true),
    {
      field: 'imageUploadProvider',
      label: '图片上传渠道',
      bottomHelpMessage: 'bot=机器人自带图床；chatglm / ukaka / xingye 为第三方公共图床（稳定性取决于第三方接口）',
      component: 'Select',
      defaultValue: 'bot',
      componentProps: {
        placeholder: '请选择图片上传渠道',
        allowClear: true,
        options: [
          { label: 'Bot 自带图链（推荐）', value: 'bot' },
          { label: 'ChatGLM 图床', value: 'chatglm' },
          { label: 'Ukaka 签名图床', value: 'ukaka' },
          { label: '星野图床', value: 'xingye' },
        ],
      },
    },
    num('imageLength', '图片压缩阈值（MB）', '超过该大小自动用 sharp 压缩为 JPEG，支持 0.5 等小数；填 0 关闭压缩', { min: 0, step: 0.5, precision: 2, placeholder: '默认 3（MB），0 关闭压缩' }, { defaultValue: 3 }),
    num('markdownImgScale', 'Markdown 图片尺寸缩放', '只改变图片声明宽高比例（1 为原尺寸，0.5 缩小一半，2 放大一倍）', { min: 0.2, max: 3, step: 0.05, precision: 2, placeholder: '默认 1.0' }, { defaultValue: 1.0 }),

    collapse('自定义模板与 MD 扩展', [
      {
        field: 'panel.customMDList',
        label: '自定义模板映射（customMD）',
        bottomHelpMessage: '优先于全局模板占位；插件设置 e.toQQBotMD = true 时可在未开全局 MD 下强制按此模板发送',
        component: 'GSubForm',
        componentProps: {
          multiple: true,
          schemas: [
            input('botId', '机器人QQ', '', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
            input('templateId', '自定义模板ID', 'QQ 开放平台的 custom_template_id', { placeholder: '请输入自定义模板ID' }, { rules: requiredRule }),
            input('keysText', '参数 key 顺序', '英文逗号分隔，如 key1,key2（与模板参数顺序一致）', { placeholder: '例如 key1,key2' }),
          ],
        },
      },
      {
        field: 'panel.mdSuffixList',
        label: 'MD 自动补参后缀（mdSuffix）',
        bottomHelpMessage: '全局 MD 时自动追加参数 key；表达式写在 {{ }} 内，上下文变量为 e（当前事件对象）。已含该 key 时不会重复添加',
        component: 'GSubForm',
        componentProps: {
          multiple: true,
          schemas: [
            input('botId', '机器人QQ', '', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
            input('key', '参数 key', '对应模板参数 key', { placeholder: '例如 key1' }, { rules: requiredRule }),
            input('template', '值 / 表达式', '支持纯文本或 {{ e.msg }} 表达式', { placeholder: '例如 {{ e.msg }}' }),
          ],
        },
      },
      {
        field: 'panel.btnSuffixList',
        label: '底部固定按钮（btnSuffix）',
        bottomHelpMessage: '按钮少于 5 个时插入指定行；回调 / 跳转链接 / 输入文字三选一，相同机器人QQ的插入位置请保持一致',
        component: 'GSubForm',
        componentProps: {
          multiple: true,
          schemas: [
            input('botId', '机器人QQ', '', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
            num('position', '插入位置', '第几行按钮（1~5）', { min: 1, max: 5, precision: 1, placeholder: '默认 1' }, { defaultValue: 1 }),
            input('text', '按钮文字', '', { placeholder: '请输入按钮显示文字' }, { rules: requiredRule }),
            input('callback', '点击回调指令', '点击后触发的指令内容', { placeholder: '例如 #签到（与链接/输入三选一）' }),
            input('link', '跳转链接', '', { placeholder: '例如 https://example.com' }),
            input('input', '填入输入框文字', '', { placeholder: '点击后填入输入框的文字' }),
            num('chance', '显示概率（%）', '100 为必显示，0~99 为随机概率显示', { min: 0, max: 100, precision: 0, placeholder: '默认 100' }, { defaultValue: 100 }),
          ],
        },
      },
    ]),

    group('文件发送'),
    sw('file.enable', '启用文件消息（file.enable）', '总开关；关闭后消息中的 segment.file 被忽略', true),
    sw('file.preferUrlUpload', 'URL 优先直传', '网络 URL 文件先让 QQ 服务端按链接拉取，失败自动下载重传', true),
    sw('file.groupBase64Upload', '群文件 Base64 上传', '非强制分片时群文件优先以 base64 提交', true),
    sw('file.privateForceChunk', '私聊优先分片上传', '私聊文件默认走分片上传，避免大文件直传失败', true),
    collapse('高级文件选项', [
      sw('file.allowForceChunk', '允许强制分片', '开启后 segment.file(url, name, true) 或 force_chunk 字段可强制走分片上传', true),
      sw('file.autoExtractName', '自动推断文件名', '未提供文件名时从 URL 或文件头魔数（png/jpg/pdf/zip 等）推断扩展名', true),
      sw('file.appendRecallIds', '合并撤回 ID', '把文件消息 id 合并进返回值的 message_id，方便统一撤回', true),
    ]),

    group('统计与过滤'),
    {
      field: 'dauDB',
      label: 'DAU 统计存储引擎',
      bottomHelpMessage: 'redis 存 Redis（轻量但部分指标受限）；level 存插件目录 db/ 下 LevelDB（指标最全）；off 关闭 DAU 统计。切换需重启生效',
      component: 'RadioGroup',
      defaultValue: 'redis',
      componentProps: {
        options: [
          { label: 'Redis', value: 'redis' },
          { label: 'LevelDB', value: 'level' },
          { label: '关闭统计', value: 'off' },
        ],
      },
    },
    sw('callStats', '插件调用统计', '统计各插件指令/方法调用次数，使用 #QQBot调用统计 查看'),
    sw('userStats', '用户留存统计', '仅 dauDB 为 level 时支持；使用 #QQBot用户统计 查看昨日对比数据'),
    {
      field: 'panel.filterLogList',
      label: '前台日志过滤（filterLog）',
      bottomHelpMessage: '【精确匹配整条消息文本，非关键词】屏蔽指定机器人刷屏日志，只影响 info 日志显示，不影响消息触发',
      component: 'GSubForm',
      componentProps: {
        multiple: true,
        schemas: [
          input('botId', '机器人QQ', '要过滤日志的机器人 QQ 号', { placeholder: '请输入机器人QQ' }, { rules: requiredRule }),
          {
            field: 'keywords',
            label: '过滤文本列表',
            bottomHelpMessage: '输入完整消息文本后回车确认，支持逗号/空格分隔多个文本；标签可单独删除',
            component: 'Select',
            defaultValue: [],
            componentProps: {
              mode: 'tags',
              allowClear: true,
              tokenSeparators: [',', '，', ' '],
              placeholder: '输入完整消息文本后回车添加',
              options: [],
            },
          },
        ],
      },
    },

    group('状态与维护'),
    divider('SDK 日志与自动重连维护参数'),
    {
      field: 'bot.logLevel',
      label: 'SDK 日志级别',
      bottomHelpMessage: '控制底层 SDK 日志输出详细程度；开启下方简化日志可进一步折叠收发日志（重连/重启后完整生效）',
      component: 'Select',
      defaultValue: 'info',
      componentProps: {
        placeholder: '默认 info',
        allowClear: true,
        options: [
          { label: 'debug（详细调试日志）', value: 'debug' },
          { label: 'info（常规运行日志）', value: 'info' },
          { label: 'warn（仅警告与错误）', value: 'warn' },
          { label: 'error（仅错误）', value: 'error' },
        ],
      },
    },
    sw('simplifiedSdkLog', '简化 SDK 日志', '开启后不打印 recv from 接收日志，发送日志简化为摘要（实时生效）'),
    sw('bot.autoReconnect', '断线自动重连', '开启后 WebSocket 断开自动重连（对应 SDK autoReconnect，重启后生效）', true),
    collapse('心跳与重连间隔参数', [
      num('bot.heartbeatInterval', '心跳间隔（ms）', 'SDK 发送心跳的时间间隔，默认 45000ms（45 秒），修改需重启/重连生效', { min: 5000, max: 120000, step: 1000, placeholder: '默认 45000' }, { defaultValue: 45000 }),
      num('bot.reconnectDelay', '重连间隔（ms）', '断线后每次尝试重连的间隔毫秒数，默认 1000ms，修改需重启/重连生效', { min: 100, max: 60000, step: 500, placeholder: '默认 1000' }, { defaultValue: 1000 }),
    ]),
  ]
}
