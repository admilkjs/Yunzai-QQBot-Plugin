import { adapter } from './src/adapter.js'
import { config } from './src/config.js'
import { patchSegmentFile } from './src/media/file.js'
import { startScanLogin, cancelScanLogin, disposeActiveScan } from './src/scan/index.js'
import * as cmd from './src/command.js'

patchSegmentFile(segment)
Bot.adapter.push(adapter)
logger.info(logger.yellow('- QQBot 适配器插件已加载'))

export class QQBotAdapter extends plugin {
  constructor () {
    super({
      name: 'QQBotAdapter',
      dsc: 'QQBot 适配器设置',
      event: 'message',
      rule: cmd.RULES.map(([reg, fnc]) => ({ reg, fnc, permission: config.permission }))
    })
    this.addCleanup?.(() => disposeActiveScan())
  }

  help () { return cmd.help(this) }
  List () { return cmd.listAccounts(this) }
  Token () { return cmd.saveToken(this, adapter) }
  QRLogin () { return startScanLogin(this, adapter) }
  QRCancel () { return cancelScanLogin(this) }
  Markdown () { return cmd.saveMarkdown(this, adapter) }
  ImageLength () { return cmd.saveImageLength(this, adapter) }
  Setting () { return cmd.saveSetting(this, adapter) }
  DAUStat () { return cmd.showDauStat(this) }
  callStat () { return cmd.showCallStat(this) }
  userStat () { return cmd.showUserStat(this) }
  refConfig () { return cmd.refreshConfig(this) }
  filterLog () { return cmd.updateFilterLog(this, adapter) }
  oneKeySendGroupMsg () { return cmd.oneKeySendGroupMsg(this) }
}
