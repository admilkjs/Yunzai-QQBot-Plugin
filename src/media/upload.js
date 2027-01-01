import axios from 'axios'
import FormData from 'form-data'
import fs from 'node:fs'
import { basename, extname } from 'node:path'
import { randomUUID } from 'node:crypto'
import imageSize from 'image-size'

const HTTP_TIMEOUT = 15000
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 Edg/147.0.0.0'
const SIGN_URL = 'https://bed-sign.vercel.0013107.xyz/sign'
const ORIGIN = 'https://bed.vercel.0013107.xyz'

function meta (file) {
  const isPath = typeof file === 'string'
  const buffer = Buffer.isBuffer(file) ? file : fs.readFileSync(file)
  const type = (() => {
    try {
      return imageSize(buffer)?.type
    } catch {
      return ''
    }
  })()
  const ext = (isPath && extname(file).toLowerCase()) || (type ? `.${type}` : '.png')
  return { buffer, filename: isPath ? basename(file) : `${randomUUID()}${ext}`, mimeType: `image/${type || 'png'}` }
}

function appendFile (form, file, { buffer, filename, mimeType }) {
  form.append('file', typeof file === 'string' ? fs.createReadStream(file) : buffer, {
    filename,
    contentType: mimeType,
  })
}

async function getSign (module, m) {
  const { data } = await axios
    .get(SIGN_URL, {
      params: { module, filename: m.filename, mimeType: m.mimeType },
      headers: { Accept: '*/*', Origin: ORIGIN, Referer: `${ORIGIN}/`, 'User-Agent': UA },
      timeout: HTTP_TIMEOUT,
    })
    .catch((e) => {
      throw new Error(e.response?.data?.message || e.message)
    })
  if (!data?.url || !data?.resourceUrl) throw new Error('图床签名返回数据不完整')
  return data
}

const providers = {
  async chatglm (file) {
    const m = meta(file)
    const form = new FormData()
    appendFile(form, file, m)
    const { data } = await axios
      .post('https://chatglm.cn/chatglm/backend-api/assistant/file_upload', form, {
        headers: { ...form.getHeaders(), 'User-Agent': UA },
        timeout: HTTP_TIMEOUT,
      })
      .catch((e) => {
        throw new Error(e.response?.data?.error || e.message)
      })
    return data?.result?.file_url
  },
  async ukaka (file) {
    const m = meta(file)
    const sign = await getSign('ukaka', m)
    if (!sign?.body?.token) throw new Error('Ukaka 签名返回缺少 token')
    const form = new FormData()
    for (const [k, v] of Object.entries(sign.body)) {
      if (k !== 'file' && v !== undefined && v !== null && v !== '') form.append(k, String(v))
    }
    form.append('file', m.buffer, { filename: m.filename, contentType: m.mimeType })
    await axios
      .post(sign.url, form, {
        headers: { ...form.getHeaders(), 'User-Agent': UA },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: HTTP_TIMEOUT,
      })
      .catch((e) => {
        throw new Error(e.response?.data?.error || e.message)
      })
    return sign.resourceUrl
  },
  async xingye (file) {
    const m = meta(file)
    const sign = await getSign('xingye', m)
    const res = await fetch(sign.url, {
      method: 'PUT',
      headers: sign.header?.['Content-Type'] ? { 'Content-Type': sign.header['Content-Type'] } : {},
      body: m.buffer,
      signal: AbortSignal.timeout(HTTP_TIMEOUT),
    })
    if (!res.ok) throw new Error((await res.text()) || `HTTP ${res.status}`)
    return sign.resourceUrl
  },
}

export async function uploadImageByProvider (provider, file) {
  const upload = providers[provider]
  if (!upload) return false
  const url = await upload(file)
  return url ? { url } : false
}
