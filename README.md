# 太空军校生 · 3D 弹球（Starship Cadet 3D Pinball）

> 基于 Three.js 与 TypeScript 构建的实体街机风格 3D 弹球游戏：600 Hz 连续碰撞物理、程序化 PBR 硬件台面、Web Audio 实时动态配乐，零外部资源依赖，纯离线运行。

[![Three.js](https://img.shields.io/badge/Three.js-0.180-000000?logo=threedotjs)](https://threejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-7.3-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![WebGL 2](https://img.shields.io/badge/WebGL%202-Procedural%20PBR-2E7D32)](#技术架构与工程实践)
[![Web Audio](https://img.shields.io/badge/Web%20Audio-100%25%20Synthesized-00838F)](#核心特色与玩法速览)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B.svg)](LICENSE)

![太空军校生 3D 弹球全景与计分背板](docs/screenshots/01-overview.png)

---

## 核心特色与玩法速览

**看金灯进攻星核，看青灯补充防线。** 球台以深色钢琴漆珐琅台面、胡桃木黄铜侧框、枪灰金属护轨与镜面钢球还原实体街机质感；台面贴图、三维机械结构、光照环境、双首动态配乐与全部音效均在本地实时生成，无任何外部网络请求。

- **实体街机质感与立体分层**：真穿孔深陷捕球井与金属抬升勺、左翼五件套烟熏亚克力斜坡与香槟金四线回球槽、宝石灯帽缓冲器、象牙白主挡板与右上红色联动迷你挡板。
- **从容可控的 600 Hz 物理与三段挡板手感**：`1/600 s` 固定子步连续扫掠碰撞，杜绝高速穿模；主挡板静息净缝 `1.73` 个球径，支持根部轻挑、中段稳瞄、甜区强抽与长按根部停球（Cradle）。
- **高密度中场互动机关**：中左封闭亚克力飞船岛与双靶（全亮后 12 秒内下一次斜坡基础分翻倍）、中右双卫星缓冲器、5 颗金色星形滚过开关（全亮升倍率）、左右双机械旋片与右壁三连青色护盾靶。
- **三层防线与每球应急复活**：越过顶部入场线后触发 10 秒入场保球与防漏柱；常驻消耗型外道激光护盾与 12 秒中央防漏柱可由进攻刷新；每球自带 1 次应急复活（进攻充能满 100% 可再获第 2 次），漏球自动回场并展开限时双外道护盾与防漏柱保护。
- **可控星核超新星三球（支持纯单球切换）**：击碎中央星核 3 片装甲并在同球内有效重击暴露核心 4 次（冷却 `0.45 s`），触发 1.2 秒倒数、8 秒防漏柱与严格 `3 → 2 → 1` 一次性超新星三球奖励。可在设置中持久化关闭「多球模式」，改奖等值单球「星核过载」（+25,000 分、15 秒双倍、双盾与 12 秒防漏柱）。
- **四幕太空战役与终极决战**：依次突破「曲速突围 → 核心破袭 → 流星雨狂欢 → 奇点逃逸（柔和漩涡引力场）」，全破后获得额外球并进入 45 秒「星核决战」四航道超级大奖模式。
- **纯 Web Audio 四阶动态音频引擎**：内置 `Starship Cadet` 与 `Hyperdrive Pulse` 两首实时合成配乐，随连击、破甲、多球与终极战自动跃升 `108 / 118 / 130 / 134 BPM` 四档情绪，并支持独立音量调节与切后台即时静音挂起。

---

## 实机截图画廊

| 高密度中场机关与五星弧线 | 左翼烟熏亚克力斜坡与香槟金回球槽 |
| :---: | :---: |
| ![高密度中场、双卫星、左岛双靶与 5 星特写](docs/screenshots/02-midfield.png) | ![左翼五件套烟熏亚克力斜坡与香槟金回球槽 3D 侧视](docs/screenshots/03-ramp-3d.png) |
| 中右双卫星缓冲器、5 颗金星滚过开关、左岛双靶与右壁护盾靶协同构筑高回报中场。 | 烟熏亚克力斜坡越过左环与捕球井上空，经香槟金回球槽将钢球平顺送回左内道。 |

| 真穿孔深陷捕球井与金属弹射勺 | 超新星三球金色奖励横幅与三球同场 |
| :---: | :---: |
| ![真挖孔深陷捕球井、弧罩与金属弹射勺近景](docs/screenshots/04-scoop-closeup.png) | ![超新星三球金色奖励横幅与三球同场实机](docs/screenshots/05-multiball.png) |
| 台面与柜体同孔穿孔，200° 后置不锈钢弧罩与凹面弹射勺短暂停球后稳定回弹。 | 破甲四击触发 3 球同场与顶部金色横幅，背板实时同步场上球数与防漏柱倒计时。 |

| 应急复活双外道护盾与三枚 LED 状态胶囊 |
| :---: |
| ![应急复活双外道护盾、防漏柱与 3 枚 LED 胶囊](docs/screenshots/06-revive-shields.png) |
| 单球漏出时原球自动回场，双侧一次性外道护盾与中央防漏柱联动升起，背板三枚 LED 胶囊同步显示「等待接球 / 左盾● 右盾● / 防漏柱保护」。 |

---

## 快速开始

### 环境要求

- **Node.js**：`20.19+` 或 `22.12+`
- **浏览器**：支持 **WebGL 2**（需开启硬件加速）与 **Web Audio API** 的现代桌面或移动浏览器

### 本地开发与离线部署

```bash
# 安装锁定依赖
npm ci

# 启动本地开发服务器（默认监听 127.0.0.1）
npm run dev

# 类型检查 + 生产构建（输出到 dist/）
npm run build

# 预览生产构建
npm run preview
```

> **纯离线部署说明**：`npm run build` 生成的 `dist/` 目录为纯静态资源，不包含任何第三方字体、图片、音频或 CDN 外链，可直接通过任意本地或内网静态 HTTP 服务器离线托管。

### 测试、轨迹审计与实机验收

```bash
# TypeScript 严格类型检查
npm run check

# 运行全部 11 个测试文件（95 项自动化单元测试与轨迹回归门禁）
npm test

# 运行量化轨迹仿真审计（标准批 & 留出批，输出至 .verify/）
node scripts/sim-audit.mjs --label=final
node scripts/sim-audit.mjs --holdout --label=holdout

# 无头 Chrome 桌面 + 触屏实机行为与渲染预算验收
# 默认调用 /usr/bin/google-chrome，可通过 CHROME_PATH 指定浏览器路径
npm run verify
```

---

## 操作速查

| 功能 | 桌面键盘 | 触屏 / 界面按钮 |
| --- | --- | --- |
| **左挡板**（兼顶道亮灯左移） | `Z` / `A` / `←` / `左 Shift` | 按住球台左下半区 / 底部「左挡板」 |
| **右挡板 ＋ 右上迷你挡板**（兼亮灯右移） | `/` / `D` / `→` / `右 Shift` | 按住球台右下半区 / 底部「右挡板」 |
| **蓄力发球**（按住蓄力，松手发射） | `Space` / `↓` / `Enter` | 按住背板「发射」按钮 |
| **向左 / 向右轻摇** | `Q` / `E` | — |
| **智能轻摇**（外围向内，中区向上） | `W` / `↑` / `X` | 底部「摇台」按钮 |
| **切换视角**（街机俯角 / 经典全景 / 动感追球） | `C` | 背板「视角」按钮 |
| **静音 / 暂停 / 重开** | `M` / `P` 或 `Esc` / `R` | 背板对应工具栏按钮 |

> **新手进阶必读**：蓄力技巧球 `01 / 02 / 03` 力度档位、长按挡板根部停球（Cradle）、全部 9 种复活充能比例、四幕战役打法与背板 LED 读图指南，请参阅详尽图文手册：
>
> **👉 [阅读完整玩家用户手册（docs/USER_GUIDE.md）](docs/USER_GUIDE.md)**

---

## 技术架构与工程实践

### 核心系统设计

1. **600 Hz 连续扫掠碰撞物理（`collision.ts` / `physics.ts` / `path.ts`）**
   - 物理步长固定为 `1/600 s`，每步最多 6 次子碰撞迭代，所有挡板、护轨、顶角圆弧、缓冲器、靶面与球-球碰撞均采用解析连续扫掠检测（`sweepCircle` / `sweepCapsule` / `sweepArc`），无离散穿模风险。
   - 挡板采用相对旋转速度扫掠，并对 `24 u/s` 以上的极限尖端抽射进行双曲正切柔化，保留根部与中段的线性瞄准精度；左翼斜坡与左右环道按弧长参数化运动并守恒重力势能。
2. **固定三球库存与单一所有权架构（`ball-director.ts`）**
   - `BallDirector` 在整机生命周期内固定持有 ID 为 `0 / 1 / 2` 的三颗物理球对象，`mode` 为唯一位置总账，彻底杜绝幽灵球与重复预约。
   - 普通发球、保球补发、应急复活与多球增援共享唯一的右侧发球槽状态机（`EMPTY → RESERVED → LOADING → SEATED → FIRING → IN_CHANNEL → CLEARING_EXIT → VERIFY_EMPTY`）及联动止回门，并强制捕球井、斜坡、左右环道的单球独占语义。
3. **有限复活服务状态机（`return-guarantee.ts`）**
   - 每次应急复活实例化一条独立的 `ReturnGuarantee` 服务契约，跟踪 `ACCEPTED → QUEUED → IN_TRANSPORT → AWAIT_ENGAGEMENT → ENGAGED → HANDOFF_CONFIRMED → TIMED_PROTECTION → EXPIRED`。
   - 首次入场即锁定 **15 秒绝对上限**，待玩家实际回击、根部停球或球进入含 **≥ 0.215 秒**预警的主挡板可接区后完成交接，转为 **6 秒保球 + 8 秒临时中柱**，避免无限续命或卡死死循环。
4. **程序化 PBR 与合批渲染优化（`art.ts` / `hardware.ts` / `view.ts`）**
   - 运行时在 `2048×4096` 离屏 Canvas 绘制珐琅台面丝印，结合 `RoomEnvironment` 环境光、`ACESFilmicToneMapping` 与可选 `UnrealBloomPass` 呈现暗色实体柜体光学层次。
   - 静态柜体、灯面与导轨按材质分组合批，动态灯件与框体采用 `InstancedMesh` 实例化渲染；实机默认视角主色通道稳定控制在 **99 draw calls、~100k triangles（2 类透明材质 / 9 次透明绘制）**，控制台错误与外部请求均为 `0`。
5. **95 项自动化测试与量化轨迹审计体系（`*.test.ts` / `trajectory-audit.ts` / `coverage-audit.ts`）**
   - 涵盖 11 个测试文件、95 项自动化测试，验证球权不变式、多球与复活边缘时序、中场机关、双轨配乐、规则计分及核心物理回归。
   - 配套离线量化仿真器（`scripts/sim-audit.mjs`）以拟人反应延迟（`180 ms ± 35 ms`）批量校验 100 档纯几何发球、50 局主动首球、100 局放手、50 局完整三球、五扇面各 500 杆击球覆盖率及 1440 条出射锥，任一指标越界即非零退出。

### 项目目录结构

```text
pinball-3d/
├── index.html                  # 应用入口页面
├── package.json                # 依赖与脚本配置
├── vite.config.ts              # Vite 构建配置
├── docs/
│   ├── USER_GUIDE.md           # 详尽图文玩家用户手册
│   ├── screenshots/            # 6 张高清实机截图（Git 追踪）
│   ├── v6-development.md       # v6 架构、实体中场、有限复活与验收记录
│   ├── v5-development.md       # v5 战役重构与量测记录
│   └── trajectory-tuning.md    # v4 球路与轨迹调优记录
├── scripts/
│   ├── sim-audit.mjs           # CLI 批量仿真与量化轨迹审计入口
│   └── verify-runtime.mjs      # 无头 Chrome 桌面/触屏实机与渲染预算验收脚本
└── src/
    ├── main.ts                 # UI 挂载、键盘/触屏输入、HUD 与设置持久化
    ├── style.css               # 经典双栏背板与响应式布局样式
    ├── table.ts                # 球台全部几何坐标、轨道曲线、倍率与战役定义
    ├── collision.ts            # 连续扫掠碰撞几何基元（圆 / 胶囊 / 圆弧）
    ├── path.ts                 # 弧长重参数化曲线工具
    ├── physics.ts              # 600 Hz 主物理循环、挡板手感与传感器触发
    ├── ball-director.ts        # 固定三球库存、右槽队列与设备独占管理器
    ├── return-guarantee.ts     # 有限应急复活状态机与交接契约
    ├── rules.ts                # 计分、防线、星核大奖、Flow Combo 与四幕战役规则
    ├── hardware.ts             # 穿孔台面、捕球井、五件套斜坡与中场实体几何构造
    ├── art.ts                  # 2048×4096 程序化珐琅台面贴图与色板
    ├── view.ts                 # Three.js 场景、光照、合批渲染、特效粒子与镜头系统
    ├── music.ts                # 双首原创合成器配乐乐谱数据
    ├── audio.ts                # Web Audio 实时合成器、四阶动态配乐与空间音效
    ├── trajectory-audit.ts     # 拟人机器人与多组对局轨迹仿真核心
    ├── coverage-audit.ts       # 五扇面 500 杆覆盖率与 1440 条出射锥审计
    ├── v6-audit.ts             # v6 综合量化门禁汇总
    └── *.test.ts               # 11 个测试套件（共 95 项自动化测试）
```

---

## 文档索引

- **[玩家用户手册](docs/USER_GUIDE.md)**：键位与触屏操作、技巧球与停球进阶、全机关计分与功能详解、应急复活充能表、超新星三球与四幕战役高分攻略、背板读图与 FAQ。
- **[v6 开发与验收记录](docs/v6-development.md)**：固定三球架构、有限复活状态机、实体中场几何修正、合批优化与多球控制迭代。
- **[v5 开发与量测记录](docs/v5-development.md)**：战役体系与拟人仿真口径演进。
- **[v4 球路调优记录](docs/trajectory-tuning.md)**：早期多轮物理参数收敛与轨迹统计方法。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
