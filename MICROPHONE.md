# 四态常驻 PNG 嘴巴

本目录为 BongoCat-mic 修改副本；不修改源项目或 Rust。

## 当前行为

嘴巴显示层始终挂载，整层 opacity 固定为 1。mouth_closed.png 始终作为底层，静音、麦克风关闭或通信超时均平滑回到该闭嘴图，不再隐藏 overlay 或切回原模型嘴。small / mid / large 按原有音量阈值和缓动叠加；四张 PNG 本身的覆盖区域负责遮盖原嘴线，没有程序生成的白色遮罩或 SVG。

设置页的叠加模式固定为开启。实时音量、阈值、90ms 停顿保持、55ms/110ms 缓动、网格跟随、窗口缩放、镜像与位置/宽度设置保留。麦克风采集代码未修改。

## 固定素材基准

src/assets/mouth 下使用 mouth_closed.png、mouth_small.png、mouth_mid.png、mouth_large.png，四张均为 612×354。源目录的小嘴仍叫 mouth_samll.png，项目中的 mouth_small.png 是其原样复制，源文件不变。

四张共同使用固定参考框 (267,135,67,59)，anchor 为原画布坐标 (300.5,164.5)，即参考框中心。参考框在代码中固定，不按当前嘴型扫描 alpha、不重新计算中心、不分别裁剪图片。定位和头部网格绑定只因模型或位置设置变化而重建，不受嘴型切换影响。

嘴巴宽度表示固定参考框的宽度，高度保持 59/67 比例。嘴巴层 absolute + contain:strict + overflow:clip，不参与 Canvas 布局。stage.css 仅限制猫咪窗口的滚动，不影响设置页。

## 运行与验证

在本目录运行 pnpm tauri dev。应用显示后即应显示闭嘴 PNG；开启麦克风后轻声/正常/大声说话检查三档，停止说话检查平滑回到同一位置的闭嘴 PNG。关闭麦克风时闭嘴层应保持，调整原有滑块可校准位置。

TypeScript、四个修改 TS/Vue 文件 ESLint、前端构建、test-mouth.cjs 与 test-microphone.cjs 均通过。浏览器独立测试页确认闭嘴→大嘴→闭嘴过程中整层 opacity 恒为 1，四张图与定位框坐标完全一致，页面无滚动条。该页不调用 Rust 或真实麦克风，Tauri 最终观感需要在实际应用验收。

可复现测试：node scripts/test-mouth.cjs；node scripts/test-microphone.cjs。启动 Vite 后可打开 /scripts/mouth-layout-check.html 检查四态、镜像、边缘裁剪。
