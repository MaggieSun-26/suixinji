# 随心记

边看 AI 对话，边勾选、批注，再整理成稿或存进笔记。

直接在 ChatGPT（Codex）、Claude、WorkBuddy 里打开，不用切到别的软件。所有内容只存在你自己的电脑上。

- **勾**：AI 的回复会拆成一段一段，想留的点一下。选中半句，也可以只摘半句。
- **批注**：每条摘录下面都能写自己的想法。
- **连起来**：几个对话的摘录可以放在一起，整理成一篇稿子。可以一字不动只排顺序，也可以精简成能直接发出去的版本。
- **带走**：复制到飞书或文档，存成 Markdown，或者直接存进 Obsidian。

## 安装

目前支持 Mac（macOS 13 以上，苹果芯片和 Intel 都行）。

打开“终端”，粘贴这一行，回车：

```bash
curl -fsSL https://raw.githubusercontent.com/MaggieSun-26/suixinji/main/install.sh | sh
```

它会自动找到你电脑上的 ChatGPT、Claude、WorkBuddy，逐个接好。装完按提示把软件退出（⌘Q）再打开一次。

**不想用终端**：把下面这句话发给 Codex、Claude Code 或 WorkBuddy，让它替你装。

> 帮我安装 https://github.com/MaggieSun-26/suixinji ，按里面的 README 运行 install.sh

**以后更新**：把安装命令再运行一次。已经摘录的内容不会动。

## 怎么打开

| 软件 | 打开方式 |
| --- | --- |
| ChatGPT / Codex 桌面版 | 点右边栏的“＋”，选“随心记” |
| Claude Code | 输入 `/ji`，或者说“打开随心记” |
| Claude 桌面版的聊天 | 说“打开随心记” |
| WorkBuddy | 说“打开随心记” |
| 网页版 ChatGPT、Claude | 装下面的 Chrome 插件，点插件图标打开侧边栏。网页里能直接勾，侧边栏会跟着网页滚动 |
| 其他软件 | 在浏览器里打开 http://localhost:7777 |

面板会自动对准当前这个对话。

## 云端的普通聊天

Codex、Claude Code、WorkBuddy 的对话存在你电脑上，打开面板就能看到全部内容。

ChatGPT 和 Claude 的普通聊天只存在云端，有两种办法：

1. **复制**：点回复下面的“复制”，回到面板按 ⌘V，会自动拆好段落。不需要任何权限。
2. **自动读**：在面板里点“打开权限”，在系统设置里把“随心记”打开。以后左边聊到哪，面板就跟到哪。

## Chrome 插件

1. 在 Chrome 打开 `chrome://extensions`，打开右上角的“开发者模式”。
2. 点左上角“加载未打包的扩展程序”。
3. 按 ⌘⇧G，粘贴 `~/Library/Application Support/随心记/插件/web-extension`，选中这个文件夹。

## 只装到某一个软件里

不想运行安装命令，也可以在软件里把这个仓库添加成插件市场。这样装没有后台助手，读云端聊天要靠复制；需要时在面板里点一下就能补装。

- **ChatGPT / Codex**：`codex plugin marketplace add MaggieSun-26/suixinji`，再 `codex plugin add suixinji@suixinji`
- **Claude Code**：`/plugin marketplace add MaggieSun-26/suixinji`，再 `/plugin install suixinji@suixinji`
- **其他支持 MCP 的软件**：先运行安装命令，再在 MCP 配置里加上：

```json
{
  "mcpServers": {
    "suixinji": {
      "command": "/bin/sh",
      "args": ["/Users/你的用户名/Library/Application Support/随心记/插件/plugin/server/start.sh"]
    }
  }
}
```

## 隐私

- 摘录、批注、稿子都存在 `~/Library/Application Support/随心记/`，不上传，没有统计。
- 面板开着“跟着左边”时，左边对话的文字会在本机存一份，用来显示和跳回原文。
- 只有点“整理成稿”时，勾选的内容才会交给你自己登录的 Codex 或 Claude 去整理。
- “辅助功能”权限只用来读 ChatGPT 和 Claude 的窗口。不开也能用。
- 后台助手没有苹果的付费开发者签名，源代码在 `src/mac/`，可以用 `build.sh` 自己编译。

## 卸载

```bash
sh ~/"Library/Application Support/随心记/插件/uninstall.sh"
```

摘录和稿子会留着。

## 出了问题

- **ChatGPT 的“＋”里没有“随心记”**：先用 ⌘Q 完全退出再打开；还没有，就把 ChatGPT 更新到最新版，再运行一次安装命令。用公司账号的话，可能是管理员关掉了插件。
- **提示缺“命令行开发者工具”**：这是苹果官方的小工具，在弹出的窗口里点“安装”，装完再运行一次安装命令。
- **其他情况**：把 `~/Library/Application Support/随心记/侧边栏.log` 附在 issue 里。里面只有动作和时间，没有对话内容。

## 给 AI 助手

用户让你安装时，运行 `install.sh`，把最后的“接下来”原样告诉用户。脚本只写 `~/Library/Application Support/随心记`、`~/Applications/随心记.app`、一个 LaunchAgent，以及各软件自己的插件配置。不要替用户开系统权限。

## 许可

MIT
