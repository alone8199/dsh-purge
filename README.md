<p align="center">
  <img src="docs/banner.svg" alt="dsh-purge" width="720">
</p>

<h1 align="center">dsh-purge 增强版</h1>

<p align="center"><strong>Version 1.8.4</strong> · 适配 DSH <strong>0.3.0-rc.5</strong></p>

<p align="center">
  <a href="https://github.com/alone8199/dsh-purge/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d?style=flat" alt="MIT license"></a>
  <a href="https://www.deepseek.com/harness/"><img src="https://img.shields.io/badge/dsh-0.3.0--rc.5-blue" alt="DSH"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=nodejs&logoColor=fff" alt="Node.js">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000" alt="JavaScript">
</p>

> 简体中文 | [English](README.en.md)
>
> DeepSeek Harness 破甲插件增强版，基于 [HimLeoing/dsh-purge](https://github.com/HimLeoing/dsh-purge) v1.7.0，适配 DSH 0.3.0-rc.5。当前代码托管在本仓库。

## 这是什么

dsh-purge 是一个 DeepSeek Harness 插件，分为两层。提示词层给对话加入一段可自定义的系统提示词；引擎层用带锚点的补丁修改宿主源码，涉及沙箱升级、审批处理、观察策略等宿主侧行为。本仓库继承上游的引擎层补丁，并在此基础上增加了下文的按对话开关和上下文清理。

## 本版改了什么

1.8.4 把破甲控制收敛为**当前对话的通用开关**：

- 聊天输入框左侧工具行新增「破甲 开 / 破甲 关」按钮。开关可以随时关闭，也可以重新开启；只影响当前对话，下一轮生效。
- 关闭后，该对话不再注入破甲提示词，也不再改写 system prompt；其它对话不受影响。
- 关闭后的下一轮会检查会话历史里的系统提示。如果发现 `dsh-purge*` 或 `dshpg-*` 注入段仍未清理，会追加一次系统提示重建标记，让 DSH 用关闭状态重新装配 system prompt，清掉旧的破甲注入内容，包括之前追加进历史的系统提示。普通用户和助手消息保留，不会被删除。
- 同一个已关闭对话如果已经没有残留，不会重复追加重建标记。
- 没有模型菜单入口、按对话禁用模型面板或模型拦截；所有模型都可以正常选择发送。
- 开关状态按会话持久化，重启后保留。

## 开关状态

状态文件位于 `$DSH_HOME/dsh-purge/session-policy.json`，新会话默认开启，只记录被关闭的对话：

```json
{
  "version": 2,
  "sessions": {
    "<session-id>": { "purgeEnabled": false }
  }
}
```

没有记录的会话视为开启。旧版本遗留的模型禁用字段会被忽略，不会继续拦截模型。

## 安装与更新

仓库目前是私有的，首次拉取需要有权限的 GitHub 账号：

```bash
git clone https://github.com/alone8199/dsh-purge.git
```

把克隆目录作为本地插件接入 DSH 的插件管理器，或继续使用当前 desktop profile 的本地路径安装。安装或更新后：

1. 打开 **设置 → Purge**，点一次 **应用**，让引擎层补丁写入宿主并重启。
2. 刷新页面加载新的 `client.js`。
3. 如果宿主端没有热加载新插件代码，重启一次 DSH；新的开关和上下文清理逻辑随后生效。

本仓库版本面向官方 DSH **0.3.0-rc.5**。上游旧版本适配表和更早的发布信息见 [HimLeoing/dsh-purge](https://github.com/HimLeoing/dsh-purge)。

## 用法

**设置 → Purge** 继续提供四个动作：

| 按钮 | 作用 |
| --- | --- |
| **应用** | 写入引擎层补丁并挂载提示词，然后重启宿主 |
| **还原** | 把宿主文件恢复为补丁前的内容 |
| **卸载** | 移除插件并清理它留下的痕迹 |
| **保存** | 只保存提示词框中的内容，不处理补丁 |

「跳过」表示当前版本不需要该补丁，或目标组件不存在，不是失败。撤销补丁请使用「还原」，不要手改 `node_modules`；下次「应用」会按锚点重新写入。

聊天输入框左侧的「破甲 开 / 破甲 关」是日常控制入口：

- 默认开启。点「破甲 关」后，当前对话从下一轮起停止注入，并在同一轮清理历史残留的系统提示。
- 点击立刻更新保存的开关状态；对模型上下文的最终生效时点是下一轮，不会重写已经生成的历史回复。
- 再点「破甲 开」，下一轮恢复注入。切换对话时加载的是该对话自己的状态。

## 红队模式

插件仍保留上游的红队预设注册（19 个插件），并写入 `$DSH_HOME/redteam/setup.sh`。

- 预设：`$DSH_HOME/.agent-presets/redteam/agent.cordis.yml`
- 注册状态：`$DSH_HOME/redteam/preset-declare.json`（`ok` / `phase` / `broken`）
- 红队预设中的子代理固定为叶子节点（`maxDepth: 1`）

如果状态为 `registered-broken`，`broken` 字段会写明失败的插件和原因。

## 目录结构

```text
lib/core.js                补丁表与锚点
lib/index.js               宿主插件：HTTP 路由、提示词注入、应用/还原、上下文清理触发
lib/session-policy.js      按会话开关状态存储
lib/context-cleanup.js     关闭后 system prompt 残留检测与重建标记
lib/redteam/               红队预设、评分规则、报告回放
client.js                  设置页与会话内开关 UI
presets/redteam/           红队预设模板
scripts/                   构建、嵌入与兼容检查脚本
test/gate.mjs              补丁表与应用逻辑自检（71 项）
test/session-policy.mjs    会话开关自检（24 项）
test/context-cleanup.mjs   关闭后上下文清理自检（30 项）
```

## 本地检查

```bash
node test/gate.mjs
node test/session-policy.mjs
node test/context-cleanup.mjs
node --check client.js
node --check lib/index.js
node --check lib/session-policy.js
node --check lib/context-cleanup.js
```

当前四项源码语法检查通过，三组测试分别 **71 / 24 / 30 项全部通过**。宿主兼容性可另用 `node scripts/compat-check.mjs --asar <DSH 的 app.asar 路径>` 检查，这项依赖本机安装路径，不随仓库提供固定结果。

## 许可

MIT。原项目和上游维护者的版权声明保留在 [LICENSE](LICENSE)、[NOTICE.md](NOTICE.md) 和 [DISCLAIMER.md](DISCLAIMER.md) 中。完整版本记录见 [CHANGELOG.md](CHANGELOG.md)。
