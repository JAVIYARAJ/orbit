# Orbit MCP (local, personal)

Lets Claude Code read and change your Orbit tasks and notes. Runs on your Mac only.

## Setup (once)

1. Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `../.env`.
2. Sign in, from the `orbit_web` folder:
   - email and password: `node mcp/login.mjs`
   - Google account: add `http://localhost:8765/callback` under Supabase →
     Authentication → URL Configuration → Redirect URLs, then `node mcp/login.mjs --google`
3. Register it for all your projects:

       claude mcp add --scope user orbit -- node <full path to orbit_web>/mcp/index.mjs

The session is saved in `~/.orbit-mcp/session.json` (readable only by you).
Delete that file to sign out.

## Use it from another project

Add a line to that project's `CLAUDE.md`:

    This repo is the Orbit project "<project name>". Use the orbit MCP for its tasks.

Then ask, for example: "show my open tasks", "start on ABC-12",
"move it to Review, comment what changed and log 90 minutes".

## Tools

- Tasks: list_tasks, get_task, create_task, update_task, add_comment, log_time
- Projects: list_projects, create_project, update_project
- Timer: get_timer, start_timer, pause_timer, resume_timer, stop_timer
- Notes: list_notes, get_note, create_note, update_note
- Calendar: list_calendar, create_event, update_event (no new repeating events)
- Learning: list_learning, create_learning, update_learning
- Email templates: list_email_templates, get_email_template,
  create_email_template, update_email_template (nothing is sent)

Stop a timer started here from here too: the web app shows it as paused after a
reload and would not count the running time.

There are no delete tools and no Vault access.
Set `ORBIT_WORKSPACE` to a workspace name to override your active workspace.
