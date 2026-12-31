import type { Action } from './actions.js';
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { TOOL_RISKS } from '@paqui/tool-catalog';
import { z } from 'zod';
import { RUN_TOOLS } from './names.js';
import { getSynonyms } from './synonyms.js';

const MAX_MATCHES = 6;
/** The next ones, only by name. */
const MAX_OTHERS = 12;
/** What does not fit is asked for by its name. */
const MAX_INPUTS_LENGTH = 24_000;
const WEIGHTS = { name: 4, title: 2, description: 1 } as const;
const FIELDS = ['name', 'title', 'description'] as const;

/** Without accents, plurals or signs: `list_invoices` and "Invoice" share a word. */
function getWords(text: string): string[] {
  const words = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  return words.map(word => (word.length > 3 ? word.replace(/(?<=[^s])s$/, '') : word));
}

/** `issued` also finds `issue`, but counts less than the word itself, and `tax` does not find `taxi`. */
function getLikeness({ words, word }: { words: Set<string>; word: string }): number {
  if (words.has(word)) {
    return 1;
  }

  const isClose = [...words].some(other =>
    Math.min(other.length, word.length) >= 4
    && Math.abs(other.length - word.length) <= 3
    && (other.startsWith(word) || word.startsWith(other)));

  return isClose ? 0.5 : 0;
}

function getBestLikeness({ words, word }: { words: Set<string>; word: string }): number {
  const synonyms = getSynonyms(word).map(synonym => getLikeness({ words, word: synonym }) * 0.8);
  return Math.max(getLikeness({ words, word }), ...synonyms);
}

function searchActions({ actions, query }: { actions: readonly Action[]; query: string }): Action[] {
  const index = actions.map(action => ({
    action,
    words: { name: new Set(getWords(action.name)), title: new Set(getWords(action.title)), description: new Set(getWords(action.description)) },
  }));

  const scores = new Map<Action, number>();
  for (const word of new Set(getWords(query))) {
    const found = index
      .map(({ action, words }) => ({ action, weight: FIELDS.reduce((sum, field) => sum + getBestLikeness({ words: words[field], word }) * WEIGHTS[field], 0) }))
      .filter(({ weight }) => weight > 0);
    // A word that few actions have says more than `list` or `the`
    const rarity = Math.log(1 + index.length / Math.max(found.length, 1));

    for (const { action, weight } of found) {
      scores.set(action, (scores.get(action) ?? 0) + weight * rarity);
    }
  }

  return [...scores].sort(([, left], [, right]) => right - left).map(([action]) => action);
}

export function getInputSchema({ input }: Action) {
  return toJsonSchemaCompat(z.object(input), { strictUnions: true, pipeStrategy: 'input' });
}

const describeAction = ({ name, risk, description }: Action) => ({ action: name, runWith: RUN_TOOLS[risk], description });

function listEveryAction(actions: readonly Action[]): string {
  return TOOL_RISKS
    .map(risk => `${RUN_TOOLS[risk]}:\n${actions.filter(action => action.risk === risk).map(({ name, title }) => `- ${name}: ${title}`).join('\n')}`)
    .join('\n\n');
}

/** Names give those actions whole, words give the closest ones, and nothing gives the names of all of them. */
export function findActions({ actions, query = '' }: { actions: readonly Action[]; query?: string }): string {
  const names = [...new Set(query.split(/[\s,]+/).filter(Boolean))];
  const named = names.flatMap(name => actions.find(action => action.name === name) ?? []);

  if (named.length > 0 && named.length === names.length) {
    return JSON.stringify({ actions: named.map(action => ({ ...describeAction(action), input: getInputSchema(action) })) });
  }

  const matches = searchActions({ actions, query });

  if (matches.length === 0) {
    return `${query.trim() === '' ? 'Everything that can be done' : 'Nothing has those words. This is everything that can be done'}. Search an action by its name to see what it takes.\n\n${listEveryAction(actions)}`;
  }

  let length = 0;
  const found = matches.slice(0, MAX_MATCHES).map((action) => {
    const input = getInputSchema(action);
    const size = JSON.stringify(input).length;

    if (length + size > MAX_INPUTS_LENGTH) {
      return { ...describeAction(action), input: `Too long to go here: search ${action.name} to see it` };
    }

    length += size;
    return { ...describeAction(action), input };
  });

  return JSON.stringify({
    actions: found,
    others: matches.slice(MAX_MATCHES, MAX_MATCHES + MAX_OTHERS).map(({ name }) => name),
    hint: 'If it is not here, search with other words, or without any to see everything.',
  });
}
