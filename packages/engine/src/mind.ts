/**
 * Every time the evidence made us change our own advice: what we said, what we say now, and the claims that changed it.
 * It is printed on the week's page and in the public repo. Advice that never changes is advice nobody checks.
 */
export interface MindChange {
  /** YYYY-MM-DD */
  date: string;
  was: string;
  now: string;
  /** the claims behind the change (rulebook.ts) */
  because: string[];
  /** the checks that changed with it, as "section:id" */
  checks: string[];
}

export const MIND: MindChange[] = [
  {
    date: '2026-12-31',
    was: 'Keeping out Google-Extended only stops AI training. You stay in every answer.',
    now: 'It also takes you out of the Gemini app’s answers. Google Search stays as it is.',
    because: ['g-extended-grounding', 'g-extended-not-search'],
    checks: ['read:gemini-app'],
  },
  {
    date: '2026-12-26',
    was: 'Every search worth going for gets a page that answers it in words.',
    now: "Look at Google's first page before you make anything. Where three of the first ten are tools, make one small tool instead.",
    because: ['g-tools-are-content', 'g-rank-by-use', 's-ai-no-tool'],
    checks: [],
  },
  {
    date: '2026-12-25',
    was: 'A section of questions and answers is the simplest way to be quoted by AI.',
    now: "Answer the question in the page's own title and paragraph. A box marked FAQ adds nothing.",
    because: ['s-ai-match', 's-ai-no-boxes'],
    checks: ['read:answers'],
  },
  {
    date: '2026-12-25',
    was: 'Marking up a page helps AI tools quote it.',
    now: 'Markup can show a price, stars or a date in Google. It is no way into AI answers.',
    because: ['s-ai-no-boxes', 'g-ai-no-special-schema'],
    checks: ['read:page-schema'],
  },
  {
    date: '2026-12-25',
    was: 'Keeping out ChatGPT-User or Perplexity-User hides you from their answers.',
    now: 'Those two only come when somebody asks for a page. OAI-SearchBot and PerplexityBot decide.',
    because: ['openai-user-not-search', 'perplexity-user-ignores'],
    checks: ['read:ai-robots'],
  },
  {
    date: '2026-12-23',
    was: 'FAQ and How-to markup earns bigger boxes in Google.',
    now: 'Google stopped showing both.',
    because: ['d-faq-rich', 'd-howto-rich'],
    checks: [],
  },
  {
    date: '2026-12-22',
    was: "Search engines read a page's language from its lang attribute.",
    now: 'Google reads the words. The attribute is there for screen readers.',
    because: ['g-lang-from-words', 'w3c-lang-assistive'],
    checks: ['found:lang'],
  },
];
