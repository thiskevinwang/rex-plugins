local M = {}

local TERMINAL = "com.superlogical.terminal"

local formats = {
  { id = "markdown", label = "Markdown", previous_title = "GitHub Markdown - Open previous" },
  { id = "mermaid", label = "Mermaid", previous_title = "Mermaid - Open previous" },
}

local sources = {
  { id = "clipboard", label = "Clipboard" },
  { id = "file", label = "File…", args = { path = "string?" } },
  { id = "previous" },
}

local function terminal_cwd(block_id)
  local process = rex.block.call(TERMINAL, "process", { block_id = block_id })
  local cwd = process and process.foreground and process.foreground.cwd
  if cwd and cwd ~= "" then return cwd end

  local result = rex.block.call(TERMINAL, "pwd", { block_id = block_id })
  local path = result and result.pwd and result.pwd:match("^file://[^/]*(/.*)$")
  if path then
    return (path:gsub("%%(%x%x)", function(hex)
      return string.char(tonumber(hex, 16))
    end))
  end
end

function M.setup(opts)
  assert(type(opts.command) == "table" and #opts.command > 0, "Preview requires a launcher command.")
  assert(type(opts.leaf) == "string" and opts.leaf ~= "", "Preview requires the path to Leaf.")

  local function open_preview(ctx, format, source, path)
    if ctx.server ~= nil then
      error("Preview requires a local Rex session on macOS.", 0)
    end
    if ctx.block_id == nil then
      error("Open a Rex pane before starting a preview.", 0)
    end

    local cwd = terminal_cwd(ctx.block_id)
    local command = {}
    for _, arg in ipairs(opts.command) do command[#command + 1] = arg end
    command[#command + 1] = opts.leaf
    command[#command + 1] = format.id
    command[#command + 1] = source.id
    if path and path ~= "" then
      if not cwd and not path:match("^/") and not path:match("^~/") then
        error("The current pane has no working directory. Use an absolute path.", 0)
      end
      command[#command + 1] = path
    end

    local result, err = rex.session.new_split{
      anchor_id = ctx.block_id,
      direction = "horizontal",
      side = "after",
      focus = true,
      layout = {
        block = {
          flavor = TERMINAL .. ".shell",
          label = format.label .. " Preview",
          options = { shell = "none", command = command, cwd = cwd },
        },
      },
    }
    if err then error("Could not open the preview pane. " .. tostring(err), 0) end
    return result
  end

  for _, format in ipairs(formats) do
    for _, source in ipairs(sources) do
      rex.action{
        name = "preview_" .. format.id .. "_" .. source.id,
        title = source.id == "previous" and format.previous_title or format.label .. " from " .. source.label,
        category = "Preview",
        args = source.args,
        run = function(ctx, args)
          return open_preview(ctx, format, source, args and args.path)
        end,
      }
    end
  end
end

return M
