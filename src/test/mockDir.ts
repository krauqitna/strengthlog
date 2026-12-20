import type { BackupDirectoryHandle, BackupFileHandle, BackupWritable } from '../lib/autoBackup'

/** 内存文件条目：保存内容字符串 */
interface MemFile {
  content: string
  lastModified: number
}

/**
 * 内存版 BackupDirectoryHandle，模拟 File System Access API 的关键行为：
 * - createWritable：写入新内容，close 后落盘
 * - getFile：返回文本与大小、修改时间
 * - move：原子重命名（先删目标再改键）
 * - removeEntry / entries
 * 供自动备份逻辑在 Node 测试中使用。
 */
export function createMockDir(): BackupDirectoryHandle & { files: Map<string, MemFile> } {
  const files = new Map<string, MemFile>()

  const makeFileHandle = (name: string): BackupFileHandle => ({
    name,
    createWritable: async (): Promise<BackupWritable> => {
      let buffer = ''
      let closed = false
      return {
        write: async (data: string) => {
          if (closed) throw new Error('writable already closed')
          buffer += data
        },
        close: async () => {
          closed = true
          files.set(name, { content: buffer, lastModified: Date.now() })
        },
      }
    },
    getFile: async () => {
      const f = files.get(name)
      if (!f) throw new Error(`Not found: ${name}`)
      return {
        text: async () => f.content,
        size: f.content.length,
        lastModified: f.lastModified,
      }
    },
    remove: async () => {
      files.delete(name)
    },
    move: async (newName: string) => {
      const f = files.get(name)
      if (!f) throw new Error(`Not found: ${name}`)
      files.delete(name)
      files.set(newName, f)
    },
  })

  const dir: BackupDirectoryHandle & { files: Map<string, MemFile> } = {
    name: 'Backups',
    files,
    getFileHandle: async (name, options) => {
      if (!files.has(name) && !options?.create) throw new Error(`Not found: ${name}`)
      if (!files.has(name)) files.set(name, { content: '', lastModified: Date.now() })
      return makeFileHandle(name)
    },
    removeEntry: async (name) => {
      if (!files.has(name)) throw new Error(`Not found: ${name}`)
      files.delete(name)
    },
    entries: async function* () {
      for (const name of [...files.keys()]) {
        yield [name, { kind: 'file' as const, name }]
      }
    },
  }
  return dir
}
