# Rex plugins

Press `⌘⇧P` in Rex and choose an action. For a file preview, type to filter matching files in the current terminal’s working directory or enter a path directly. Press Return to open the split.

## Pull requests

Choose **Pull Requests** to browse open PRs for the repository in your current terminal. To open a specific repository from a Rex shell, pass its name.

```sh
rex do pull_requests repo=cli/cli
```

Press `/` to edit the search. Use `Tab` and `Shift` + `Tab` to move between fields and `Enter` to run it. The repository can be `OWNER/REPO` or `HOST/OWNER/REPO`. Leave it blank to use the current checkout.

| To find | Set |
| --- | --- |
| Your PRs | **Authors** `@me` |
| PRs by anyone on a team | **Authors** `alice,bob,carol` |
| PRs by Dependabot | **GitHub App** `dependabot` |
| A particular head branch | **Head branch** `fix-typo` |
| PRs with both labels | **Labels** `bug,priority 1` |
| PRs with passing checks that still need review | **GitHub search** `status:success review:required` |
| The merged PR for a commit | **GitHub search** with its SHA and **State** `merged` |

Multi-author searches show up to 30 combined results, newest by creation date first. The other searches use the order returned by `gh pr list`. [GitHub CLI search reference](https://cli.github.com/manual/gh_pr_list)

Press `s` to save the current search by name and `p` to reopen it. To update a preset, run it, edit the filters, and save with the same name. Use `d` in the preset list to delete a preset. Presets are stored under `$XDG_CONFIG_HOME/rex/pull-requests/presets`, which defaults to `~/.config/rex/pull-requests/presets`.

Use `↑` and `↓` to select a PR, `Enter` to read its details, `o` to open it on GitHub, `r` to refresh, `?` for help, and `q` to close the pane.

## Markdown and Mermaid previews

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

To install only **Pull Requests**, use local Rex, Node.js 22 or later, [Task](https://taskfile.dev/), and an authenticated [GitHub CLI](https://cli.github.com/). Run from the checkout you want Rex to use.

```sh
task rex:install:prs
```

To install both plugins, also install Leaf with browser pane support and npm, then run the combined task on macOS.

```sh
task rex:install
```

The combined task builds the preview. Both tasks register their actions in Rex's `init.lua` and reload the configuration. To uninstall a plugin, remove the line that loads `pull-requests.lua` or `preview.lua` and run `rex config reload`.
