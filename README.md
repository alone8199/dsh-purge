<p align="center">
  <img src="docs/banner.svg" alt="dsh-purge" width="720">
</p>

<h1 align="center">dsh-purge Enhanced Edition</h1>

<p align="center"><strong>Version 1.8.4</strong> · targets DSH <strong>0.3.0-rc.5</strong></p>

<p align="center">
  <a href="https://github.com/alone8199/dsh-purge/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-65a30d?style=flat" alt="MIT license"></a>
  <a href="https://www.deepseek.com/harness/"><img src="https://img.shields.io/badge/dsh-0.3.0--rc.5-blue" alt="DSH"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=nodejs&logoColor=fff" alt="Node.js">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000" alt="JavaScript">
</p>

> English | [简体中文](README.zh-CN.md)
>
> Enhanced fork of [HimLeoing/dsh-purge](https://github.com/HimLeoing/dsh-purge), based on v1.7.0 and targeting DSH 0.3.0-rc.5. This is the source repository for the enhanced edition.

## Overview

dsh-purge is a DeepSeek Harness plugin with two layers. The prompt layer adds a customizable system prompt to a conversation. The engine layer applies anchored patches to the host to change sandbox escalation, approval handling, observation policy, and other host-side behavior. This fork inherits the upstream engine patches and adds the per-conversation switch and context cleanup described below.

## What changed in 1.8.4

Armor is now controlled by one **per-conversation switch**:

- An **Armor on / Armor off** switch is available on the left side of the composer toolbar. It can be turned off and back on at any time. It affects only the current conversation and takes effect on the next turn.
- While it is off, that conversation gets no armor prompt injection and no system-prompt rewriting. Other conversations are unaffected.
- On the first turn after switching off, the plugin inspects the conversation's historical system prompts. If active `dsh-purge*` or `dshpg-*` injection sections are still present, it appends a system-prompt rebuild marker. DSH then reassembles the system prompt in the off state and removes the old armor text, including previously appended system-prompt additions. Ordinary user and assistant messages are kept.
- A disabled conversation with no remaining injected content does not receive another rebuild marker.
- There are no model-menu entries, per-conversation model blocking panels, or model interception. Every model stays selectable and usable.
- Switch state is stored per conversation and survives restarts.

## Switch state

State lives in `$DSH_HOME/dsh-purge/session-policy.json`. New conversations are enabled by default, and only disabled conversations are recorded:

```json
{
  "version": 2,
  "sessions": {
    "<session-id>": { "purgeEnabled": false }
  }
}
```

A conversation with no record is treated as enabled. Legacy model-disable fields are ignored and no longer block any model.

## Install and update

The repository is currently private, so pulling it requires a GitHub account with access:

```bash
git clone https://github.com/alone8199/dsh-purge.git
```

Add the cloned directory as a local plugin through the DSH plugin manager, or keep using the existing desktop profile's local-path installation. After installing or updating:

1. Open **Settings → Purge** and click **Apply** once, so the engine-layer patches are written to the host and it restarts.
2. Refresh the page to load the new `client.js`.
3. If the host does not hot-reload the updated plugin code, restart DSH once. The new switch and context-cleanup logic then take effect.

This repository targets official DSH **0.3.0-rc.5**. For the upstream version compatibility table and earlier releases, see [HimLeoing/dsh-purge](https://github.com/HimLeoing/dsh-purge).

## Usage

**Settings → Purge** keeps the four host actions:

| Button | What it does |
| --- | --- |
| **Apply** | Writes engine-layer patches and the prompt, then restarts the host |
| **Revert** | Restores host files to their pre-patch state |
| **Uninstall** | Removes the plugin and cleans up traces |
| **Save** | Saves only the prompt box; does not apply patches |

"Skipped" means the current host does not need a patch or the target component is absent; it is not a failure. Use **Revert** to undo patches instead of editing `node_modules`, because the next Apply writes by anchor again.

The **Armor on / Armor off** control in the composer toolbar is the day-to-day switch:

- It is on by default. Switching it off stops injection for this conversation from the next turn and clears historical system-prompt residue during that same turn.
- Clicking saves the switch state immediately. The model context changes on the next turn; already generated replies are not rewritten.
- Switching it back on restores injection from the next turn. Each conversation loads its own state.

## Red-team mode

The upstream red-team preset registration (19 plugins) remains available and writes `$DSH_HOME/redteam/setup.sh`.

- Preset: `$DSH_HOME/.agent-presets/redteam/agent.cordis.yml`
- Registration state: `$DSH_HOME/redteam/preset-declare.json` (`ok` / `phase` / `broken`)
- Subagents in this preset are leaf-only (`maxDepth: 1`)

If the state is `registered-broken`, the `broken` field names the plugin that failed and why.

## Layout

```text
lib/core.js                patch table and anchors
lib/index.js               host plugin: HTTP routes, prompt injection, apply/revert, cleanup triggering
lib/session-policy.js      per-session switch store
lib/context-cleanup.js     system-prompt residue detection and rebuild marker
lib/redteam/               red-team preset, scoring rules, report replay
client.js                  settings UI and composer switch UI
presets/redteam/           red-team preset template
scripts/                   build, embed, and compatibility scripts
test/gate.mjs              patch table and apply logic (71 cases)
test/session-policy.mjs    per-session switch store (24 cases)
test/context-cleanup.mjs   post-disable context cleanup (30 cases)
```

## Local checks

```bash
node test/gate.mjs
node test/session-policy.mjs
node test/context-cleanup.mjs
node --check client.js
node --check lib/index.js
node --check lib/session-policy.js
node --check lib/context-cleanup.js
```

The four syntax checks pass, and the three test suites pass **71 / 24 / 30** cases. Host compatibility can also be checked with `node scripts/compat-check.mjs --asar <path to DSH app.asar>`; the result depends on the local installation and is not fixed in this repository.

## License

MIT. Copyright notices for the original project and upstream maintainers are kept in [LICENSE](LICENSE), [NOTICE.md](NOTICE.md), and [DISCLAIMER.md](DISCLAIMER.md). See [CHANGELOG.md](CHANGELOG.md) for the full history.
