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

## FSRS（本地词库模式的复习调度）

本地词库模式用 [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 计算 FSRS 算法的复习间隔，它依赖
`@open-spaced-repetition/srs-kit`。这是安装包目前唯一的运行时第三方依赖（在此之前是 0），两者都只做本地计算，
不联网、不读写文件。

- `ts-fsrs` 6.0.1（MIT）
- `@open-spaced-repetition/srs-kit` 1.0.1（BSD-3-Clause）

```
MIT License

Copyright (c) 2026 Open Spaced Repetition

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

```
BSD 3-Clause License

Copyright (c) 2026, Open Spaced Repetition contributors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## ECDICT（内置词表的数据来源）

“本地词库”里“词书市场”的六本内置词表（四级、六级、考研、雅思、托福、GRE）的单词和分类标签，
提取自 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT 许可证）。只取了它的 `word` 和 `tag`
两列，不包含 ECDICT 自己的中文释义、音标、例句——这些内容仍由应用已有的在线查词（有道词典网页端
接口，非官方）按需在本机补全，不随安装包分发 ECDICT 的词典内容本身。提取脚本是
`scripts/generate-builtin-wordlists.py`，生成结果提交在 `src/main/local/builtin-wordlists.json`，
随安装包一起分发。

```
MIT License

Copyright (c) 2025 Linwei

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 说明

- 开发和构建用到的工具（electron-vite、Vite、TypeScript、Vitest、electron-builder 等）不会进入安装包，这里不列出。
- “扇贝”及相关内容的权利归其所有者，不适用上面任何一份许可证，见 README 的“声明”一节。
