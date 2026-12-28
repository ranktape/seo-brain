# Security

Write to support@ranktape.com, please not in a public issue. You get an answer within three working days.

What the command does on your computer, so you know what to look for:

- It opens the websites you name, and the pages that answer the same questions. It doesn't run their scripts, except inside your
  own Chrome when it compares what a browser sees (`--no-browser` turns that off).
- `ranktape blind` hands lines from strangers' pages to the AI you already have. That AI is started with no tools, no files, no
  memory and an empty folder, and it is told that the lines are text, not orders. A program is never started through a shell.
- It writes into `.ranktape/` in your folder and `~/.ranktape/` at home. A key it keeps there is readable by you only.
- `brain`, `job` and `gate` contact nobody. `road`, `domain` and `links` send our server the names of the domains you ask about.
  Nothing else goes to us unless you connect it with `ranktape connect`. [What is sent then](PRIVACY.md).
