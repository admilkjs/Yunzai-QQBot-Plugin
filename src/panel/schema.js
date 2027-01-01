const sw = (field, label, bottomHelpMessage, extra = {}) => ({
  field,
  label,
  component: 'Switch',
  bottomHelpMessage,
  componentProps: { checkedChildren: '开', unCheckedChildren: '关' },
  ...extra,
})

const num = (field, label, bottomHelpMessage, componentProps = {}, extra = {}) => ({
  field,
  label,
  component: 'InputNumber',
  bottomHelpMessage,
  componentProps: { min: 0, ...componentProps },
  ...extra,
})

const divider = (label) => ({ label, component: 'Divider', componentProps: { orientation: 'left', dashed: true } })

const group = (label) => ({ label, component: 'SOFT_GROUP_BEGIN' })

export function buildSchemas () {
  return [
    group('基础与权限'),
    {
      field: 'permission',
      label: '管理指令权限',
      component: 'Select',
      helpMessage: '控制 #QQBot设置 / #QQBotMD / #QQBot账号 等管理指令的使用权限',
      bottomHelpMessage: '默认 master（仅机器人主人）。可在下拉选择 master / owner / admin / all，修改后立即生效',
      componentProps: {
        options: [
          { label: 'master（仅主人）', value: 'master' },
          { label: 'owner（主人/群主）', value: 'owner' },
          { label: 'admin（管理员）', value: 'admin' },
          { label: 'all（所有人）', value: 'all' },
        ],
      },
    },
    {
      field: 'sep',
      label: 'ID 内部分隔符',
      component: 'Input',
      bottomHelpMessage:
        '默认留空：Windows 自动用私有字符，其他系统用冒号。一般无需修改，仅多适配器冲突时自定义（重启生效）',
      componentProps: { placeholder: '留空自动选择分隔符', allowClear: true },
    },
    sw(
      'toQRCode',
      '链接自动转二维码',
      '开启后文本中的公网 URL 会生成二维码图片并附链接按钮；关闭则按纯文本/MD 原样发送',
    ),
    sw('toCallback', '按钮回调转指令', '开启后用户点击 type=1 回调按钮时，自动将按钮回调内容作为指令消息触发插件'),
    sw(
      'toQQUin',
      '转换 QQ 号（toQQUin）',
      '配合 ws-plugin 的 #ws绑定 数据把 openid 转为 QQ 号显示，也可发送 #QQBot设置转换开启/关闭 切换',
    ),
    sw('toImg', '转发消息渲染图片（toImg）', '依赖 ws-plugin 的 ws.tool.toImg；开启后合并转发 node 消息优先渲染为图片'),
    sw(
      'groupIncreaseMsg',
      '入群欢迎消息（groupIncreaseMsg）',
      '被拉入群时主动发一条欢迎消息；文案在 src/template/groupIncreaseMsg.js 自定义（复制同目录 _default.js 模板）',
    ),
    sw(
      'oneKeySendGroupMsg',
      '一键群发开关（oneKeySendGroupMsg）',
      '开启后主人可发送 #QQBot一键群发 按模板向所有群发送消息',
    ),
    sw(
      'sendButton',
      '普通消息附带按钮（sendButton）',
      '未开启全局 Markdown（或该消息 toQQBotMD=false）时，是否发送 segment.button 按钮键盘',
    ),
    sw(
      'simplifiedSdkLog',
      '简化 SDK 日志（simplifiedSdkLog）',
      '开启后不打印 recv from 接收日志，发送日志折叠为 <markdown><button> 摘要，防止后台刷屏',
    ),

    group('账号与连接'),
    {
      field: 'panel.tokens',
      label: '机器人账号列表（token）',
      component: 'GSubForm',
      bottomHelpMessage:
        '也可在聊天中发送 #QQBot扫码登录 用手机 QQ 扫码自动获取 AppID/AppSecret 并上线。手动编辑保存后拼装为「QQ:AppID:Token:AppSecret:1:0」格式，新账号需重启 Yunzai 才会自动上线',
      componentProps: {
        multiple: true,
        modalProps: { title: '编辑 QQBot 账号' },
        schemas: [
          {
            field: 'id',
            label: '机器人QQ号',
            component: 'Input',
            required: true,
            bottomHelpMessage: '开放平台显示的机器人 QQ 号（纯数字）',
          },
          {
            field: 'appid',
            label: 'AppID',
            component: 'Input',
            required: true,
            bottomHelpMessage: 'QQ 开放平台开发设置里的 AppID',
          },
          { field: 'token', label: 'Token', component: 'InputPassword', required: true },
          { field: 'secret', label: 'AppSecret', component: 'InputPassword', required: true },
          {
            field: 'groupBot',
            label: '群聊/私聊能力',
            component: 'Switch',
            helpMessage: '对应格式第5位：1=开启群与C2C事件，0=仅频道',
          },
          {
            field: 'guildPrivate',
            label: '频道私域权限',
            component: 'Switch',
            helpMessage: '对应格式第6位：1=订阅 GUILD_MESSAGES，0=仅 PUBLIC_GUILD_MESSAGES（公域）',
          },
        ],
      },
    },
    { component: 'Divider', label: '扫码添加 QQBot' },
    {
      field: 'scan.enabled',
      label: '扫码登录开关',
      component: 'Switch',
      defaultValue: false,
      bottomHelpMessage:
        '开启并点击锅巴右上角「保存」后开始生成二维码任务（下方输入框自动刷新扫码页面地址与状态）；关闭并保存即终止当前扫码任务。开关本身不写入配置文件',
    },
    {
      field: 'panel.qrPageUrl',
      label: '扫码页面地址',
      component: 'Input',
      bottomHelpMessage:
        '挂在锅巴路由命名空间下的实时扫码页链接，可整行复制到浏览器打开；页面内二维码过期自动刷新、扫码成功后自动更新状态',
      componentProps: {
        placeholder: '开启上方开关并保存后生成',
        readonly: true,
      },
    },
    {
      field: 'panel.qrStatusText',
      label: '扫码任务状态',
      component: 'Input',
      bottomHelpMessage: '开启/关闭开关并保存，或重新打开本页时自动刷新此状态',
      componentProps: {
        placeholder: '当前暂无扫码任务',
        readonly: true,
      },
    },
    {
      label: '扫码参数与推送设置',
      component: 'GCollapse',
      componentProps: {
        defaultExpand: false,
        helpMessage: '超时时间、自动上线开关、二维码私聊推送对象与来源参数',
        schemas: [
          {
            field: 'scan.timeoutMinutes',
            label: '任务超时时间',
            component: 'InputNumber',
            defaultValue: 5,
            componentProps: { min: 1, max: 30, precision: 0 },
            bottomHelpMessage: '单位分钟（1~30，默认 5）；超时未完成自动结束扫码任务',
          },
          {
            field: 'scan.autoConnect',
            label: '绑定后自动连接上线',
            component: 'Switch',
            defaultValue: true,
            bottomHelpMessage: '关闭则扫码成功后只把凭据保存到 token 列表，不立即连接（重启后生效）',
          },
          {
            field: 'scan.notifyUsers',
            label: '二维码私聊推送列表',
            component: 'GTags',
            defaultValue: [],
            componentProps: {
              allowAdd: true,
              allowDel: true,
              showPrompt: true,
              promptProps: { title: '添加接收人 user_openid', placeholder: 'user_openid 或 机器人QQ:openid' },
            },
            bottomHelpMessage:
              '填写 QQBot 好友的 user_openid（或 机器人QQ:openid 指定发送账号），开启扫码并保存时自动把二维码图片私发给这些用户（需至少一台 QQBot 在线且已与接收人互为好友；首次添加机器人可改用下方扫码页面地址）',
          },
          {
            field: 'scan.source',
            label: '接入来源标识（source）',
            component: 'Input',
            defaultValue: '',
            componentProps: { placeholder: '留空使用默认 guoba-panel 标识' },
            bottomHelpMessage: '拼入二维码链接的 source 参数；官方授权页默认显示接入方为“第三方机器人”',
          },
        ],
      },
    },
    {
      field: 'panel.busList',
      label: 'WS 中转站（bus）',
      component: 'GSubForm',
      bottomHelpMessage: '用一台低配置公网服务器做中转验证 IP 白名单。域名不要带 https://，修改后需重连/重启机器人',
      componentProps: {
        multiple: true,
        modalProps: { title: '配置中转域名' },
        schemas: [
          {
            field: 'botId',
            label: '机器人QQ',
            component: 'Input',
            required: true,
            bottomHelpMessage: '填机器人 QQ 号，与账号列表里的 QQ 一致',
          },
          {
            field: 'domain',
            label: '中转域名',
            component: 'Input',
            required: true,
            bottomHelpMessage: '例如 example.com 或 ip:端口；后端搭建见 README 链接',
          },
        ],
      },
    },
    {
      label: 'SDK 连接参数（bot）',
      component: 'GCollapse',
      componentProps: {
        defaultExpand: true,
        helpMessage: '连接沙箱/重连/超时设置，修改后重连或重启生效',
        schemas: [
          sw('bot.sandbox', '沙箱环境（bot.sandbox）', 'QQ 沙箱仅用于审核前测试；正式使用请关闭'),
          num('bot.maxRetry', '最大重连次数（bot.maxRetry）', '填 0 表示无限重连（保存时自动转为 Infinity）', {
            min: 0,
            precision: 0,
          }),
          num('bot.timeout', '请求超时（毫秒）', 'SDK HTTP 请求超时时间，默认 30000ms', {
            min: 1000,
            max: 120000,
            step: 1000,
          }),
        ],
      },
    },

    group('Markdown 与图片'),
    {
      field: 'markdown.template',
      label: '全局模板 Key 占位（markdown.template）',
      component: 'Input',
      bottomHelpMessage:
        '与模板参数顺序一一对应的占位字母串（如 abcdefghij）。只是占位字符顺序，真正参数 key 在下方按机器人模板设置中配置',
    },
    {
      field: 'panel.markdownList',
      label: '每个机器人的 Markdown 模式/模板（markdown）',
      component: 'GSubForm',
      bottomHelpMessage:
        '机器人QQ填 config 中 token 的机器人QQ号；留空表示该机器人默认走普通消息（除非插件设置 e.toQQBotMD = true）',
      componentProps: {
        multiple: true,
        modalProps: { title: 'Markdown 模式设置' },
        schemas: [
          { field: 'botId', label: '机器人QQ', component: 'Input', required: true },
          {
            field: 'mode',
            label: '模式或模板ID',
            component: 'AutoComplete',
            bottomHelpMessage: '选 raw=原生 MD+按钮、legacy=普通消息，或直接输入 QQ 开放平台 Markdown 模板 ID',
            componentProps: {
              allowClear: true,
              options: [
                { label: 'raw（原生 MD 文本+按钮）', value: 'raw' },
                { label: 'legacy（普通消息）', value: 'legacy' },
              ],
            },
          },
        ],
      },
    },
    sw(
      'toBotUpload',
      '启用图片上传（toBotUpload）',
      'Markdown 图片先尝试上传换取 QQ/公网 URL；使用第三方图床时建议保持开启作兜底',
    ),
    {
      field: 'imageUploadProvider',
      label: '图片上传渠道（imageUploadProvider）',
      component: 'Select',
      bottomHelpMessage: 'bot=机器人自带图床；chatglm/ukaka/xingye=第三方公共图床（稳定性受第三方接口影响）',
      componentProps: {
        options: [
          { label: 'Bot 自带图链（推荐）', value: 'bot' },
          { label: 'ChatGLM 图床', value: 'chatglm' },
          { label: 'Ukaka 签名图床', value: 'ukaka' },
          { label: '星野图床', value: 'xingye' },
        ],
      },
    },
    {
      field: 'imageLength',
      label: '图片压缩阈值（imageLength）',
      component: 'InputNumber',
      bottomHelpMessage:
        '单位 MB，支持 0.5 等小数；超过该大小自动用 sharp 压缩为 JPEG。填 0 关闭压缩（重启后不再加载 sharp）',
      componentProps: { min: 0, step: 0.5, precision: 2, addonAfter: 'MB' },
    },
    {
      field: 'markdownImgScale',
      label: 'Markdown 图片尺寸缩放（markdownImgScale）',
      component: 'Slider',
      bottomHelpMessage: '只改变图片外层声明宽高比例（1 为原尺寸，0.5 缩小一半，2 放大一倍），不修改图片文件本身',
      componentProps: { min: 0.2, max: 3, step: 0.05, marks: { 0.5: '0.5x', 1: '1x', 2: '2x', 3: '3x' } },
    },
    {
      label: '自定义模板与 MD 扩展（高级）',
      component: 'GCollapse',
      componentProps: {
        defaultExpand: false,
        helpMessage: 'customMD / mdSuffix / btnSuffix 可视化编辑，数据保存在 config/QQBot.yaml 同名节点',
        schemas: [
          {
            field: 'panel.customMDList',
            label: '自定义模板映射（customMD）',
            component: 'GSubForm',
            bottomHelpMessage:
              '优先于全局 markdown.template；插件设置 e.toQQBotMD = true 时可在未开全局 MD 下强制按此模板发送',
            componentProps: {
              multiple: true,
              modalProps: { title: '自定义模板参数' },
              schemas: [
                { field: 'botId', label: '机器人QQ', component: 'Input', required: true },
                {
                  field: 'templateId',
                  label: '自定义模板ID',
                  component: 'Input',
                  required: true,
                  bottomHelpMessage: 'QQ 开放平台的 custom_template_id',
                },
                {
                  field: 'keysText',
                  label: '参数 key 顺序',
                  component: 'Input',
                  bottomHelpMessage: '英文逗号分隔，如 key1,key2（与模板参数顺序一致）',
                },
              ],
            },
          },
          {
            field: 'panel.mdSuffixList',
            label: 'MD 自动补参后缀（mdSuffix）',
            component: 'GSubForm',
            bottomHelpMessage:
              '全局 MD 时自动追加 key；表达式写在 {{ }} 内，上下文变量为 e（当前事件对象）。注意已含该 key 时不会重复添加',
            componentProps: {
              multiple: true,
              modalProps: { title: '编辑 MD 后缀参数' },
              schemas: [
                { field: 'botId', label: '机器人QQ', component: 'Input', required: true },
                { field: 'key', label: '参数 key', component: 'Input', required: true },
                {
                  field: 'template',
                  label: '值/表达式',
                  component: 'Input',
                  bottomHelpMessage: '支持纯文本或 {{ e.msg }} 表达式；若含正则反斜杠可在 YAML 中调整转义',
                },
              ],
            },
          },
          {
            field: 'panel.btnSuffixList',
            label: '底部固定按钮（btnSuffix）',
            component: 'GSubForm',
            bottomHelpMessage:
              '按钮少于 5 个时插入到指定行。每行配置一个按钮，相同机器人QQ的 position 请保持一致；回调/链接/输入三选一',
            componentProps: {
              multiple: true,
              modalProps: { title: '编辑固定按钮' },
              schemas: [
                { field: 'botId', label: '机器人QQ', component: 'Input', required: true },
                num('position', '插入位置', '第几行按钮（1~5）', { min: 1, max: 5, precision: 1 }),
                { field: 'text', label: '按钮文字', component: 'Input', required: true },
                { field: 'callback', label: '点击回调指令', component: 'Input' },
                { field: 'link', label: '跳转链接', component: 'Input' },
                { field: 'input', label: '填入输入框文字', component: 'Input' },
                num('chance', '显示概率(%)', '100 为必显示，0~99 为随机概率显示', { min: 0, max: 100, precision: 0 }),
              ],
            },
          },
        ],
      },
    },

    group('文件发送'),
    sw('file.enable', '启用文件消息（file.enable）', '总开关；关闭后消息中的 segment.file 被忽略'),
    sw(
      'file.preferUrlUpload',
      'URL 优先直传（file.preferUrlUpload）',
      '网络 URL 文件先让 QQ 服务端按链接拉取，失败自动下载后重传',
    ),
    sw(
      'file.groupBase64Upload',
      '群文件 Base64 上传（file.groupBase64Upload）',
      '非强制分片时群文件优先以 base64 提交；大文件仍会自动尝试分片',
    ),
    sw(
      'file.privateForceChunk',
      '私聊优先分片（file.privateForceChunk）',
      '私聊文件默认走 upload_prepare 分片上传，避免私聊大文件直传失败',
    ),
    {
      label: '高级文件选项',
      component: 'GCollapse',
      componentProps: {
        defaultExpand: false,
        schemas: [
          sw(
            'file.allowForceChunk',
            '允许强制分片（file.allowForceChunk）',
            '开启后 segment.file(url, name, true) 或 force_chunk 字段可强制走分片上传',
          ),
          sw(
            'file.autoExtractName',
            '自动推断文件名（file.autoExtractName）',
            '未提供文件名时从 URL 或文件头魔数（png/jpg/pdf/zip 等）推断扩展名',
          ),
          sw(
            'file.appendRecallIds',
            '合并撤回 ID（file.appendRecallIds）',
            '把文件消息 id 合并进消息返回值的 message_id，方便后续统一撤回',
          ),
        ],
      },
    },

    group('统计与过滤'),
    {
      field: 'dauDB',
      label: 'DAU 统计存储引擎（dauDB）',
      component: 'RadioButtonGroup',
      bottomHelpMessage:
        'redis：存 Redis，轻量但部分统计维度受限；level：存插件目录 db/ 下 LevelDB，指标最全；off：关闭 DAU 统计（需重启切换底层连接）',
      componentProps: {
        options: [
          { label: 'Redis', value: 'redis' },
          { label: 'LevelDB', value: 'level' },
          { label: '关闭统计', value: 'off' },
        ],
      },
    },
    sw('callStats', '插件调用统计（callStats）', '统计各插件调用次数，使用 #QQBot调用统计 查看'),
    sw('userStats', '用户留存统计（userStats）', '仅 dauDB=level 时支持；使用 #QQBot用户统计 查看昨日对比数据'),
    {
      field: 'panel.filterLogList',
      label: '前台日志过滤（filterLog）',
      component: 'GSubForm',
      bottomHelpMessage:
        '【精确匹配整条消息文本，非关键词】屏蔽指定机器人刷屏日志，只影响 info 日志显示，不影响消息正常触发',
      componentProps: {
        multiple: true,
        modalProps: { title: '日志过滤配置' },
        schemas: [
          { field: 'botId', label: '机器人QQ', component: 'Input', required: true },
          {
            field: 'keywords',
            label: '过滤文本列表',
            component: 'GTags',
            bottomHelpMessage: '点「添加」输入完整消息文本；标签可单独删除',
            componentProps: {
              allowAdd: true,
              allowDel: true,
              showPrompt: true,
              promptProps: { title: '添加过滤文本（需与日志完全一致）', placeholder: '例如：垃圾机器人' },
              valueFormatter: 'v => String(v).trim()',
            },
          },
        ],
      },
    },
    divider('日常临时指令提示'),
    {
      label: ' ',
      component: 'GButtons',
      componentProps: {
        buttons: [
          {
            label: '添加/删除过滤日志',
            type: 'default',
            action: 'helpTip',
            args: ['过滤日志指令：在群里发送 #QQBot添加过滤日志<完整消息> 或 #QQBot删除过滤日志<完整消息>'],
          },
          {
            label: '切换 MD 指令说明',
            type: 'default',
            action: 'helpTip',
            args: ['#QQBotMD机器人QQ:模板ID/raw/legacy 可随时切换单个机器人的发送模式'],
          },
        ],
      },
    },

    group('状态与维护'),
    {
      field: 'panel.actionUin',
      label: '操作目标机器人 QQ',
      component: 'Input',
      bottomHelpMessage: '仅供下方「重连 / DAU 摘要」按钮引用参数使用（#{panel.actionUin}），本字段不会写入配置文件',
      componentProps: { placeholder: '填机器人 QQ 号；DAU 摘要留空自动取第一个机器人', allowClear: true },
    },
    {
      field: 'panel.statusText',
      label: '当前连接状态快照',
      component: 'InputTextArea',
      bottomHelpMessage: '打开/刷新本配置页时自动采集的只读快照；实时状态可点击下方按钮查询',
      componentProps: { readonly: true, autoSize: { minRows: 4, maxRows: 10 } },
    },
    {
      label: '运维快捷操作',
      component: 'GButtons',
      componentProps: {
        spaceSize: 12,
        buttons: [
          {
            label: '重连指定机器人',
            type: 'primary',
            icon: 'ant-design:reload-outlined',
            action: 'reconnectBot',
            args: ['#{panel.actionUin}'],
            confirm: { title: '确认重连', content: '将断线重连上方填写的机器人 QQ，确定执行？' },
            tooltip: { title: '在上方输入框填写目标机器人 QQ', placement: 'top' },
          },
          { label: '查询机器人状态', type: 'default', action: 'refreshStatus' },
          { label: '查看 DAU 摘要', type: 'default', action: 'dauSummary', args: ['#{panel.actionUin}'] },
          {
            label: '重载 YAML 配置',
            type: 'default',
            action: 'reloadConfig',
            confirm: { title: '重载配置', content: '从磁盘重新读取 config/QQBot.yaml 覆盖内存配置？' },
          },
        ],
      },
    },
    {
      label: '其他说明',
      component: 'GCollapse',
      componentProps: {
        defaultExpand: false,
        helpMessage: '配置如何生效与文件位置说明',
        schemas: [
          {
            label:
              '配置保存在 config/QQBot.yaml（自带中文注释），改后可发送 #QQBot刷新config；账号/沙箱/中转/DAU引擎需重启或重连生效',
            component: 'Divider',
          },
        ],
      },
    },
  ]
}
