import { createHash } from 'node:crypto'

// 官方素材管理仅支持 png / jpeg / gif / webp，且扩展名必须与 Content-Type 一致
function sniffImageFormat (buffer) {
  if (buffer.length > 3 && buffer[0] === 0x89 && buffer[1] === 0x50) return { contentType: 'image/png', ext: 'png' }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8) return { contentType: 'image/jpeg', ext: 'jpg' }
  if (buffer.length > 6 && buffer.subarray(0, 3).toString() === 'GIF') return { contentType: 'image/gif', ext: 'gif' }
  if (buffer.length > 12 && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') {
    return { contentType: 'image/webp', ext: 'webp' }
  }
  return null
}

export function imageDimensions (buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) return null
  if (buffer[0] === 0x89 && buffer[1] === 0x50) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) { offset++; continue }
      const marker = buffer[offset + 1]
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) }
      }
      offset += 2 + buffer.readUInt16BE(offset + 2)
    }
  }
  return null
}

// 按 机器人 -> 图片MD5 缓存 qqbot-media:// 链接（链接绑定机器人，且每机器人上限 100 张，避免重复上传）
const botCaches = new Map()
const MAX_CACHE_PER_BOT = 80

function getBotCache (botKey) {
  const key = String(botKey || 'default')
  let cache = botCaches.get(key)
  if (!cache) {
    cache = new Map()
    botCaches.set(key, cache)
  }
  return cache
}

export async function uploadMaterialImage (botSdk, botKey, buffer) {
  if (!botSdk || typeof botSdk.uploadMaterialImage !== 'function') {
    throw new Error('当前 SDK 实例不支持 uploadMaterialImage')
  }
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('图片内容为空')
  if (buffer.length > 10 * 1024 * 1024) throw new Error('图片超过官方素材 10MB 上限')

  const md5 = createHash('md5').update(buffer).digest('hex')
  const cache = getBotCache(botKey)
  if (cache.has(md5)) return { url: cache.get(md5), cached: true }

  const fmt = sniffImageFormat(buffer)
  if (!fmt) throw new Error('官方素材仅支持 png/jpeg/gif/webp 格式图片')

  const res = await botSdk.uploadMaterialImage(buffer, {
    fileName: `image_${md5.slice(0, 12)}.${fmt.ext}`,
    contentType: fmt.contentType,
  })
  if (!res?.url) throw new Error('素材上传完成但未返回 qqbot-media:// 链接')

  if (cache.size >= MAX_CACHE_PER_BOT) cache.delete(cache.keys().next().value)
  cache.set(md5, res.url)
  return { url: res.url, cached: false, imageId: res.image_id }
}
