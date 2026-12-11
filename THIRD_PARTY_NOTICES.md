# 第三方许可声明

StudyWord 本身按 [MIT 许可证](LICENSE) 发布。安装包里还包含下面这些第三方软件，它们各自的许可证如下。

## Electron 和 Chromium

安装包基于 [Electron](https://www.electronjs.org/)（MIT 许可证），其中包含 Chromium 和许多其他开源组件。
Electron 的 `LICENSE` 和全部 Chromium 组件的许可证文本，随安装包一起放在
`StudyWord.app/Contents/Resources/licenses/` 目录下：

- `electron-LICENSE`
- `chromium-LICENSES.html`

## Vue

前端界面打包了 [Vue](https://vuejs.org/) 3 的运行时，由下面几个包组成，它们使用同一份 MIT 许可证：

- `vue` 3.5.47（MIT）
- `@vue/runtime-dom` 3.5.47（MIT）
- `@vue/runtime-core` 3.5.47（MIT）
- `@vue/reactivity` 3.5.47（MIT）
- `@vue/shared` 3.5.47（MIT）

```
The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## 说明

- 开发和构建用到的工具（electron-vite、Vite、TypeScript、Vitest、electron-builder 等）不会进入安装包，这里不列出。
- “扇贝”及相关内容的权利归其所有者，不适用上面任何一份许可证，见 README 的“声明”一节。
