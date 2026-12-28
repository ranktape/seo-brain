/**
 * Which AI is running this command, from the variables each one sets in its own terminal. Sent with every call, so
 * the owner's dashboard says "Claude Code tested the site" rather than the name of the computer.
 */
export function agentName(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'Claude Code';
  if (env.CURSOR_TRACE_ID || env.CURSOR_AGENT) return 'Cursor';
  if (env.CODEX_SANDBOX || env.CODEX_HOME || env.OPENAI_CODEX) return 'Codex';
  if (env.WINDSURF_SESSION_ID || env.CODEIUM_API_KEY) return 'Windsurf';
  if (env.GEMINI_CLI) return 'Gemini CLI';
  if (env.GITHUB_COPILOT_AGENT) return 'GitHub Copilot';
  if (env.TERM_PROGRAM === 'vscode') return 'VS Code';
  return null;
}
