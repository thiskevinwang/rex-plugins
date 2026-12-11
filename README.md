# Markdown and Mermaid previews for Rex

Press `⌘⇧P` in Rex and choose an action. For a file preview, type to filter matching files in the current terminal’s working directory or enter a path directly. Press Return to open the split.

| Input | Markdown | Mermaid |
| --- | --- | --- |
| Clipboard | **Markdown from Clipboard** | **Mermaid from Clipboard** |
| File path | **Markdown from File…** | **Mermaid from File…** |
| Previous preview | **GitHub Markdown - Open previous** | **Mermaid - Open previous** |

[@pierre/words](https://diffs.com/words) renders GitHub-Flavored Markdown, including tables, task lists, strikethrough, and footnotes. [Pele](https://pele.run/) renders both fenced `mermaid` blocks and standalone diagrams. State diagrams have fallback styles for `blue`, `teal`, `yellow`, `pink`, and `bugPath`. `classDef` and `style` declarations in the source take precedence.

To open a known path from a Rex shell, run either command with the path to your file.

```sh
rex do preview_markdown_file path="docs/Design notes.md"
rex do preview_mermaid_file path="docs/Flow chart.mmd"
```

Relative paths start in the current terminal’s working directory. Absolute paths start with `/`. The preview renders its content locally.

The picker lists up to 2,000 matching files from the working directory and its subdirectories. It searches up to 256 directories and skips hidden folders, symlinked folders, and `node_modules`. You can enter paths to files outside the list.

**Open previous** reopens a snapshot of the last preview for that format, including text opened from the clipboard or a file. The plugin keeps one snapshot per format in `~/.local/state/rex/preview`, or under `$XDG_STATE_HOME/rex/preview` if configured.

## Zoom and shortcuts

Standalone diagrams use the available pane space between the file bar and shortcut footer. Use the zoom buttons, pinch on the diagram, or hold `⌘` and scroll in the preview. Drag to pan an enlarged diagram. Hover over or focus a diagram to select it for keyboard zoom. Otherwise, zoom applies to the first visible diagram.

| Key | Action |
| --- | --- |
| `-` | Zoom out |
| `+` (`Shift` + `=`) or `=` | Zoom in |
| `0` | Fit the focused diagram to its frame |
| Arrow keys | Pan the focused diagram |
| `q` | Close the preview pane |
| `?` | Toggle the shortcut menu |
| `Esc` | Dismiss the shortcut menu or reset the focused diagram |

## Install

The plugin requires local Rex on macOS, Leaf with browser pane support, Node.js 22 or later, npm, and [Task](https://taskfile.dev/). Run this command from the checkout you want Rex to use.

```sh
task rex:install
```

The task builds the preview, registers its actions in Rex's `init.lua`, and reloads the configuration. Run it again to rebuild and reload. To uninstall, remove the line that loads `preview.lua` and run `rex config reload`.
