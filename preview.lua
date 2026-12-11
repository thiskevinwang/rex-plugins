local M = {}

local TERMINAL = "com.superlogical.terminal"
local MAX_FILE_CHOICES = 2000
local MAX_DIRECTORIES = 256

local formats = {
  {
    id = "markdown", label = "Markdown", previous_title = "GitHub Markdown - Open previous",
    extensions = { md = true, markdown = true, mdown = true, mkd = true },
  },
  {
    id = "mermaid", label = "Mermaid", previous_title = "Mermaid - Open previous",
    extensions = { mmd = true, mermaid = true },
  },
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

local function file_choices(block_id, cwd, extensions)
  local choices = {}
  if not cwd then return choices end

  local directories = { "" }
  local index = 1
  while index <= #directories and #choices < MAX_FILE_CHOICES do
    local directory = directories[index]
    index = index + 1
    local result = rex.block.call(TERMINAL, "list_dir", {
      block_id = block_id,
      path = cwd .. "/" .. directory,
      files = true,
    })
    if result and result.status == "ok" then
      for _, entry in ipairs(result.entries or {}) do
        local name = entry.name
        local path = directory .. name
        if entry.file then
          local extension = name:lower():match("%.([^.]+)$")
          if extensions[extension] then
            choices[#choices + 1] = path
            if #choices == MAX_FILE_CHOICES then break end
          end
        elseif #directories < MAX_DIRECTORIES and not entry.symlink
            and name:sub(1, 1) ~= "." and name ~= "node_modules" then
          directories[#directories + 1] = path .. "/"
        end
      end
    end
  end
  table.sort(choices)
  return choices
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
    if source.id == "file" and path == nil then
      local items = file_choices(ctx.block_id, cwd, format.extensions)
      local prompt = { title = format.label .. " file path", confirm = "Preview" }
      local reason
      if #items > 0 then
        prompt.placeholder = "Filter files or enter a path"
        prompt.items = items
        prompt.allow_other = true
        path, reason = rex.ui.pick(prompt)
        if type(path) == "table" then path = path.text end
      else
        prompt.placeholder = "Relative or absolute path"
        path, reason = rex.ui.input(prompt)
      end
      if path == nil then
        if reason == "cancelled" then return end
        error("Could not prompt for a file path. Try again or provide a path directly.", 0)
      end
    end
    if source.id == "file" and path == "" then
      error("Enter a file path.", 0)
    end

    local command = {}
    for _, arg in ipairs(opts.command) do command[#command + 1] = arg end
    command[#command + 1] = opts.leaf
    command[#command + 1] = format.id
    command[#command + 1] = source.id
    if source.id == "file" then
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
