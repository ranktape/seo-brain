/**
 * What a headline says to a person. Many front pages move their big words: the same line twice, each letter in a tag of
 * its own, a little picture with times and names in the middle. For people who listen to a page, its maker marks those
 * parts as not worth reading out (aria-hidden), or writes the sentence down (aria-label). That sentence is the one meant.
 */
const bare = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Inside a headline these hold words nobody sees: what to say when a video can't play, or every choice in a list. */
export const NOT_SAID = new Set(['canvas', 'video', 'audio', 'iframe', 'object', 'select']);

/** `label`: its aria-label. `heard`: its words without the parts that are only for show. `all`: every word in it. */
export function asMeant(label: string, heard: string, all: string): string {
  // A label is believed when the page shows some of it: "Main heading" is nobody's headline.
  const shown = label && bare(all);
  if (shown && label.split(' ').some((w) => bare(w).length > 2 && shown.includes(bare(w)))) return label;
  return heard || all;
}
