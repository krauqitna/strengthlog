# 力量训练记录（StrengthLog）

一个纯本地的个人力量训练管理 Web App。按计划训练、快速记录每组重量/次数/RIR、回看历史、分析趋势。所有数据保存在你当前设备的浏览器里，不需要账号、不需要服务器、断网也能用。

## 在线使用（推荐，可直接安装）

已部署到 GitHub Pages，手机和电脑都能打开，**可安装为 PWA（离线使用）**：

> **https://krauqitna.github.io/strengthlog/**

- 手机：用浏览器打开上面的网址 → 菜单里选「添加到主屏幕」/「安装应用」
- 电脑（Edge/Chrome）：打开网址 → 地址栏右侧的「安装」图标 → 安装
- **重要**：网址只是放程序的地方。你的训练数据只存在各自设备的浏览器里，不会上传，换设备不会自动同步；迁移数据请用「数据管理 → 导出/恢复 JSON」。

## 一、快速开始

需要本机已安装 Node.js（本项目的开发和构建需要它；**使用已部署好的应用则不需要**）。

```bash
# 1. 安装依赖（第一次运行，或拉取新代码后）
npm install

# 2. 开发模式：打开 http://localhost:5173
npm run dev

# 3. 构建正式版本（输出到 dist 文件夹）
npm run build

# 4. 本地预览正式版本
npm run preview
```

手机上使用时，需要让手机和电脑在同一个 Wi-Fi 下，把 `npm run dev` 改为：

```bash
npm run dev -- --host
```

然后用手机浏览器访问终端里显示的局域网地址（例如 `http://192.168.1.5:5173`）。

## 二、把应用装到手机主屏幕 / 电脑桌面

1. 先用 `npm run build` 构建，再用 `npm run preview` 或任意静态服务器打开 `dist` 目录（**PWA 的离线能力需在正式构建下才生效**）。
2. 手机 Chrome/Edge 打开页面 → 菜单 → 「安装应用」/「添加到主屏幕」。
3. 电脑 Chrome/Edge 打开页面 → 地址栏右侧的安装图标 → 安装。

安装后从主屏幕图标打开，断网也能记录；数据依旧存在本机。

## 三、项目结构

```
.
├── index.html                 页面入口（含 PWA 元信息）
├── vite.config.ts             构建 + PWA（manifest / Service Worker）配置
├── tailwind.config.js         Tailwind 样式主题
├── src/
│   ├── main.tsx               应用启动、注册 Service Worker
│   ├── App.tsx                路由配置
│   ├── index.css              全局样式与通用组件类
│   ├── types.ts               全部数据类型定义（前后端与导入共用的数据契约）
│   ├── data/seed.ts           初始动作库（16 个动作）
│   ├── db/
│   │   ├── database.ts        Dexie/IndexedDB 定义与版本迁移入口
│   │   └── queries.ts         数据读写与派生查询（常用动作、上次成绩）
│   ├── lib/
│   │   ├── stats.ts           统计计算（训练量、组数、周频次、趋势）
│   │   ├── backup.ts          全量 JSON 导出与恢复（含校验与事务）
│   │   ├── importWorkout.ts   剪贴板 JSON 导入（校验、匹配、预览）
│   │   ├── factories.ts       创建记录/组/动作的默认结构
│   │   └── utils.ts           日期、ID、数字格式化
│   ├── context/AppContext.tsx 全局数据与实时更新、轻提示
│   ├── components/            通用 UI（导航、弹窗、动作选择器、组输入行、图标）
│   └── pages/                 七个页面（首页/训练/计划/动作库/历史/分析/数据管理）
```

设计原则：数据与界面分离。所有计算都在 `src/lib`，所有数据库访问都在 `src/db`，页面只负责展示和收集输入。

## 四、数据模型与关键设计

