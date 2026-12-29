import { Skill } from '../engine/types';
import { IconName } from './iconPaths';

/**
 * Which icon a subject has. It follows from the name, in English or Icelandic,
 * and can be changed under Edit. Kept pure so it can be tested without a renderer.
 *
 * A word matches the start of a word in the name, so "art" is not found in
 * "Cartography". One with a `$` has to be the whole word. The first row that
 * matches wins, so what is narrower stands higher.
 */
const WORDS: [IconName, string, string[]][] = [
  ['matrix', 'Linear algebra', ['linear algebra', 'matrix', 'matrices', 'línuleg', 'fylki']],
  ['curve', 'Statistics', ['statistic', 'probability', 'stochastic', 'tölfræði', 'líkind', 'líkindi', 'data analy', 'gagnagreining']],
  ['graph', 'Discrete maths', ['discrete', 'graph theory', 'combinator', 'strjál', 'network', 'netafræði', 'algorithm', 'reiknirit', 'data structure', 'gagnaskipan', 'machine learning', 'vélanám', 'artificial intelligence', 'gervigreind']],
  ['integral', 'Calculus', ['calculus', 'analysis$', 'differential', 'integral', 'stærðfræðigreining', 'diffur', 'örsmæðar']],
  ['triangle', 'Geometry', ['geometry', 'trigonometr', 'rúmfræði', 'hornaföll']],
  ['squared', 'Algebra', ['algebra', 'number theory', 'talnafræði']],
  ['dna', 'Genetics', ['genetic', 'genom', 'molecular bio', 'erfðafræði', 'sameindalíf']],
  ['heart', 'Medicine', ['medic', 'anatomy', 'physiolog', 'nursing', 'pharma', 'health', 'læknis', 'líffærafræði', 'lífeðlis', 'hjúkrun', 'lyfja', 'heilsu']],
  ['planet', 'Astronomy', ['astro', 'cosmolog', 'space science', 'stjörnu', 'geim']],
  ['mountain', 'Geology', ['geolog', 'earth science', 'volcan', 'jarðfræði', 'jarðvísind', 'eldfjalla']],
  ['flask', 'Chemistry', ['chemi', 'biochemi', 'efnafræði', 'lífefna']],
  ['leaf', 'Biology', ['biolog', 'ecolog', 'botan', 'zoolog', 'environment', 'líffræði', 'vistfræði', 'umhverfis', 'náttúru']],
  ['bolt', 'Electronics', ['electr', 'circuit', 'rafmagn', 'rafeind', 'rafrás', 'signal']],
  ['shield', 'Security', ['security', 'crypto', 'öryggi', 'dulkóð', 'dulmál']],
  ['database', 'Databases', ['database', 'sql$', 'gagnasafn', 'gagnagrunn']],
  ['chip', 'Computers', ['computer arch', 'operating system', 'hardware', 'embedded', 'stýrikerfi', 'tölvuhögun', 'vélbúnað']],
  ['code', 'Programming', ['program', 'coding', 'software', 'web$', 'python', 'java', 'comput', 'informatic', 'forrit', 'hugbúnað', 'vefforrit', 'vefþróun', 'tölvu']],
  ['dividers', 'Architecture', ['architect', 'design', 'arkitekt', 'hönnun', 'technical drawing']],
  ['atom', 'Physics', ['physics', 'mechanics', 'quantum', 'relativ', 'thermodynamic', 'eðlisfræði', 'aflfræði', 'skammta', 'varmafræði']],
  ['gear', 'Engineering', ['engineer', 'robot', 'verkfræði', 'vélaverk', 'tæknifræði']],
  ['mind', 'Psychology', ['psycholog', 'neuro', 'cognitive', 'sálfræði', 'tauga']],
  ['bulb', 'Philosophy', ['philosoph', 'ethic', 'logic', 'heimspeki', 'siðfræði', 'rökfræði']],
  ['scales', 'Law', ['law$', 'legal', 'politic', 'lögfræði', 'stjórnmál', 'réttur']],
  ['trend', 'Economics', ['economic', 'finance', 'hagfræði', 'fjármál', 'þjóðhag', 'rekstrarhag']],
  ['briefcase', 'Business', ['business', 'management', 'marketing', 'accounting', 'viðskipt', 'rekstur', 'stjórnun', 'markaðs', 'bókhald', 'reikningshald', 'entrepreneur', 'nýsköpun']],
  ['music', 'Music', ['music', 'piano', 'guitar', 'violin', 'drum', 'singing', 'tónlist', 'tónfræði', 'píanó', 'gítar', 'fiðl', 'söng']],
  ['film', 'Film', ['film', 'cinema', 'video', 'photo', 'media', 'kvikmynd', 'ljósmynd', 'fjölmiðl']],
  ['palette', 'Art', ['art$', 'arts$', 'drawing', 'painting', 'myndlist', 'listasaga', 'teikning', 'málun', 'listir']],
  ['columns', 'History', ['histor', 'archaeolog', 'saga$', 'sögu', 'mannkynssaga', 'íslandssaga', 'fornleifa']],
  ['globe', 'Geography', ['geograph', 'cartograph', 'landafræði', 'landfræði', 'sociolog', 'anthropolog', 'félagsfræði', 'mannfræði']],
  ['quote', 'Literature', ['literature', 'poetry', 'writing', 'bókmennt', 'ljóð', 'ritun']],
  ['dumbbell', 'Sport', ['sport', 'climbing', 'boulder', 'tennis', 'swim', 'football', 'dance', 'sprint', 'lifting', 'training', 'gym', 'physical education', 'íþrótt', 'sund$', 'dans$', 'klifur', 'fótbolt', 'þjálfun']],
  [
    'speech',
    'Languages',
    ['language', 'vocab', 'grammar', 'spanish', 'french', 'german$', 'mandarin', 'chinese', 'japanese', 'korean', 'italian', 'latin$', 'english', 'danish', 'icelandic', 'norwegian', 'swedish', 'russian', 'arabic', 'portuguese', 'linguistic', 'tungumál', 'málfræði', 'málvísindi', 'spænska', 'franska', 'þýska', 'enska', 'danska', 'íslenska', 'norska', 'sænska', 'ítalska', 'kínverska', 'japanska', 'latína', 'rússneska'],
  ],
  ['maths', 'Maths', ['math', 'stærðfræði', 'numerical', 'töluleg']],
  ['book', 'Anything else', []],
];

/** Every icon there is to choose from, with what it is for. */
export const SUBJECT_ICONS = WORDS.map(([icon, label]) => ({ icon, label }));

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RULES = WORDS.map(([icon, , words]) => ({
  icon,
  at: words.length ? new RegExp(`(?:^|[^\\p{L}])(?:${words.map((w) => (w.endsWith('$') ? `${escape(w.slice(0, -1))}(?![\\p{L}])` : escape(w))).join('|')})`, 'u') : /(?:)/u,
}));

export const iconFor = (name: string): IconName => RULES.find((r) => r.at.test(name.toLowerCase()))!.icon;

/** The one that was chosen, or else the one its name asks for. One this build does not know counts as none. */
export const iconOf = (skill: Pick<Skill, 'name' | 'icon'>): IconName => SUBJECT_ICONS.find((x) => x.icon === skill.icon)?.icon ?? iconFor(skill.name);
