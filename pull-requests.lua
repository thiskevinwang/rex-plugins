local M = {}

local TERMINAL = "com.superlogical.terminal"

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
  assert(type(opts.command) == "table" and #opts.command > 0, "Pull Requests requires a launcher command.")

  rex.action{
    name = "pull_requests",
    title = "Pull Requests",
    category = "GitHub",
    args = { repo = "string?" },
    run = function(ctx, args)
      if ctx.server ~= nil then
        error("Open Pull Requests on the Rex server where it was installed.", 0)
      end
      if ctx.block_id == nil then
        error("Open a Rex pane before starting Pull Requests.", 0)
      end

      local command = {}
      for _, arg in ipairs(opts.command) do command[#command + 1] = arg end
      if args and args.repo and args.repo ~= "" then command[#command + 1] = args.repo end

      local result, err = rex.session.new_split{
        anchor_id = ctx.block_id,
        direction = "horizontal",
        side = "after",
        focus = true,
        layout = {
          block = {
            flavor = TERMINAL .. ".shell",
            label = "Pull Requests",
            options = { command = command, cwd = terminal_cwd(ctx.block_id) },
          },
        },
      }
      if err then error("Could not open the Pull Requests pane. " .. tostring(err), 0) end
      return result
    end,
  }
end

return M