- **Exercise（动作库）**：全局动作字典，可收藏、可自定义。
- **WorkoutPlan（训练计划）**：模板，只包含动作和目标组数/次数。
- **Workout（训练记录）**：实际训练结果。开始训练时把计划里的动作**快照复制**进记录（连名称一起存）。所以以后修改计划、重命名动作，都不会改变已经保存的历史。
- **备份文件**：`schemaVersion` + 动作库 + 计划 + 全部记录，导出为单个 JSON。
- **数据库迁移**：`src/db/database.ts` 中的 `version(n).stores(...).upgrade(...)`，升级应用时不会清空旧数据。

## 五、外部 JSON 导入格式

在「数据管理 → 从剪贴板导入训练记录」中使用。动作名称需与动作库一致，否则可在预览里手动映射（不会擅自猜测写入）。一次可导入多个动作、多个组；只会新增一条训练记录，不覆盖任何已有内容。

```json
{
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
}
```

`weight` / `reps` 至少填一个；`rir` 可省略。`schemaVersion` 用于未来结构升级。

## 六、数据放在哪里？换设备怎么办？

- 数据存在**当前浏览器 / 当前设备**的 IndexedDB 中，不同浏览器、不同设备之间不会自动同步。
- 清除浏览器数据、卸载应用会导致数据丢失。请定期到「数据管理 → 导出全部数据」保存一份 JSON 备份。
- 换设备时：在旧设备导出 JSON → 到新设备「数据管理 → 从备份文件恢复」。恢复前有覆盖确认，校验失败的文件不会被写入。
- 训练量定义：`Σ（重量 × 次数）`，每组原始数据都会保留。

## 七、第二轮质量修复说明（2026-12-18）

本轮只改统计与校验逻辑，**没有变更数据库结构、没有迁移或改写任何已有数据、没有改动 UI 风格与功能**。

### 统计口径统一

- 所有历史统计（最大重量、趋势、动作明细、各动作训练量、常用动作、自动带出上次成绩、周频次）现在**只统计 `completed` 训练**。`draft`（暂存）仍可查看、编辑和继续记录，但不进入统计。
- 所有历史统计都集中使用 `src/lib/workoutRules.ts` 里的 `isCompletedWorkout` 和 `isCompletedSet`，避免不同页面口径不一致。
- 区分两种"有内容"：
  - `hasSetData`：重量或次数至少填写一项，仅用于界面判断（如复制上一组），不用于统计。
  - `isCompletedSet`：重量和次数都已填写且均为合法非负数，是训练量与完成组数的唯一统计依据。只填重量或只填次数的组不会被统计，但原始数据原样保留。
- 徒手/辅助动作的重量不会被擅自改写成 0；用户明确填写 0 才按 0 计算。

### 重复动作与日期校验

- `exerciseSeries()` 不再用 `find()` 取第一个同名动作，而是合并同一训练里所有同名动作的有效组，再计算训练量、最大重量和单组峰值。`computeExerciseUsage()`、`getLastSetsMap()` 也做了同样的合并。
- 备份恢复与剪贴板导入共用 `src/lib/validation.ts` 的日期/时间判定：日期必须真实存在（`2026-02-30` 会被拒绝），时间必须在 00:00–23:59 内（`99:99` 会被拒绝），且不使用时区转换改变原始训练日期。
- 备份恢复按 Exercise / Plan / Workout / WorkoutExercise / WorkoutSet 逐字段校验类型、必填项、有限数值、枚举和 ID 唯一性，错误会指明具体对象（例如 `workouts[0].startTime`）。校验失败在写库前返回，事务与覆盖警告保持不变。

### 测试方法

```bash
npm install       # 首次
npm test          # 运行全部自动化测试（38 项）
npm run test:watch # 开发时监听模式
npm run build     # 类型检查 + 正式构建
```

测试文件位于 `src/lib/__tests__/` 与 `src/db/__tests__/`，覆盖：draft 不进入各类统计、重复动作合并、不完整组不计入、合法旧备份可恢复、非法日期/时间/枚举/缺失字段被拒绝等场景。备份恢复测试通过 `fake-indexeddb` 在 Node 下验证真实事务行为。

## 八、常用命令

```bash
npm run dev       # 开发
npm run build     # 构建正式版（含类型检查）
npm run preview   # 预览正式版
npm test          # 自动化测试
npm run lint      # 代码检查
```
