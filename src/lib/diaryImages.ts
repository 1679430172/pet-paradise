import { cloudbaseGateway, cloudbaseLocal, cloudbaseLocalFetch } from './cloudbase-local'
import { compressCheckinPhoto } from './photoCheckins'
import { randomUuid } from './uuid'

const prefix = 'pet-diary:'

export async function uploadCloudbaseDiaryImage(file: File, ownerId: string) {
  const image = await compressCheckinPhoto(file)
  const path = `${ownerId}/${randomUuid()}.jpg`
  const endpoint = new URL('/__pet_cloudbase/v1/storages/object/pet-diary/' + path, window.location.origin)
  const response = await cloudbaseLocalFetch(endpoint, {
    method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: image,
  })
  if (!response.ok) throw new Error('日记图片上传失败，请重试')
  return prefix + path
}

export async function resolveDiaryImage(reference: string | null): Promise<string | null> {
  if (!cloudbaseLocal || !reference?.startsWith(prefix)) return reference
  const path = reference.slice(prefix.length)
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path)) return null
  const endpoint = new URL('/__pet_cloudbase/v1/storages/object/sign/pet-diary/' + path, window.location.origin)
  try {
    const response = await cloudbaseLocalFetch(endpoint, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: 600 }),
    })
    if (!response.ok) return null
    const data = await response.json()
    const value = data.signedURL ?? data.signedUrl
    if (typeof value !== 'string') return null
    const url = new URL(value, cloudbaseGateway)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}
