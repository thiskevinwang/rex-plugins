# Markdown and Mermaid previews for Rex

Press `⌘⇧P` in Rex and choose an action. Each action opens a split to the right.

| Input | Markdown | Mermaid |
| --- | --- | --- |
| Clipboard | **Markdown from Clipboard** | **Mermaid from Clipboard** |
| File picker | **Markdown from File…** | **Mermaid from File…** |

Markdown supports GitHub-Flavored Markdown, including tables, task lists, and strikethrough. Fenced `mermaid` blocks and standalone diagrams use the same renderer with Mermaid’s `handDrawn` look by default. The Mermaid actions accept either raw Mermaid source or a single `mermaid` fence.

To open a known path from a Rex shell, run either command with the path to your file.

```sh
rex do preview_markdown_file path="docs/Design notes.md"
rex do preview_mermaid_file path="docs/Flow chart.mmd"
```

Relative paths start in the current terminal’s working directory. The preview loads its content locally. Images embedded as data URLs can render in the preview.

## Zoom and shortcuts

Use the diagram’s zoom buttons or pinch on the trackpad with the pointer over the diagram. Scroll within an enlarged diagram to see the parts outside its frame. For keyboard zoom, hover over or focus the diagram. Otherwise, zoom applies to the first visible diagram.

| Key | Action |
| --- | --- |
| `-` | Zoom out |
| `+` (`Shift` + `=`) | Zoom in |
| `q` | Close the preview pane |
| `?` | Toggle the shortcut menu |
| `Esc` | Dismiss the shortcut menu |

## Install

The plugin requires local Rex on macOS, Leaf with browser pane support, and Node.js 22 or later. In this directory, run `npm ci` and `npm run build`. Add the following to the Rex `init.lua` and replace the paths with your absolute paths.

```lua
dofile("/path/to/rex-plugins/preview.lua").setup({
  command = { "/path/to/node", "/path/to/rex-plugins/launch.mjs" },
  leaf = "/path/to/leaf",
})
```

Run `rex config check` and `rex config reload` to enable the actions. To remove the plugin, delete this `dofile` block and reload Rex.
