import { createRequire } from 'node:module'
import { getConfigData, setConfigData, actions } from './src/panel/index.js'

const require = createRequire(import.meta.url)

export function supportGuoba () {
  const schemaPath = require.resolve('./src/panel/schema.cjs')
  delete require.cache[schemaPath]
  const { buildSchemas } = require(schemaPath)

  return {
    pluginInfo: {
      name: 'yunzai-qqbot-plugin',
      title: 'QQBot 适配器',
      description: 'QQ 官方机器人（群聊/频道/C2C）适配器配置面板',
      author: ['TimeRainStarSky', 'XasYer', 'Admilk', 'MapleLeaf'],
      authorLink: ['https://github.com/TimeRainStarSky', 'https://github.com/XasYer', 'https://github.com/admilkjs'],
      link: 'https://github.com/admilkjs/Yunzai-QQBot-Plugin',
      isV3: true,
      isV2: false,
      showInMenu: true,
      icon: 'mdi:robot-outline',
      iconColor: '#12b7f5',
    },
    configInfo: {
      schemas: buildSchemas(),
      getConfigData,
      setConfigData,
      actions,
    },
  }
}
