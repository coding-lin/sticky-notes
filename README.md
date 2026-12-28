# 便签墙 / Sticky Notes

A sticky-note wall in the DeepSeek Harness (DSH) left sidebar: click the note icon, write an idea, pick a color, and it saves automatically. The agent reads and writes the same wall through four `note_*` tools.

DeepSeek Harness 左侧栏里的便签墙：点击便签图标随手记录灵感、挑选颜色，内容自动保存；智能体也能通过 `note_*` 工具读写同一面便签墙。

![icon](icon.svg)

## Install / 安装

Requires DeepSeek Harness **0.4.0-rc.1** or another 0.4.x release (tested on 0.4.0-rc.1). 需要 DeepSeek Harness **0.4.0-rc.1**（或同系列 0.4.x 版本，已在 0.4.0-rc.1 上验证）。

**Desktop / 桌面端**

1. Open **Plugins → Install** (插件 → 安装).
2. Paste the repository address and confirm: `https://github.com/coding-lin/sticky-notes`
3. After installation, turn on **便签墙 / Sticky Notes** in the installed list.

**CLI / 命令行**

```sh
dsh plugin --profile web add -w github:coding-lin/sticky-notes
# or
dsh plugin --profile web add -w https://github.com/coding-lin/sticky-notes
```

Pin a specific commit for reproducible installs and updates:

```sh
dsh plugin --profile web add -w github:coding-lin/sticky-notes#<40-char-commit>
```

## Features / 功能

- **Sidebar entry** — appears with the other global panels; the icon opens the wall in the main column.
- **Notes** — create, edit inline, recolor (five tints), pin, search, and delete (two clicks).
- **Agent tools** — `note_list` (ids, colors, pinned flags, one-line excerpts, optional text/color filter), `note_read` (full text), `note_write` (create, or change text, color, or pin by id), `note_delete`. They go through the same Host service, so a note the agent writes shows up on the wall.
- **Pinned notes ride the prompt** — pin a note from its card (or with `note_write`) and its text is injected into the system prompt of every request, after the guidelines and before the deployment persona suffix. At most five pinned notes are injected, each flattened to one line, with a 120-character cap per note and a 480-character total budget — typically a few dozen tokens, never more than a few hundred. Unpinning removes it from the next request.
- **Storage** — the panel calls `stickyNotes/snapshot` and `stickyNotes/save` over the connection carrier; the Host writes `$DSH_HOME/sticky-notes/notes.json` with a temporary file plus rename. The browser keeps a backup at localStorage key `dsh.sticky-notes.backup.v1`, and the wall adopts that backup when the Host file is empty.
- **Concurrent writes** — the panel sends the document time it last read, so a save built from an older reading keeps notes the agent appended in between. The wall re-reads the Host file every 15 seconds while it is open, and when the window regains focus, unless it has unsaved edits.
- **Diagnostics** — a failed read or write shows a red banner with the Host's failure code and a retry. The last failure also lands in localStorage under `dsh.sticky-notes.last-failure.v1`.
- **Locales** — Chinese and English copy, following the active DSH locale.

## Package layout / 包结构

| File | Purpose |
| --- | --- |
| `index.js` | Host half: durable storage under `$DSH_HOME/sticky-notes/notes.json`, the `stickyNotes` Remote contract, and the `note_*` tools. |
| `client.js` | Client half: sidebar entry and the note wall panel. |
| `cordis.patch.yml` | Bundle patch that mounts the `sticky-notes` plugin. |
| `locale/*.json` | Chinese and English display metadata. |
| `icon.svg` | Plugin icon. |

## Uninstall / 卸载

Use **Settings → Plugins** (设置 → 插件) to turn off or remove the **便签墙 / Sticky Notes** bundle, or run:

```sh
dsh plugin --profile web remove -w dsh-plugin-sticky-notes
```

The note file stays in place; delete `$DSH_HOME/sticky-notes/notes.json` manually to discard the notes.

## License

[MIT](LICENSE)
