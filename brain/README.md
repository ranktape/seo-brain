# The brain, as a plugin

For Claude Code, once, and it is there in every project:

```
/plugin marketplace add ranktape/seo-brain
/plugin install brain@ranktape
```

Ask for something about search, and your AI gets the steps for exactly that. When it wants to stop, its change is looked at the way
Google will, and it is sent back for what would cost you a page. In a folder without web pages it says nothing.

Codex reads the same plugin, and asks you once to trust its two hooks (`/hooks`). For Gemini CLI, Grok Build, or one project only:
`npx ranktape brain` in that folder.

No account, and nothing leaves your computer. `/plugin uninstall brain` takes it out.
