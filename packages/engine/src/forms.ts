import { NodeType, parse, type HTMLElement } from 'node-html-parser';
import { calm } from './calm';

/**
 * Forms that put what people type in the page's address.
 *
 * A form that is in the page's HTML can be used before its script has arrived: on a slow phone, or when the script never
 * comes. The browser then sends it by itself, and without method="post" it sends it the old way: it opens the page again
 * with every named field in its address, "?email=…&password=…". From there it is in the browser's history, in the host's
 * logs, and in front of every script on the page. A security advisory for Nuxt UI describes the same fault
 * (GHSA-gj2h-2fpw-fhv9, July 2026), and on 24 Dec 2026 our own waitlist had it.
 *
 * Only what the HTML standard says would really happen counts, so a form that can't leak is never accused. Put to a real
 * browser whose scripts never arrive, on saved copies of sign-in pages: site/research/forms/prove.ts.
 */
export type TypedKind = 'password' | 'email' | 'phone';
export interface OpenForm {
  /** the most private thing in it */
  what: TypedKind;
  /** the names that would show in the address, the most private first: "password", "email" */
  fields: string[];
}

const RANK: Record<TypedKind, number> = { password: 0, email: 1, phone: 2 };
const attr = (el: HTMLElement, name: string): string => (el.getAttribute(name) ?? '').trim();
const has = (el: HTMLElement, name: string): boolean => el.hasAttribute(name);
const tagOf = (el: HTMLElement): string => (el.rawTagName ?? '').toLowerCase();

/** The fields Enter can send without a button, one alone; two of them block it (HTML, "implicit submission"). */
const TYPED = new Set(['', 'text', 'search', 'url', 'tel', 'email', 'password', 'date', 'month', 'week', 'time', 'datetime-local', 'number']);

function kindOf(field: HTMLElement): TypedKind | null {
  const type = attr(field, 'type').toLowerCase();
  if (type === 'password') return 'password';
  if (type === 'email') return 'email';
  if (type === 'tel') return 'phone';
  // A plain text field that says itself what goes in it.
  if (type && type !== 'text') return null;
  const says = `${attr(field, 'autocomplete')} ${attr(field, 'name')}`.toLowerCase();
  if (/(^|\s)(current-password|new-password)(\s|$)/.test(says)) return 'password';
  return /(^|\s)e-?mail(\s|$)/.test(says) ? 'email' : null;
}

interface Part {
  el: HTMLElement;
  tag: 'input' | 'button';
  /** switched off, by itself or by the group around it */
  off: boolean;
}

/** Code for a form's press, written in the page itself: it is there as early as the form, so the press is taken. */
const TAKEN = /addEventListener\(\s*['"`]submit|\.onsubmit\s*=|\.on\(\s*['"`]submit|\.submit\(\s*(?:function|\()/;

/** Every form with what belongs to it, in one walk over the page (a page can be millions of letters long). */
function formsOf(root: HTMLElement): { forms: Array<{ form: HTMLElement; parts: Part[] }>; taken: boolean } {
  let taken = false;
  const parts = new Map<HTMLElement, Part[]>();
  const named = new Map<string, HTMLElement>();
  const elsewhere: Array<{ id: string; part: Part }> = [];
  const left: Array<{ el: HTMLElement; form: HTMLElement | null; off: boolean }> = [{ el: root, form: null, off: false }];
  while (left.length) {
    const { el, form, off } = left.pop()!;
    const tag = tagOf(el);
    if (tag === 'template') continue; // its insides aren't on the page
    if (tag === 'script') {
      taken ||= !has(el, 'src') && TAKEN.test(el.rawText);
      continue;
    }
    let around = form;
    // A form inside a form isn't one: the browser drops the inner tag.
    if (tag === 'form' && !form) {
      around = el;
      parts.set(el, []);
      const id = attr(el, 'id');
      if (id && !named.has(id)) named.set(id, el);
    }
    if (tag === 'input' || tag === 'button') {
      const part: Part = { el, tag, off: off || has(el, 'disabled') };
      // A field belongs to the form around it, unless it names another.
      if (has(el, 'form')) elsewhere.push({ id: attr(el, 'form'), part });
      else if (form) parts.get(form)!.push(part);
    }
    const within = off || (tag === 'fieldset' && has(el, 'disabled'));
    for (let i = el.childNodes.length - 1; i >= 0; i--) {
      const n = el.childNodes[i]!;
      if (n.nodeType === NodeType.ELEMENT_NODE) left.push({ el: n as HTMLElement, form: around, off: within });
    }
  }
  for (const { id, part } of elsewhere) parts.get(named.get(id)!)?.push(part);
  return { forms: [...parts].map(([form, mine]) => ({ form, parts: mine })), taken };
}

const sends = ({ el, tag }: Part): boolean => {
  const type = attr(el, 'type').toLowerCase();
  return tag === 'button' ? type !== 'button' && type !== 'reset' : type === 'submit' || type === 'image';
};
/** Sent the other way, or taken over by the page: nothing shows in the address. */
const quiet = (method: string, action: string): boolean => ['post', 'dialog'].includes(method.toLowerCase()) || /^javascript:/i.test(action);

export function openForms(html: string): OpenForm[] {
  if (!/<form[\s>]/i.test(html)) return [];
  return openFormsIn(parse(calm(html), { comment: false, blockTextElements: { script: true, style: true, noscript: true, pre: true } }));
}

/** The same, on a page that is already read. */
export function openFormsIn(root: HTMLElement): OpenForm[] {
  const out: OpenForm[] = [];
  const { forms, taken } = formsOf(root);
  if (taken) return out;
  for (const { form, parts } of forms) {
    // An onsubmit written in the tag is there as early as the form itself. React writes a "javascript:" address on a
    // form it will take over, which leads nowhere until then.
    if (has(form, 'onsubmit')) continue;
    // The first button that sends is the one Enter presses, and it may say its own way.
    const button = parts.find(sends);
    if (button) {
      if (button.off || has(button.el, 'onclick')) continue;
      if (quiet(attr(button.el, 'formmethod') || attr(form, 'method'), attr(button.el, 'formaction') || attr(form, 'action'))) continue;
    } else {
      if (quiet(attr(form, 'method'), attr(form, 'action'))) continue;
      if (parts.filter((p) => p.tag === 'input' && TYPED.has(attr(p.el, 'type').toLowerCase())).length !== 1) continue;
    }
    const told = parts
      .flatMap((p) => {
        const name = attr(p.el, 'name');
        const what = p.tag === 'input' && name && !p.off ? kindOf(p.el) : null;
        return what ? [{ what, name: name.slice(0, 40) }] : [];
      })
      .sort((a, b) => RANK[a.what] - RANK[b.what]);
    if (told.length) out.push({ what: told[0]!.what, fields: [...new Set(told.map((x) => x.name))].slice(0, 5) });
  }
  return out.sort((a, b) => RANK[a.what] - RANK[b.what]);
}
