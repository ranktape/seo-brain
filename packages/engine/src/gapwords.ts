/**
 * The words of the map (gapmap.ts): what a phrase means, whatever its wording. The map was built with these very lines, so a
 * change to what `rootsOf` or `pageKey` gives needs a new map.
 */

const IDLE = new Set('a an the for to of in on with and or your my our is are by at from do does can you i it its that this their us we be s t into as using use best top good great'.split(' '));
const KIND = new Set('software softwares app apps application applications tool tools platform platforms system systems solution solutions program programs saas'.split(' '));
/** Endings that aren't endings: cut, these words would become other words. */
const WHOLE = new Set(('news business process access address express press glass class gas bus plus campus status virus analysis basis lens canvas series species always this less is us ' +
  'string spring ring king wing sing bring thing nothing something everything anything morning evening ceiling wedding building pudding sterling viking ' +
  'number paper water power order border corner master matter letter better leather weather summer winter dinner cover river silver under over never ever after other mother father brother sister ' +
  'computer container newsletter twitter tiger layer player flyer lawyer officer offer theater center filter poster monster hamster soccer super user quarter chapter character september october november december ' +
  'red bed shed feed seed need speed breed embed led med fed hundred united advanced limited').split(' '));

function stem(word: string): string {
  let w = word;
  if (w.length < 4 || /\d/.test(w) || WHOLE.has(w)) return w;
  if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (/(ss|x|ch|sh|z)es$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (WHOLE.has(w)) return w;
  if (w.endsWith('ing') && w.length > 5 && /[aeiouy]/.test(w.slice(0, -3))) w = undouble(w.slice(0, -3));
  else if (w.endsWith('ed') && w.length > 4 && /[aeiouy]/.test(w.slice(0, -2))) w = undouble(w.slice(0, -2));
  else if (w.endsWith('er') && w.length > 5) w = undouble(w.slice(0, -2));
  if (w.endsWith('graphy')) w = w.slice(0, -1);
  // "invoice" and "invoicing", "schedule" and "scheduler" meet here.
  return w.length > 3 && w.endsWith('e') ? w.slice(0, -1) : w;
}
const undouble = (w: string): string => (w.length > 3 && /([bdfgmnprt])\1$/.test(w) ? w.slice(0, -1) : w);

/** '' for a word that says nothing by itself. */
const root = (w: string): string => (IDLE.has(w) || /^(19|20)\d\d$/.test(w) ? '' : KIND.has(w) ? 'app' : stem(w));

const wordsOf = (s: string): string[] => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

/** Words that change nothing about what is meant. */
const NOTHING = new Set('free cheap cheapest affordable online popular new why what how which when who where top'.split(' ').flatMap((w) => [w, root(w)]));

/** The roots of a phrase, sorted, each once: "The best invoicing software" is "app invoic". */
export const rootsOf = (s: string): string[] => [...new Set(wordsOf(s).map(root).filter((w) => w && !NOTHING.has(w) && !/^\d+$/.test(w)))].sort();

/**
 * One customer under many names: "dental practices", "a dentist" and "dental office" are the same people, so a page for one of
 * them is a page for all.
 */
const SAME: Record<string, string> = {};
const same = (key: string, words: string) => words.split(' ').forEach((w) => (SAME[w] = SAME[root(w)] = key));
same('dentist', 'dentist dental dentistry dentistri orthodontic orthodontist orthodont');
same('lawyer', 'lawyer attorney attorni law legal litigation litigator solicitor barrister paralegal');
same('doctor', 'doctor physician medical medicin medicine gp');
same('vet', 'vet veterinarian veterinary veterinari');
same('realtor', 'realtor realty realti');
same('therapist', 'therapist therapy therapi counselor counsel counselling psychotherapist psychotherapy');
same('surgeon', 'surgeon surgery surgeri surgical');
same('nonprofit', 'nonprofit charity charitabl ngo philanthropy');
same('accountant', 'accountant account cpa bookkeep bookkeeper');
same('salon', 'salon hairdress hairdresser barb barber barbershop hairstylist stylist');
same('plumb', 'plumb plumber plumbing');
same('electric', 'electric electrician electrical');
same('roof', 'roof roofer roofing');
same('landscap', 'landscap landscaper lawn garden gardener');
same('clean', 'clean cleaner maid janitorial housekeep');
same('construction', 'construction contractor contract build builder construct tradesman tradesmen tradie trade tradespeople remodel');
same('restaurant', 'restaurant cafe caf bistro diner restaurateur');
same('gym', 'gym fitness crossfit');
same('church', 'church ministry ministri parish');
same('school', 'school education educational classroom');
same('teach', 'teacher teach educator educat');
same('student', 'student college colleg university universiti campus');
same('child', 'child children kid toddl toddler');
same('senior', 'senior elderly eld elder');
same('photograph', 'photograph photographer photography photographi');
same('music', 'music musician band');
same('writ', 'writ writer author novelist');
same('blog', 'blog blogger');
same('creator', 'creator influencer influenc youtuber');
same('freelanc', 'freelanc freelancer solopreneur solopreneurs soloist');
same('ecommerc', 'ecommerc ecommerce');
same('physio', 'physio physiotherapist physiotherapy physiotherapi');
same('psycholog', 'psychologist psychology psychologi psychological psycholog psychiatrist psychiatry');
same('chiropract', 'chiropract chiropractor chiropractic');
same('manufactur', 'manufactur manufacturer manufacturing factory');
same('insuranc', 'insuranc insurance insurer');
same('recruit', 'recruit recruiter recruitment staff');
same('hotel', 'hotel hotelier hospitality hospitaliti');
same('farm', 'farm farmer agriculture agricultur agricultural');
same('florist', 'florist flower floral');
same('smb', 'smb sme smbs smes msme');
same('woman', 'woman women ladi lady female');
same('man', 'man men male');
same('beginn', 'beginn beginner newbie newbi dummy dummi');
same('mom', 'mom mum mother mommy');
same('develop', 'develop developer programmer engineer software');
same('market', 'market marketer marketing');
same('design', 'design designer');
/** Words as they are written, and as they are kept. */
const rooted = (words: string): Set<string> => new Set(words.split(' ').flatMap((w) => [w, root(w)]));
/** Words that only say it is a business: gone when another word says which. */
const ORG = rooted('business company firm practic practice clinic offic office own owner agency agenci shop team professional pro store servic service organization organisation industry industri provid provider people person studio enterpris group brand site websit website entrepreneur a an the your my our');
/** "Local businesses" and "small companies" are small businesses. */
const SMALL = rooted('local small little tiny');
const JOINT: Array<[string[], string]> = [
  [['law', 'firm'], 'lawyer'], [['estat', 'real'], 'realtor'], [['agent', 'estat'], 'realtor'], [['non', 'profit'], 'nonprofit'], [['physical', 'therapist'], 'physio'], [['physical', 'therapy'], 'physio'], [['commerc', 'e'], 'ecommerc'], [['onlin', 'store'], 'ecommerc'],
  [['med', 'spa'], 'med spa'], [['employ', 'self'], 'freelanc'], [['hair', 'salon'], 'salon'],
];
/** Nobody in particular: no kind of customer. */
const NOBODY = rooted('me you her him us them all everyon everyone anyone someon one two three sale rent life success future futur free fun real home today work time world love god job way day week month year use good best better change chang purpos reason case need self own thing it he she his hers any every each next first last full high low big more most less long term now yourself myself herself himself that this these those');

export function customerKey(roots: string[]): string {
  let w = [...new Set(roots.filter(Boolean))].sort();
  if (!w.length || w.every((x) => NOBODY.has(x))) return '';
  for (const [pair, key] of JOINT) if (pair.every((p) => w.includes(p))) w = [...w.filter((x) => !pair.includes(x)), ...key.split(' ')];
  if (w.includes('realtor')) w = w.filter((x) => x !== 'agent' && x !== 'broker');
  const small = w.some((x) => SMALL.has(x)) && w.some((x) => ORG.has(x));
  const rest = w.filter((x) => !ORG.has(x) && !SMALL.has(x));
  if (small && !rest.length) return 'smb';
  // "Home office": without the office nothing particular is left, so it stays whole.
  if (!rest.length || rest.every((x) => NOBODY.has(x))) return w.join(' ');
  return [...new Set(rest.map((x) => SAME[x] ?? x))].sort().join(' ');
}

/** Trades a word like "office", "practice" or "firm" adds nothing to: "dental practice software" is software for dentists. */
const TRADES = new Set('dentist lawyer doctor vet realtor therapist surgeon nonprofit accountant salon plumb electric roof landscap clean construction restaurant gym church school photograph physio psycholog chiropract manufactur insuranc recruit hotel farm florist'.split(' '));
const PAIRS: Array<[string, string, string]> = [['estat', 'real', 'realtor'], ['non', 'profit', 'nonprofit'], ['commerc', 'e', 'ecommerc'], ['employ', 'self', 'freelanc']];

/** One word's root, and the lists behind `pageKey`: for the build of the map (studies/gaps), which does the same in SQL over 200 million pages. */
export const rootOf = root;
export const KEY_WORDS = { same: SAME, trades: [...TRADES], org: [...ORG], small: [...SMALL], pairs: PAIRS, nothing: [...NOTHING] };

/**
 * What a page is about, as one key: "The 10 best CRM tools for dental practices", "dentist-crm-software" and "CRM for a dentist"
 * are the same page to make, so they are counted together.
 */
export function pageKey(phrase: string): string[] {
  let w = [...new Set(rootsOf(phrase).filter((r) => r !== 'app').map((r) => SAME[r] ?? r))];
  for (const [a, b, key] of PAIRS) if (w.includes(a) && w.includes(b)) w = [...new Set([...w.filter((x) => x !== a && x !== b), key])];
  if (w.includes('realtor')) w = w.filter((x) => x !== 'agent' && x !== 'broker');
  if (w.some((x) => TRADES.has(x))) w = w.filter((x) => !ORG.has(x));
  else if (w.some((x) => SMALL.has(x)) && w.some((x) => ORG.has(x))) w = [...w.filter((x) => !SMALL.has(x) && !ORG.has(x)), 'smb'];
  return [...new Set(w)].sort();
}

/** Said in many addresses, and no customer anybody could write a page for: they help to tell products apart, and are never named. */
const VAGUE = rooted('growth lead leads hire win cause project custom customer cash profit cure success plan action result part start one min entry deal mind word nothing something everything anything other hope read age under show thought performance excellence meeting large small grow back living service peace soul human humanity product development innovation test impact beyond record star truth mission hero joy happiness speed edge goal open quality list report return sign color share nation utility practice submission inspiration promotion occasion tomorrow later later profitability value values worth help result results reason benefit benefits purpose experience improvement connection collaboration implementation transformation conversion efficiency excellence balance strength power control moment journey dream smile fun fund right normal normality common general special common others everybody someone anybody person people individual individuals public crowd group groups member members user users client clients owner newbies industry company companies brand brands enterprise corporate organization organisation team east');
/** Words that make any customer nobody in particular, or that come from "for sale in …". */
const WIDE = rooted('all every any each else sale next first better best many more only different same');
/** Not named to anybody: people's misery, politics, and what no honest page is made for. */
const UNKIND = rooted('rape murder suicide abuse porn sex sexual escort gun guns war terror kill death dead trump obama biden president congress senate election governor mayor gaza israel palestine ukraine russia muslim jews christian casino gambling bet betting slot slots cannabis weed drug drugs erectile essay cheating hack hacks crack divorce bankruptcy homeless refugees disaster tragedy');
/** May this customer be named as a page to make? */
export const canBeNamed = (key: string): boolean => {
  const w = key.split(' ');
  return !key.startsWith('=') && !w.every((x) => VAGUE.has(x) || NOBODY.has(x)) && !w.some((x) => WIDE.has(x) || UNKIND.has(x));
};
