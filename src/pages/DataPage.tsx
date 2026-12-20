import { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { ConfirmDialog, Modal } from '../components/Common'
import { useApp } from '../context/AppContext'
import { buildBackupPayload, exportBackup, mergeBackup, restoreBackup, validateBackup, type ValidationResult } from '../lib/backup'
import {
  clearBackupDirHandle,
  getLastBackupAt,
  hasWritePermission,
  isBackupFileName,
  listBackups,
  loadBackupDirHandle,
  pickBackupDirectory,
  readBackupFile,
  requestWritePermission,
  runManualBackup,
  saveBackupDirHandle,
  type BackupDirectoryHandle,
  type BackupInfo,
} from '../lib/autoBackup'
import { buildImportWorkout, findWorkoutsByDate, parseImport, resolveImportMode, type ImportMode } from '../lib/importWorkout'
import { serializeWorkoutsExport } from '../lib/workoutsExport'
import { copyTextToClipboard } from '../lib/clipboard'
import { fmtNum } from '../lib/utils'
import { workoutSets, workoutVolume } from '../lib/stats'
import type { ImportPreview } from '../types'

const FORMAT_EXAMPLE = `{
  "schemaVersion": 1,
  "type": "workout",
  "date": "2026-12-18",
  "startTime": "10:30",
  "planName": "上推下拉",
  "note": "今天状态不错",
  "exercises": [
    {
      "name": "哑铃卧推",
      "sets": [
        { "weight": 20, "reps": 10, "rir": 2 },
        { "weight": 22.5, "reps": 8, "rir": 1 }
      ]
    }
  ]
}`

export function DataPage() {
  const {
    exercises,
    plans,
    workouts,
    saveWorkout,
    notify,
    syncConfig,
    syncStatus,
    saveSyncSettings,
    runSync,
    runConnectionTest,
  } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)

  // 多设备同步设置
  const [syncUrl, setSyncUrl] = useState(syncConfig.url)
  const [syncToken, setSyncToken] = useState(syncConfig.token)
  const [syncAuto, setSyncAuto] = useState(syncConfig.autoSync)
  const [syncInterval, setSyncInterval] = useState(syncConfig.intervalSec)
  const [confirmPush, setConfirmPush] = useState(false)
  const [confirmPull, setConfirmPull] = useState(false)

  // 全量恢复
  const [restoreText, setRestoreText] = useState<string | null>(null)
  const [restoreCheck, setRestoreCheck] = useState<ValidationResult | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [showRestoreChoice, setShowRestoreChoice] = useState(false)
  const [merging, setMerging] = useState(false)

  // 剪贴板导入
  const [importText, setImportText] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [mappedIds, setMappedIds] = useState<(string | null)[]>([])
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [showFormat, setShowFormat] = useState(false)
  const [importMode, setImportMode] = useState<ImportMode>('create')

  // 剪贴板导出（失败时的手动复制降级）
  const [fallbackText, setFallbackText] = useState<string | null>(null)
  const [fallbackTitle, setFallbackTitle] = useState('手动复制')

  // 自动备份
  const [backupDir, setBackupDir] = useState<BackupDirectoryHandle | null>(null)
  const [backupPermOk, setBackupPermOk] = useState(false)
  const [backupLastAt, setBackupLastAt] = useState<number | null>(null)
  const [backupList, setBackupList] = useState<BackupInfo[]>([])
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupMsg, setBackupMsg] = useState('')
  const [restoreFromName, setRestoreFromName] = useState<string | null>(null)

  async function refreshBackupState() {
    const dir = await loadBackupDirHandle()
    setBackupDir(dir)
    setBackupLastAt(getLastBackupAt())
    if (dir) {
      const ok = await hasWritePermission(dir)
      setBackupPermOk(ok)
      setBackupList(ok ? await listBackups(dir) : [])
    } else {
      setBackupPermOk(false)
      setBackupList([])
    }
  }

  // 进入数据页时刷新备份状态
  useEffect(() => { void refreshBackupState() }, [])

  async function handleChooseBackupDir() {
    setBackupBusy(true)
    setBackupMsg('')
    try {
      const dir = await pickBackupDirectory()
      const granted = await requestWritePermission(dir)
      await saveBackupDirHandle(dir)
      setBackupDir(dir)
      setBackupPermOk(granted)
      setBackupMsg(granted ? '已选择备份文件夹' : '已选择文件夹，但写入权限未授予')
      setBackupList(granted ? await listBackups(dir) : [])
      notify(granted ? '备份文件夹已设置' : '请重新选择并允许写入', granted ? 'success' : 'error')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setBackupMsg(msg.includes('cancel') ? '已取消选择' : `选择失败：${msg}`)
      if (!msg.includes('cancel')) notify(`选择备份文件夹失败：${msg}`, 'error')
    } finally {
      setBackupBusy(false)
    }
  }

  async function handleBackupNow() {
    setBackupBusy(true)
    setBackupMsg('')
    const result = await runManualBackup()
    setBackupBusy(false)
    if (result.ok) {
      setBackupMsg(`备份成功：${result.fileName ?? ''}`)
      if ((result.pruned?.length ?? 0) > 0) setBackupMsg((m) => `${m}；清理 ${result.pruned?.length} 个旧备份`)
      notify(`已备份 ${result.counts?.workouts ?? 0} 条训练记录`, 'success')
    } else {
      setBackupMsg(`备份失败：${result.error ?? '未知错误'}`)
      notify(result.error ?? '备份失败', 'error')
    }
    await refreshBackupState()
  }

  async function handleUnlinkBackupDir() {
    await clearBackupDirHandle()
    setBackupDir(null)
    setBackupPermOk(false)
    setBackupList([])
    setBackupMsg('已解除备份文件夹（历史备份文件未删除）')
    notify('已解除备份文件夹', 'info')
  }

  function askRestoreFromBackup(name: string) {
    if (!isBackupFileName(name)) return
    setRestoreFromName(name)
  }

  async function handleRestoreFromBackup() {
    if (!restoreFromName || !backupDir) return
    setBackupBusy(true)
    try {
      const text = await readBackupFile(backupDir, restoreFromName)
      const parsed = JSON.parse(text)
      const check = validateBackup(parsed)
      if (!check.ok) {
        notify(`该备份文件已损坏：${check.error}`, 'error')
        return
      }
      const result = await restoreBackup(text)
      if (result.ok) {
        notify(`恢复完成：${result.counts?.workouts ?? 0} 条训练记录。同步设置已恢复，请刷新页面使其生效。`, 'success')
      } else {
        notify(result.error ?? '恢复失败', 'error')
      }
    } catch (e) {
      notify(`读取备份失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setBackupBusy(false)
      setRestoreFromName(null)
    }
  }

  const completed = workouts.filter((w) => w.status === 'completed')
  const totalVolume = completed.reduce((s, w) => s + workoutVolume(w), 0)

  async function handleExport() {
    try {
      const result = await exportBackup()
      notify(`已导出 ${result.workoutCount} 条训练记录：${result.fileName}`, 'success')
    } catch (e) {
      notify(`导出失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    }
  }

  /** 通用复制：成功提示；失败则打开可手动复制的文本域降级 */
  async function copyOut(text: string, successMsg: string, title: string) {
    const result = await copyTextToClipboard(text)
    if (result.ok) {
      notify(successMsg, 'success')
    } else {
      setFallbackTitle(title)
      setFallbackText(text)
      notify(`${result.error ?? '无法自动复制'}，请手动复制下方文本`, 'error')
    }
  }

  async function handleCopyFullBackup() {
    try {
      const payload = await buildBackupPayload()
      await copyOut(
        JSON.stringify(payload, null, 2),
        `已复制完整 JSON（${payload.workouts.length} 条训练记录）到剪贴板`,
        '手动复制完整备份 JSON',
      )
    } catch (e) {
      notify(`生成备份失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    }
  }

  function handleCopyWorkouts() {
    const text = serializeWorkoutsExport(workouts)
    void copyOut(
      text,
      `已复制 ${workouts.length} 条训练记录 JSON 到剪贴板`,
      '手动复制训练记录 JSON',
    )
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    const text = await file.text()
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      notify('JSON 解析失败，请确认选择的是有效的备份文件', 'error')
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    const check = validateBackup(parsed)
    setRestoreText(text)
    setRestoreCheck(check)
    if (check.ok) setShowRestoreChoice(true)
    else notify(check.error ?? '文件校验失败', 'error')
    if (fileRef.current) fileRef.current.value = ''
  }

  async function handleRestore() {
    if (!restoreText) return
    setRestoring(true)
    const result = await restoreBackup(restoreText)
    setRestoring(false)
    setConfirmRestore(false)
    setRestoreText(null)
    setRestoreCheck(null)
    if (result.ok) {
      notify(`恢复完成：${result.counts?.workouts ?? 0} 条训练记录`, 'success')
      if (syncConfig.url && syncConfig.token) void runSync('push')
    } else {
      notify(result.error ?? '恢复失败', 'error')
    }
  }

  async function handleMerge() {
    if (!restoreText) return
    setMerging(true)
    const result = await mergeBackup(restoreText)
    setMerging(false)
    setShowRestoreChoice(false)
    setRestoreText(null)
    setRestoreCheck(null)
    if (result.ok && result.counts) {
      const c = result.counts
      if (syncConfig.url && syncConfig.token) void runSync('push')
      notify(
        `合并完成：新增 ${c.exercisesAdded} 个动作、${c.plansAdded} 个计划、${c.workoutsAdded} 条训练记录` +
          `（跳过已存在：${c.exercisesSkipped} / ${c.plansSkipped} / ${c.workoutsSkipped}）`,
        'success',
      )
    } else {
      notify(result.error ?? '合并失败', 'error')
    }
  }

  function handleSaveSync() {
    saveSyncSettings({
      url: syncUrl.trim(),
      token: syncToken.trim(),
      autoSync: syncAuto,
      intervalSec: syncInterval,
    })
    notify('同步设置已保存', 'success')
  }

  async function handleSyncTest() {
    const result = await runConnectionTest()
    notify(result.ok ? `连接成功，服务器版本 ${result.revision ?? '-'}` : `连接失败：${result.error}`, result.ok ? 'success' : 'error')
  }

  async function handleSyncNow() {
    const result = await runSync('merge')
    notify(
      result.ok
        ? `同步完成：${result.counts?.workouts ?? 0} 条训练记录、${result.counts?.exercises ?? 0} 个动作`
        : `同步失败：${result.error}`,
      result.ok ? 'success' : 'error',
    )
  }

  async function handlePush() {
    setConfirmPush(false)
    const result = await runSync('push')
    notify(
      result.ok ? '已用本机数据覆盖服务器' : `上传失败：${result.error}`,
      result.ok ? 'success' : 'error',
    )
  }

  async function handlePull() {
    setConfirmPull(false)
    const result = await runSync('pull')
    notify(
      result.ok ? '已用服务器数据覆盖本机' : `下载失败：${result.error}`,
      result.ok ? 'success' : 'error',
    )
  }

  async function readClipboard() {
    try {
      const text = await navigator.clipboard.readText()
      setImportText(text)
      notify('已读取剪贴板内容', 'success')
    } catch {
      notify('无法自动读取剪贴板，请手动粘贴到下方文本框', 'error')
    }
  }

  function handleParse() {
    const result = parseImport(importText, exercises)
    setParseError('')
    setPreview(null)
    if (!result.ok || !result.preview) {
      setParseError(result.error ?? '导入内容无效')
      return
    }
    setPreview(result.preview)
    setMappedIds([...result.preview.matchedExerciseIds])
    // 同日已有记录时默认选"合并"，否则固定"新增"
    setImportMode(findWorkoutsByDate(workouts, result.preview.raw.date).length > 0 ? 'merge' : 'create')
  }

  const hasBlockingError = preview
    ? mappedIds.some((id) => id === null) ||
      preview.errors.some((e) => !e.includes('动作库中找不到'))
    : false

  async function handleImport() {
    if (!preview || hasBlockingError) return
    setImporting(true)
    const incoming = buildImportWorkout(preview, exercises, mappedIds)
    const result = resolveImportMode(incoming, workouts, importMode)
    await saveWorkout(result.workout)
    setImporting(false)
    setPreview(null)
    setImportText('')
    setMappedIds([])
    const actionText = result.action === 'created' ? '已新增' : result.action === 'merged' ? '已合并到当天记录' : '已覆盖当天记录'
    notify(`${actionText}：${result.workout.date} · ${result.workout.exercises.length} 个动作 · ${workoutSets(result.workout)} 组`, 'success')
  }

  // 预览里同日已有记录，用于展示模式选项
  const sameDayRecords = preview ? findWorkoutsByDate(workouts, preview.raw.date) : []

  return (
    <div className="space-y-4">
      {/* 数据库概览 */}
      <div className="card p-4">
        <h2 className="text-base font-bold text-slate-900">本机数据库</h2>
        <p className="mt-1 text-xs text-slate-500">所有数据保存在当前浏览器/设备的本地数据库中，不会上传。</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: '训练记录', value: workouts.length },
            { label: '训练计划', value: plans.length },
            { label: '动作', value: exercises.length },
            { label: '累计训练量', value: `${fmtNum(totalVolume / 1000, 1)}t` },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-slate-50 p-3 text-center">
              <p className="text-lg font-bold text-slate-900">{item.value}</p>
              <p className="text-[11px] text-slate-500">{item.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 备份与恢复 */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Icon name="database" className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-800">备份与恢复</h3>
            <p className="text-[11px] text-slate-500">导出完整 JSON，或从此前导出的文件合并 / 恢复数据</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button className="btn-primary flex-1" onClick={() => void handleExport()}>
            <Icon name="download" className="h-4 w-4" /> 导出全部数据（文件）
          </button>
          <button className="btn-secondary flex-1" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" className="h-4 w-4" /> 从备份文件导入
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
        </div>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <button className="btn-secondary flex-1" onClick={() => void handleCopyFullBackup()}>
            <Icon name="copy" className="h-4 w-4" /> 复制完整 JSON 到剪贴板
          </button>
          <button className="btn-secondary flex-1" onClick={handleCopyWorkouts}>
            <Icon name="clipboard" className="h-4 w-4" /> 复制训练记录 JSON
          </button>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          「复制完整 JSON」包含动作库、计划和全部训练记录，可用于完整备份；「复制训练记录 JSON」只含训练记录，可粘贴回本页导入。复制失败时会显示可手动复制的文本。
        </p>
        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-800">
          <Icon name="warning" className="mr-1 inline h-3.5 w-3.5" />
          导入会先校验文件，通过后可选「合并导入」（只补进当前库缺少的数据，现有数据不变）或「覆盖恢复」（清空后写入）。校验不通过的文件不会被写入。
        </p>
      </section>

      {/* 自动备份 */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <Icon name="save" className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-800">自动备份（本机）</h3>
            <p className="text-[11px] text-slate-500">只在打开本应用时检查，满 24 小时自动备份一次，无需任何后台程序</p>
          </div>
        </div>

        {/* 状态概览 */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">上次成功备份</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">
              {backupLastAt ? new Date(backupLastAt).toLocaleString('zh-CN', { hour12: false }) : '尚未备份'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">当前状态</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">
              {!backupDir
                ? '未设置文件夹'
                : !backupPermOk
                  ? '需重新授权'
                  : '就绪 · 打开时自动检查'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] text-slate-500">有效备份数</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">{backupList.length} 个（最多保留 30）</p>
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
          <p className="font-medium text-slate-700">备份位置</p>
          <p className="mt-0.5 break-all">
            {backupDir ? backupDir.name : '尚未选择文件夹'}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">
            浏览器不允许网页直接打开系统文件夹或显示完整路径。请在文件管理器中进入你当初选择的文件夹查看备份文件。
          </p>
        </div>

        {backupMsg && <p className="mt-2 text-[11px] text-slate-600">{backupMsg}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="btn-secondary" disabled={backupBusy} onClick={() => void handleChooseBackupDir()}>
            <Icon name="save" className="h-4 w-4" /> {backupDir ? '更换文件夹' : '选择备份文件夹'}
          </button>
          <button
            className="btn-primary"
            disabled={backupBusy || !backupDir || !backupPermOk}
            onClick={() => void handleBackupNow()}
          >
            <Icon name="download" className="h-4 w-4" /> {backupBusy ? '处理中…' : '立即备份'}
          </button>
        </div>

        {backupDir && (
          <button className="mt-2 text-[11px] text-slate-500 underline" onClick={() => void handleUnlinkBackupDir()}>
            解除备份文件夹（不删除已生成的备份文件）
          </button>
        )}

        {/* 备份列表与恢复 */}
        {backupList.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-bold text-slate-800">备份文件（点击恢复）</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-1">
              {[...backupList].reverse().map((b) => (
                <button
                  key={b.name}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-slate-50"
                  onClick={() => askRestoreFromBackup(b.name)}
                >
                  <span className="font-mono text-slate-700">{b.name.replace(/\.json$/, '')}</span>
                  <span className="text-slate-400">{(b.size / 1024).toFixed(1)} KB</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="mt-3 rounded-lg bg-violet-50 p-2.5 text-[11px] leading-relaxed text-violet-800">
          <Icon name="info" className="mr-1 inline h-3.5 w-3.5" />
          每个备份都是完整数据（训练记录、计划、动作库含自定义动作，以及设置）。先写临时文件、校验通过后才正式保存；中途异常不会破坏已有备份。需要 Edge / Chrome，手机端浏览器不支持文件夹授权。
        </p>
      </section>

      {/* 多设备同步 */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Icon name="database" className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-800">多设备同步</h3>
            <p className="text-[11px] text-slate-500">数据统一存在电脑上，手机离线也能记录，联网后自动同步</p>
          </div>
        </div>

        <div className="grid gap-2">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">服务器地址</span>
            <input
              className="input mt-1 w-full text-xs"
              placeholder="https://你的电脑名.ts.net"
              value={syncUrl}
              onChange={(e) => setSyncUrl(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">访问码</span>
            <input
              className="input mt-1 w-full font-mono text-xs"
              type="text"
              placeholder="电脑上启动服务时显示的 10 位访问码"
              value={syncToken}
              onChange={(e) => setSyncToken(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
            />
            <span className="mt-1 block text-[10px] text-slate-500">
              可长按粘贴或直接手输，10 位小写字母与数字
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={syncAuto}
                onChange={(e) => setSyncAuto(e.target.checked)}
                className="h-4 w-4 accent-brand-600"
              />
              自动同步
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">间隔（秒）</span>
              <input
                className="input mt-1 w-full text-xs"
                type="number"
                min={10}
                value={syncInterval}
                onChange={(e) => setSyncInterval(Number(e.target.value) || 60)}
              />
            </label>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button className="btn-secondary" onClick={handleSaveSync}>保存设置</button>
          <button className="btn-secondary" onClick={() => void handleSyncTest()}>测试连接</button>
          <button className="btn-primary col-span-2" disabled={syncStatus.syncing} onClick={() => void handleSyncNow()}>
            {syncStatus.syncing ? '同步中…' : '立即同步'}
          </button>
        </div>

        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
          <p>
            状态：
            {syncStatus.syncing
              ? '正在同步…'
              : syncStatus.error
                ? <span className="text-red-600">{syncStatus.error}</span>
                : syncConfig.url
                  ? '已就绪'
                  : '尚未配置'}
          </p>
          {syncStatus.lastAt && <p>上次成功同步：{new Date(syncStatus.lastAt).toLocaleString('zh-CN', { hour12: false })}</p>}
          {syncStatus.revision !== null && <p>服务器版本：{syncStatus.revision}</p>}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={() => setConfirmPush(true)}>上传本机覆盖服务器</button>
          <button className="btn-secondary" onClick={() => setConfirmPull(true)}>下载服务器覆盖本机</button>
        </div>

        <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-800">
          <Icon name="warning" className="mr-1 inline h-3.5 w-3.5" />
          首次使用：先在电脑上启动同步服务，把服务显示的访问码填到上面，点「上传本机覆盖服务器」把现有数据设为数据中心；再到手机上填同样的地址和访问码，点「立即同步」。
        </p>
      </section>

      {/* 剪贴板导入 */}
      <section className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <Icon name="clipboard" className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-800">从剪贴板导入训练记录</h3>
            <p className="text-[11px] text-slate-500">为未来与 AI 工具协作准备，可选新增 / 合并 / 覆盖当天记录</p>
          </div>
        </div>

        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => void readClipboard()}>
            <Icon name="clipboard" className="h-4 w-4" /> 读取剪贴板
          </button>
          <button className="btn-secondary" onClick={() => setShowFormat(true)}>
            <Icon name="info" className="h-4 w-4" /> JSON 格式规范
          </button>
        </div>

        <textarea
          className="input mt-3 h-36 resize-y font-mono text-xs leading-relaxed"
          placeholder="把训练记录的 JSON 粘贴到这里，或从剪贴板读取…"
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
        />
        <button className="btn-primary mt-2 w-full" onClick={handleParse} disabled={!importText.trim()}>
          <Icon name="search" className="h-4 w-4" /> 校验并预览
        </button>

        {parseError && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <p className="font-bold">导入失败</p>
            <p className="mt-1 leading-relaxed">{parseError}</p>
          </div>
        )}

        {preview && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-800">导入预览</h4>
              <span className="badge bg-white">{preview.raw.exercises.length} 个动作</span>
            </div>
            <div className="mb-3 flex flex-wrap gap-2 text-xs text-slate-600">
              <span className="badge bg-white">日期 {preview.raw.date}</span>
              <span className="badge bg-white">时间 {preview.raw.startTime ?? '-'}</span>
              {preview.raw.planName && <span className="badge bg-white">计划 {preview.raw.planName}</span>}
            </div>

            {preview.errors.length > 0 && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-700">
                <p className="font-bold">需要处理的问题：</p>
                <ul className="mt-1 list-inside list-disc space-y-0.5">
                  {preview.errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}
            {preview.warnings.length > 0 && (
              <p className="mb-3 text-[11px] text-amber-700">提示：{preview.warnings.length} 组未提供 RIR，将保存为空。</p>
            )}

            {/* 导入方式：同日已有记录时可选合并/覆盖 */}
            <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-2 text-xs font-bold text-slate-800">导入方式</p>
              {sameDayRecords.length > 0 && (
                <p className="mb-2 text-[11px] leading-relaxed text-amber-700">
                  <Icon name="warning" className="mr-1 inline h-3.5 w-3.5" />
                  当天已有 {sameDayRecords.length} 条记录（最新：{sameDayRecords[sameDayRecords.length - 1].startTime} · {sameDayRecords[sameDayRecords.length - 1].exercises.length} 个动作）
                </p>
              )}
              <div className="grid gap-2 sm:grid-cols-3">
                {([
                  { value: 'create', label: '新增记录', desc: '作为独立的一条新记录' },
                  { value: 'merge', label: '合并', desc: '把动作/组合并到当天记录' },
                  { value: 'overwrite', label: '覆盖', desc: '替换当天记录的内容' },
                ] as { value: ImportMode; label: string; desc: string }[]).map((opt) => {
                  const disabled = opt.value !== 'create' && sameDayRecords.length === 0
                  return (
                    <button
                      key={opt.value}
                      onClick={() => setImportMode(opt.value)}
                      disabled={disabled}
                      className={`rounded-xl border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                        importMode === opt.value
                          ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-200'
                          : 'border-slate-200 hover:bg-slate-50'
                      } ${opt.value === 'overwrite' && importMode === opt.value ? 'border-red-400 bg-red-50 ring-red-200' : ''}`}
                    >
                      <span className="block text-xs font-semibold text-slate-800">{opt.label}</span>
                      <span className="mt-0.5 block text-[10px] leading-tight text-slate-500">{opt.desc}</span>
                    </button>
                  )
                })}
              </div>
              {sameDayRecords.length > 1 && importMode !== 'create' && (
                <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                  当天有多条记录，将作用到最新的一条；其余记录不受影响。
                </p>
              )}
              {importMode === 'overwrite' && sameDayRecords.length > 0 && (
                <p className="mt-2 text-[10px] leading-relaxed text-red-600">
                  覆盖会替换该记录的日期时间、动作与组数据，此操作不可撤销，建议先导出备份。
                </p>
              )}
            </div>

            <div className="space-y-3">
              {preview.raw.exercises.map((ex, i) => (
                <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">{ex.name}</span>
                    {mappedIds[i] === null ? (
                      <span className="badge bg-red-50 text-red-600">未识别</span>
                    ) : (
                      <span className="badge bg-emerald-50 text-emerald-700">已匹配</span>
                    )}
                    <select
                      className="input ml-auto w-auto max-w-[190px] py-1.5 text-xs"
                      value={mappedIds[i] ?? ''}
                      onChange={(e) => {
                        const next = [...mappedIds]
                        next[i] = e.target.value || null
                        setMappedIds(next)
                      }}
                    >
                      <option value="">选择动作映射…</option>
                      {exercises.map((oe) => (
                        <option key={oe.id} value={oe.id}>{oe.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[280px] text-center text-xs">
                      <thead className="text-slate-500">
                        <tr><th className="py-1 text-left">组</th><th>重量 kg</th><th>次数</th><th>RIR</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ex.sets.map((s, j) => (
                          <tr key={j} className="text-slate-700">
                            <td className="py-1.5 text-left text-slate-400">{j + 1}</td>
                            <td className="py-1.5 tabular-nums">{fmtNum(s.weight)}</td>
                            <td className="py-1.5 tabular-nums">{fmtNum(s.reps)}</td>
                            <td className="py-1.5 tabular-nums">{fmtNum(s.rir)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button
                className={`flex-1 ${importMode === 'overwrite' ? 'btn-danger' : 'btn-primary'}`}
                disabled={hasBlockingError || importing}
                onClick={() => void handleImport()}
              >
                <Icon name="check" className="h-4 w-4" />
                {importing ? '保存中…' : importMode === 'create' ? '确认新增这条记录' : importMode === 'merge' ? '确认合并到当天记录' : '确认覆盖当天记录'}
              </button>
              <button
                className="btn-secondary"
                onClick={() => { setPreview(null); setMappedIds([]) }}
              >
                取消
              </button>
            </div>
            {hasBlockingError && (
              <p className="mt-2 text-center text-[11px] text-red-600">请先处理上方问题（尤其是未识别动作的映射），才能导入。</p>
            )}
          </div>
        )}
      </section>

      <p className="pt-2 text-center text-[11px] text-slate-400">
        提示：应用升级不会清空数据。升级前仍建议导出一份备份。
      </p>

      {/* 导入方式选择 */}
      <Modal
        open={showRestoreChoice}
        onClose={() => {
          if (!merging) {
            setShowRestoreChoice(false)
            setRestoreText(null)
            setRestoreCheck(null)
          }
        }}
        title="选择导入方式"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              className="btn-secondary"
              disabled={merging}
              onClick={() => { setShowRestoreChoice(false); setRestoreText(null); setRestoreCheck(null) }}
            >
              取消
            </button>
            <button
              className="btn-danger"
              disabled={merging}
              onClick={() => { setShowRestoreChoice(false); setConfirmRestore(true) }}
            >
              覆盖恢复
            </button>
            <button className="btn-primary" disabled={merging} onClick={() => void handleMerge()}>
              {merging ? '合并中…' : '合并导入'}
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-slate-600">
          文件校验通过：{restoreCheck?.data?.exercises.length ?? 0} 个动作、
          {restoreCheck?.data?.plans.length ?? 0} 个计划、
          {restoreCheck?.data?.workouts.length ?? 0} 条训练记录。
        </p>
        <div className="mt-3 space-y-2">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800">
            <p className="font-bold">合并导入（推荐）</p>
            <p className="mt-1">
              按 id 去重，只把当前库里还没有的数据补进来。已存在的动作、计划和训练记录完全不动，
              也不会删除任何现有数据。适合把另一台设备或旧备份里的记录并进来。
            </p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700">
            <p className="font-bold">覆盖恢复</p>
            <p className="mt-1">清空当前全部数据后写入文件内容，会丢失本机现有记录。下一步还会再次确认。</p>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmPush}
        title="上传本机数据覆盖服务器"
        message={
          <>
            <p className="font-semibold text-amber-700">⚠️ 服务器上的现有数据将被本机数据替换。</p>
            <p className="mt-2">其他设备尚未同步的改动会丢失。首次搭建数据中心时用这个按钮。</p>
          </>
        }
        confirmText="确认上传"
        danger
        onCancel={() => setConfirmPush(false)}
        onConfirm={() => void handlePush()}
      />

      <ConfirmDialog
        open={confirmPull}
        title="下载服务器数据覆盖本机"
        message={
          <>
            <p className="font-semibold text-amber-700">⚠️ 本机现有数据将被服务器数据替换。</p>
            <p className="mt-2">本机尚未上传的改动会丢失。新设备首次加入时用这个按钮。</p>
          </>
        }
        confirmText="确认下载"
        danger
        onCancel={() => setConfirmPull(false)}
        onConfirm={() => void handlePull()}
      />

      {/* 恢复确认 */}
      <ConfirmDialog
        open={confirmRestore}
        title="确认恢复备份"
        message={
          <>
            <p className="font-semibold text-amber-700">⚠️ 此操作会覆盖当前设备上的全部数据！</p>
            <p className="mt-2">
              文件校验通过：{restoreCheck?.data?.exercises.length ?? 0} 个动作、
              {restoreCheck?.data?.plans.length ?? 0} 个计划、
              {restoreCheck?.data?.workouts.length ?? 0} 条训练记录。
            </p>
            <p className="mt-2">当前数据将被替换。建议先导出一份备份。确定继续吗？</p>
          </>
        }
        confirmText={restoring ? '恢复中…' : '覆盖并恢复'}
        danger
        onCancel={() => { if (!restoring) { setConfirmRestore(false); setRestoreText(null) } }}
        onConfirm={() => void handleRestore()}
      />

      {/* 自动备份恢复确认 */}
      <ConfirmDialog
        open={restoreFromName !== null}
        title="从自动备份恢复"
        message={
          <>
            <p className="font-semibold text-amber-700">⚠️ 此操作会覆盖当前设备上的全部数据！</p>
            <p className="mt-2 font-mono text-[11px] break-all">{restoreFromName}</p>
            <p className="mt-2">当前训练记录、计划、动作库将被该备份替换。恢复前会自动校验文件完整性，损坏的备份不会被写入。确定继续吗？</p>
          </>
        }
        confirmText={backupBusy ? '恢复中…' : '覆盖并恢复'}
        danger
        onCancel={() => { if (!backupBusy) setRestoreFromName(null) }}
        onConfirm={() => void handleRestoreFromBackup()}
      />

      {/* 格式规范 */}
      <Modal open={showFormat} onClose={() => setShowFormat(false)} title="训练记录 JSON 格式规范" size="lg">
        <p className="mb-3 text-xs leading-relaxed text-slate-600">
          未来可以让 ChatGPT 等工具直接生成这样的 JSON，再粘贴到上方导入。
          <code className="mx-1 rounded bg-slate-100 px-1 py-0.5">schemaVersion</code> 用于未来结构升级；
          动作名称必须与动作库一致（或在预览里手动映射）。
        </p>
        <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-[11px] leading-relaxed text-slate-100">
          {FORMAT_EXAMPLE}
        </pre>
        <ul className="mt-3 space-y-1 text-xs text-slate-600">
          <li>· <code className="text-brand-700">date</code> 必填，格式 YYYY-MM-DD</li>
          <li>· <code className="text-brand-700">startTime</code> 可选，格式 HH:mm</li>
          <li>· <code className="text-brand-700">weight / reps</code> 至少填一个，rir 可选</li>
          <li>· 一次可导入多个动作、多个组；可选新增、合并到当天记录，或覆盖当天记录</li>
        </ul>
      </Modal>

      {/* 剪贴板复制失败时的手动复制降级 */}
      <Modal
        open={fallbackText !== null}
        onClose={() => setFallbackText(null)}
        title={fallbackTitle}
        size="lg"
        footer={
          <div className="flex justify-end">
            <button className="btn-primary" onClick={() => setFallbackText(null)}>完成</button>
          </div>
        }
      >
        <p className="mb-2 text-xs text-slate-600">自动复制不可用，请点下方文本框后长按/全选手动复制：</p>
        <textarea
          readOnly
          className="input h-64 resize-y font-mono text-[11px] leading-relaxed"
          value={fallbackText ?? ''}
          onFocus={(e) => e.currentTarget.select()}
        />
      </Modal>
    </div>
  )
}
