# BongoCat Mic

基于 [ayangweb/BongoCat](https://github.com/ayangweb/BongoCat) 的麦克风口型增强版本，让桌面猫咪随着你的说话音量开合嘴巴。

本项目是社区修改版，**不是 ayangweb/BongoCat 官方版本**。在原项目键盘、鼠标、手柄互动功能的基础上，新增本地麦克风驱动口型，目前主要适配 `standard`、`keyboard`、`gamepad` 三个内置默认模型。

## 功能

- 在模型设置中开启 / 关闭口型驱动，关闭时停止麦克风监听并回到闭嘴状态。
- 选择麦克风设备，支持系统默认设备、记住上次选择及设备失效时回退。
- 使用动态音量条测试麦克风实时输入。
- 通过滑块调整音量阈值，默认值为 **0.018**。
- 使用 `closed` / `small` / `mid` / `large` 四态 PNG 嘴型，任意时刻只显示一张嘴型图片。
- 通过连续 `mouthOpen`、Attack / Release 平滑和切换滞回，让张嘴迅速、闭嘴自然，避免临界音量反复跳动。
- 嘴型跟随 Live2D 头部移动、旋转、缩放和镜像，三个默认模型分别使用独立适配参数。
- 音量分析全部在本地完成，不做语音识别，不录制或上传麦克风音频。

开启口型后，选择输入设备并观察音量条，再根据环境调整阈值。静音、关闭麦克风或输入通信超时时，嘴型会平滑回到 `mouth_closed.png`，不会通过隐藏嘴层切回原嘴。

## 当前支持范围

当前正式适配以下三个内置默认模型：

| 模型 | PNG 口型 |
| --- | --- |
| `standard` | 已适配 |
| `keyboard` | 已适配 |
| `gamepad` | 已适配 |

自定义模型暂时不会自动获得 PNG 口型支持。当前实现是跟随模型网格的 PNG 嘴型层，**不是原生 `ParamMouthOpenY` 参数驱动**；模型具有嘴部部件或该参数，也不会自动启用本版本的口型功能。

## 自定义模型口型适配

以下是未来适配的素材组织建议，**当前版本尚未实现该目录的自动识别和加载**：

```text
resources/
└─ mouth/
   ├─ mouth_closed.png
   ├─ mouth_small.png
   ├─ mouth_mid.png
   └─ mouth_large.png
```

四张图片应满足：

- 使用相同画布尺寸。
- 使用相同定位基准和 anchor，嘴巴中心一致。
- 不因嘴型变化单独裁剪或重新居中。
- 不依赖运行时根据透明像素边界自动裁边。

模型原本的静态嘴需要隐藏、擦除，或在设计上避免与新嘴重叠。当前三个内置模型的原始静态嘴已在纹理中移除，四态 PNG 作为唯一嘴型；程序不再额外绘制白色遮罩。

后续可考虑增加 `mouth.json`，描述资源路径、固定参考框、anchor 和模型适配参数。若模型本身提供 `ParamMouthOpenY`，未来也可以直接驱动原生参数，获得更连续的口型。这些均属于后续适配方向，并非当前已支持的配置接口。

## 音量阈值说明

音量高于阈值时触发口型。数值越低越灵敏，也越容易受到环境噪声影响。

- **默认值：0.018。**
- 一般可以从 **0.01～0.05** 范围尝试。
- 低于 **0.01** 时，更容易被环境噪声触发。
- 高于 **0.1** 时，通常需要较大的输入音量。
- 不同麦克风的输入强度不同，请以实时音量条和实际开合效果为准。

## 技术实现

项目沿用 **Tauri 2、Vue 3、TypeScript、Rust、PixiJS 和 easy-live2d**。

麦克风由前端 `getUserMedia` 获取，通过 **Web Audio API** 的 `AudioContext` 和 `AnalyserNode` 计算实时 RMS 音量，再转换为 0～1 的连续 `mouthOpen`。

张嘴与闭嘴分别采用约 **55ms Attack / 150ms Release** 的指数平滑时间常数，按实际帧间隔插值，并保留短暂停顿保持。四态 PNG 作为基础嘴型，使用单层 transform 表现连续开合，不使用图片 crossfade。

外层负责 Live2D 头部网格跟随，内层负责嘴型切换与局部开合，两层共用固定定位基准。Rust 后端未因口型功能进行额外修改。

## 开发环境

请准备 Node.js、pnpm、Rust，以及 [Tauri 2 对应平台的开发依赖](https://v2.tauri.app/start/prerequisites/)。在项目根目录执行以下命令。

安装依赖：

```shell
pnpm install
```

启动应用：

```shell
pnpm tauri dev
```

Windows 下如遇 Cargo Git 拉取异常，可在当前 PowerShell 会话中尝试：

```powershell
$env:CARGO_NET_GIT_FETCH_WITH_CLI="true"
pnpm tauri dev
```

如果 PowerShell 阻止执行 `pnpm.ps1`，可将命令中的 `pnpm` 替换为 `pnpm.cmd`，无需更改系统执行策略。

打包应用：

```shell
pnpm tauri build
```

开发模式会检查桌面图标，已有图标时跳过生成；正式构建仍保留原有图标生成流程。首次启动或删除 `target/` 后启动会重新编译 Rust，耗时和磁盘占用会增加。

## 测试

目前已执行过 TypeScript、ESLint、Vite build 及口型回归检查，覆盖：

- 三个默认模型切换、独立 profile 和设置恢复。
- 麦克风设备切换、停止采集、迟到授权与资源释放。
- `mouthOpen`、Attack / Release、四态切换和滞回。
- mouth transform 的头部跟随、缩放、旋转、镜像和 resize 换算。
- 无效网格帧、异常跳变保护及事件监听释放。
- 五分钟模拟运行，反复切换音量、模型和窗口尺寸。

可在项目根目录运行：

```shell
pnpm exec tsc --noEmit
pnpm exec eslint src
pnpm run build:vite
node scripts/test-microphone.cjs
node scripts/test-mouth.cjs
node scripts/test-mouth-geometry.cjs
node scripts/test-mouth-frame.cjs
node scripts/test-mouth-runtime.cjs
```

最后一个脚本需要约五分钟。上述前端检查不会执行完整 Rust 编译；Vite build 会生成 `dist/`。

模拟回归不等同于真实设备和画面验收。更换模型、麦克风或显示器后，仍建议在应用中检查讲话 / 静音、窗口缩放、模型切换与麦克风开关效果。

## 已知限制

- PNG 口型目前只正式适配三个内置默认模型，自定义模型需要单独适配。
- 四态 PNG 配合平滑 transform，无法完全达到原生 Live2D 连续嘴部参数的效果，也不属于精准 LipSync。
- 口型依据输入音量判断，不区分人声与环境声音；噪声较大时需要调整阈值。
- 当前麦克风采集由设置页面中的组件管理；设置页面卸载或窗口销毁会释放采集资源。

## 贡献

感谢原项目作者及贡献者。参与前建议阅读 [原项目贡献指南](https://github.com/ayangweb/BongoCat/blob/master/.github/CONTRIBUTING.md)。

- 提交问题前先搜索已有 Issue，避免重复反馈。
- 新功能建议先开 Issue 讨论目标和预期行为，再开始实现。
- Bug 报告请附上复现步骤、模型、系统环境和必要截图。
- 麦克风增强版特有的问题，请提交到本修改版所在仓库；向上游贡献前，先确认问题也适用于原项目。
- 提交 Pull Request 时说明改动目的和验证结果，遵循原项目的 review 流程。

Commit message 使用 Conventional Commits，例如：

```text
feat: add microphone-driven mouth animation
fix: prevent mouth overlay desync
refactor: simplify mouth tracking logic
docs: add microphone mouth documentation
```

## License

本项目基于 BongoCat 修改，保留原项目的 [MIT LICENSE](./LICENSE) 和版权声明：`Copyright (c) 2025 ayangweb`。

原项目地址：[ayangweb/BongoCat](https://github.com/ayangweb/BongoCat)。本修改版不代表原作者或官方发布。
