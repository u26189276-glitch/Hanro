import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import type { TraitId } from '../match/types';
import { money, pay } from './economy';
import { news } from './market';
import { addXp, ATTRS, ovr, playersOf, shortName, TRAITS } from './players';
import type { AttrId, GameState, Office, Player } from './types';

/** Effects are data, so the interface can always say exactly what a choice will do. */
export type Fx =
  | { k: 'money'; n: number } | { k: 'fans'; n: number } | { k: 'board'; n: number } | { k: 'morale'; n: number } | { k: 'mood'; n: number; who?: number }
  | { k: 'form'; n: number; who?: number } | { k: 'energy'; n: number } | { k: 'tired'; n: number; who?: number } | { k: 'attr'; a: AttrId; n: number; who?: number }
  | { k: 'injury'; n: number; who?: number } | { k: 'ban'; n: number; who?: number } | { k: 'effect'; kind: Office['effects'][number]['kind']; n: number; weeks: number; note: string }
  | { k: 'trait'; t: TraitId; who?: number } | { k: 'scout'; n: number } | { k: 'wage'; n: number; who?: number } | { k: 'pot'; n: number; who?: number };
export interface Choice {
  label: string;
  fx?: Fx[];
  risk?: { p: number; win: Fx[]; lose: Fx[]; winText: string; loseText: string };
  done?: string;
}
type Pick = 'any' | 'star' | 'young' | 'old' | 'unhappy' | 'benched' | 'hot' | 'cold' | 'keeper' | 'forward' | 'hothead' | 'tired' | 'other';
export interface GameEvent {
  id: string;
  title: string;
  text: string;
  who?: Pick[];
  when?: (s: GameState) => boolean;
  weight?: number;
  choices: Choice[];
}

const m = (n: number): Fx => ({ k: 'money', n });
const fans = (n: number): Fx => ({ k: 'fans', n });
const board = (n: number): Fx => ({ k: 'board', n });
const morale = (n: number): Fx => ({ k: 'morale', n });
const mood = (n: number, who = 0): Fx => ({ k: 'mood', n, who });
const form = (n: number, who = 0): Fx => ({ k: 'form', n, who });
const energy = (n: number): Fx => ({ k: 'energy', n });
const attr = (a: AttrId, n: number, who = 0): Fx => ({ k: 'attr', a, n, who });
const effect = (kind: Office['effects'][number]['kind'], n: number, weeks: number, note: string): Fx => ({ k: 'effect', kind, n, weeks, note });

const last = (s: GameState): 'w' | 'l' | 'd' => (s.streak > 0 ? 'w' : s.streak < 0 ? 'l' : 'd');

export const EVENTS: GameEvent[] = [
  { id: 'dry-turf', title: 'The sprinklers are down', text: 'The turf is bone dry and training is tomorrow. A dry pitch grabs the ball and burns the knees.', choices: [
    { label: 'Pay for a tanker', fx: [m(-1800), form(1)], done: 'The water arrives at dawn. So do the players.' },
    { label: 'Train on it anyway', risk: { p: 0.6, win: [attr('stk', 1)], lose: [{ k: 'injury', n: 2 }], winText: 'Rough surface, quicker hands.', loseText: '{0} goes down on the dry patch.' } },
    { label: 'Give them the day off', fx: [energy(8), board(-2)] } ], who: ['any'] },
  { id: 'late-star', title: 'Late again', text: '{0} strolls into training twenty minutes late for the third time this month.', who: ['star'], choices: [
    { label: 'Drop them for a match', fx: [{ k: 'ban', n: 1 }, morale(5), mood(-10)] },
    { label: 'Fine them', fx: [m(700), mood(-6), morale(2)] },
    { label: 'Let it go', fx: [mood(5), morale(-4)] } ] },
  { id: 'school-visit', title: 'A school asks for a visit', text: 'Two hundred children, forty sticks and one very hopeful teacher.', choices: [
    { label: 'Send the whole squad', fx: [fans(5), energy(-7)] },
    { label: 'Send {0}', fx: [fans(3), { k: 'tired', n: -12 }, mood(3)] },
    { label: 'Send a signed stick', fx: [fans(1)] } ], who: ['star'] },
  { id: 'boot-deal', title: 'A shoe offer', text: 'A shoe maker wants every player in lime green for a month. They pinch a little.', choices: [
    { label: 'Take the money', fx: [m(5200), effect('energy', -3, 4, 'Tight shoes')] },
    { label: 'Turn it down', fx: [morale(3)] } ] },
  { id: 'youth-spark', title: 'Something in the youngster', text: '{0} stays behind every night, hitting balls at a painted tyre. The floodlights cost money.', who: ['young'], choices: [
    { label: 'Leave the lights on', fx: [m(-900), attr('sho', 2)] },
    { label: 'Join the session yourself', fx: [attr('stk', 1), mood(8), { k: 'tired', n: -8 }] },
    { label: 'Send them home to rest', fx: [{ k: 'tired', n: 15 }] } ] },
  { id: 'old-knee', title: 'The knee', text: '{0} has played on that knee for years. The surgeon has a gap this week.', who: ['old'], choices: [
    { label: 'Operate now', fx: [{ k: 'injury', n: 4 }, attr('pac', 3), m(-1500)] },
    { label: 'Strap it up', risk: { p: 0.65, win: [mood(4)], lose: [{ k: 'injury', n: 6 }], winText: 'It holds. It always holds.', loseText: 'It did not hold.' } } ] },
  { id: 'dressing-row', title: 'Raised voices', text: '{0} and {1} are not speaking. It started over a parking space.', who: ['any', 'other'], choices: [
    { label: 'Back {0}', fx: [mood(8, 0), mood(-12, 1)] }, { label: 'Back {1}', fx: [mood(8, 1), mood(-12, 0)] },
    { label: 'Make them room together', risk: { p: 0.55, win: [mood(9, 0), mood(9, 1), morale(3)], lose: [mood(-9, 0), mood(-9, 1)], winText: 'They come back laughing about it.', loseText: 'They come back in separate taxis.' } } ] },
  { id: 'unhappy', title: 'A knock on the door', text: '{0} is miserable and wants to know where this is going.', who: ['unhappy'], weight: 1.6, choices: [
    { label: 'Promise more minutes', fx: [mood(16), { k: 'form', n: 1 }] , done: 'They leave lighter than they came in.' },
    { label: 'Offer a small rise', fx: [{ k: 'wage', n: 0.12 }, mood(12)] },
    { label: 'Tell them to earn it', risk: { p: 0.45, win: [form(4), mood(6)], lose: [mood(-14)], winText: 'Challenge accepted.', loseText: 'The door does not quite slam.' } } ] },
  { id: 'benched', title: 'Splinters', text: '{0} has kept the bench warm for weeks and trains like a champion.', who: ['benched'], choices: [
    { label: 'Give them set piece work', fx: [attr('pas', 1), mood(7)] },
    { label: 'Extra gym', fx: [attr('sta', 2), { k: 'tired', n: -10 }] },
    { label: 'Ask for patience', fx: [mood(-5)] } ] },
  { id: 'hot-streak', title: 'In the zone', text: '{0} cannot miss. A sports drink company has noticed.', who: ['hot'], choices: [
    { label: 'Do the advert', fx: [m(3800), fans(2), form(-3)] },
    { label: 'Protect the form', fx: [form(2), mood(-2)] } ] },
  { id: 'cold-streak', title: 'Lost touch', text: '{0} has forgotten how to trap a ball.', who: ['cold'], weight: 1.4, choices: [
    { label: 'Back to basics', fx: [form(5), { k: 'tired', n: -12 }] },
    { label: 'A quiet word', fx: [form(2), mood(6)] },
    { label: 'Say nothing', risk: { p: 0.4, win: [form(6)], lose: [form(-2)], winText: 'It comes back on its own.', loseText: 'It gets worse.' } } ] },
  { id: 'fan-march', title: 'Drums at the gate', text: 'The supporters want to march to the next home game with forty drums. The neighbours have written in.', choices: [
    { label: 'Let them drum', fx: [fans(5), m(-1100), board(-2)] }, { label: 'Ten drums, no more', fx: [fans(2)] }, { label: 'No drums', fx: [fans(-5), board(3)] } ] },
  { id: 'ticket-petition', title: 'A petition', text: 'Three hundred signatures ask for free entry for under-twelves.', choices: [
    { label: 'Free for children', fx: [fans(6), effect('gate', -0.08, 6, 'Free entry for children')] }, { label: 'Half price', fx: [fans(3), effect('gate', -0.03, 6, 'Half-price children')] }, { label: 'Keep prices', fx: [fans(-3)] } ] },
  { id: 'drone', title: 'A drone over training', text: 'Someone is filming your corner routines from the car park.', choices: [
    { label: 'Change every routine', fx: [effect('corner', 0.08, 3, 'New routines'), energy(-5)] },
    { label: 'Run fake routines for the camera', risk: { p: 0.6, win: [effect('corner', 0.14, 2, 'They bought the bluff')], lose: [effect('corner', -0.08, 2, 'Confused routines')], winText: 'They wrote every one of them down.', loseText: 'Your own players are now confused.' } },
    { label: 'Ignore it', fx: [effect('corner', -0.06, 2, 'Routines leaked')] } ] },
  { id: 'corner-lab', title: 'The corner lab', text: 'A retired flicker offers three evening sessions at the top of the circle.', choices: [
    { label: 'Book all three', fx: [m(-2600), effect('corner', 0.12, 5, 'Corner clinic')] }, { label: 'Just one for {0}', fx: [m(-900), attr('sho', 1)] }, { label: 'Not now' } ], who: ['forward'] },
  { id: 'night-out', title: 'A night out', text: 'The squad want to celebrate. Nobody has said exactly what.', when: (s) => last(s) === 'w', choices: [
    { label: 'Put money behind the bar', fx: [m(-800), morale(8), energy(-9)] }, { label: 'Home by eleven', fx: [morale(3)] }, { label: 'Ice baths instead', fx: [energy(7), morale(-4)] } ] },
  { id: 'crisis-talks', title: 'Three points would be nice', text: 'Heads are down after the last result. The captain suggests a meeting without the coaches.', when: (s) => last(s) === 'l', weight: 1.5, choices: [
    { label: 'Let them talk', risk: { p: 0.6, win: [morale(9)], lose: [morale(-6)], winText: 'They walk out as a team.', loseText: 'Old arguments, new volume.' } },
    { label: 'Run them hard', fx: [morale(-3), energy(-8), form(2), { k: 'form', n: 2, who: 1 }] }, { label: 'Take them bowling', fx: [m(-600), morale(5)] } ], who: ['any', 'other'] },
  { id: 'local-paper', title: 'The paper calls', text: 'A reporter asks whether {0} is really worth the money.', who: ['star'], choices: [
    { label: 'Worth every coin', fx: [mood(8), board(-1)] }, { label: 'They can do better', risk: { p: 0.5, win: [form(5)], lose: [mood(-12)], winText: 'They read it, and they respond.', loseText: 'They read it, and they do not.' } }, { label: 'No comment', fx: [fans(-1)] } ] },
  { id: 'mystery-investor', title: 'A person with a briefcase', text: 'They will pay well to name the clubhouse. The name is not good.', choices: [
    { label: 'Sell the name', fx: [m(9000), fans(-6)] }, { label: 'Ask the fans first', fx: [m(3500), fans(2)] }, { label: 'Politely decline', fx: [fans(3)] } ] },
  { id: 'gym-kit', title: 'Second-hand gym', text: 'A hotel is closing. Its gym is yours if you can carry it.', choices: [
    { label: 'Buy the lot', fx: [m(-3200), effect('growth', 0.2, 6, 'Extra gym kit')] }, { label: 'Just the treadmill', fx: [m(-900), effect('energy', 3, 5, 'A treadmill')] }, { label: 'Leave it' } ] },
  { id: 'stomach-bug', title: 'Bad prawns', text: 'Half the squad ate at the same place. You can guess the rest.', choices: [
    { label: 'Call the doctor out', fx: [m(-1400), energy(-5)] }, { label: 'Water and toast', fx: [energy(-14)] } ] },
  { id: 'video-kid', title: 'The kid with the laptop', text: 'A student has cut every opposition attack this season into neat clips. For free, so far.', choices: [
    { label: 'Give them a job', fx: [m(-1500), { k: 'scout', n: 3 }, effect('growth', 0.1, 6, 'Video sessions')] }, { label: 'Say thank you', fx: [{ k: 'scout', n: 1 }] } ] },
  { id: 'rival-tap', title: 'A quiet approach', text: 'An agent says a bigger club has been talking to {0}. Quietly.', who: ['star'], choices: [
    { label: 'Talk to {0} openly', fx: [mood(6)] }, { label: 'Raise their pay', fx: [{ k: 'wage', n: 0.15 }, mood(14)] }, { label: 'Complain to the league', risk: { p: 0.5, win: [m(4000)], lose: [mood(-5), board(-2)], winText: 'The league fines them and you get a share.', loseText: 'The league would like some proof.' } } ] },
  { id: 'keeper-gloves', title: 'New pads', text: '{0} swears the old pads have shrunk.', who: ['keeper'], choices: [
    { label: 'Buy the best', fx: [m(-1700), attr('gk', 1), mood(6)] }, { label: 'Dry them slower', fx: [mood(-4)] } ] },
  { id: 'coach-course', title: 'A free seat', text: 'There is one place on a skills course in the capital. {0} and {1} both want it.', who: ['young', 'other'], choices: [
    { label: 'Send {0}', fx: [attr('stk', 2, 0), mood(-5, 1)] }, { label: 'Send {1}', fx: [attr('pas', 2, 1), mood(-5, 0)] }, { label: 'Go yourself', fx: [effect('growth', 0.15, 5, 'Fresh ideas'), morale(-2)] } ] },
  { id: 'flood', title: 'Water everywhere', text: 'The river has come up to the dugouts. The turf is fine. The changing rooms are not.', choices: [
    { label: 'Pay for repairs', fx: [m(-3400), morale(3)] }, { label: 'Everyone brings a bucket', fx: [energy(-9), morale(4), fans(2)] }, { label: 'Change in the car park', fx: [morale(-7)] } ] },
  { id: 'charity', title: 'A charity match', text: 'The hospital asks for ninety minutes of your weekend.', choices: [
    { label: 'Play the first team', fx: [fans(7), energy(-10)] }, { label: 'Play the reserves', fx: [fans(3), energy(-4)] }, { label: 'Send a cheque', fx: [m(-1500), fans(2)] } ] },
  { id: 'umpire', title: 'Words with the umpire', text: '{0} said something to an umpire after the match. The umpire wrote it down.', who: ['hothead'], choices: [
    { label: 'Appeal', risk: { p: 0.4, win: [mood(6)], lose: [{ k: 'ban', n: 2 }], winText: 'The umpire cannot read their own writing.', loseText: 'Two matches. They read it out twice.' } }, { label: 'Take the ban', fx: [{ k: 'ban', n: 1 }] }, { label: 'Pay the fine', fx: [m(-1600)] } ] },
  { id: 'mascot', title: 'The mascot has quit', text: 'The suit is on a hook. Somebody has to wear it on Saturday.', choices: [
    { label: 'Hire a professional', fx: [m(-1000), fans(4)] }, { label: '{0} loses a bet', risk: { p: 0.7, win: [fans(5), morale(4)], lose: [{ k: 'injury', n: 1 }], winText: 'It is the best thing anyone has ever seen.', loseText: 'The suit has no peripheral vision.' } }, { label: 'Retire the mascot', fx: [fans(-4)] } ], who: ['benched'] },
  { id: 'wonder-tip', title: 'A tip from up north', text: 'Your aunt has seen a teenager who hits the ball "like it owes them money".', choices: [
    { label: 'Follow it up', fx: [{ k: 'scout', n: 2 }, m(-500)] }, { label: 'Thank your aunt', fx: [morale(1)] } ] },
  { id: 'heatwave', title: 'Heatwave', text: 'It is thirty-six degrees and the turf is steaming.', choices: [
    { label: 'Train at sunrise', fx: [energy(-3), morale(-3), effect('growth', 0.08, 2, 'Sunrise sessions')] }, { label: 'Train in the pool', fx: [m(-700), energy(6)] }, { label: 'Carry on as normal', fx: [energy(-12), form(2)] } ], who: ['any'] },
  { id: 'captain', title: 'Who leads?', text: 'The armband is up for grabs. {0} is loud. {1} is respected.', who: ['star', 'old'], choices: [
    { label: '{0} leads', fx: [mood(12, 0), form(3, 0), mood(-6, 1)] }, { label: '{1} leads', fx: [mood(12, 1), morale(4), mood(-8, 0)] } ] },
  { id: 'leader-born', title: 'Finding a voice', text: '{0} has started organising the press without being asked.', who: ['old'], when: (s) => s.season > 1, weight: 0.5, choices: [
    { label: 'Encourage it', fx: [{ k: 'trait', t: 'leader' }, { k: 'tired', n: -8 }] }, { label: 'Keep them focused', fx: [form(3)] } ] },
  { id: 'engine-born', title: 'First in, last out', text: '{0} runs home from training. It is fourteen kilometres.', who: ['young'], weight: 0.5, choices: [
    { label: 'Build on it', fx: [{ k: 'trait', t: 'engine' }, { k: 'tired', n: -25 }] }, { label: 'Buy them a bus pass', fx: [m(-200), mood(6)] } ] },
  { id: 'growth-spurt', title: 'New trousers needed', text: '{0} has grown again. The physio wants to rebuild their training.', who: ['young'], weight: 0.7, choices: [
    { label: 'Rebuild it', fx: [m(-1800), { k: 'pot', n: 3 }] }, { label: 'Keep playing', fx: [form(2)] } ] },
  { id: 'overworked', title: 'Running on empty', text: 'The physio has a chart and {0} is at the bottom of it.', who: ['tired'], weight: 1.4, choices: [
    { label: 'A week off', fx: [{ k: 'ban', n: 1 }, { k: 'tired', n: 40 }] }, { label: 'Light training', fx: [{ k: 'tired', n: 15 }] }, { label: 'Push through', risk: { p: 0.6, win: [form(3)], lose: [{ k: 'injury', n: 3 }], winText: 'They dig in and love it.', loseText: 'The chart was right.' } } ] },
  { id: 'bank', title: 'The bank would like a word', text: 'The account is in the red and the bank has noticed.', when: (s) => s.office.balance < 0, weight: 5, choices: [
    { label: 'Ask the board for help', fx: [m(14000), board(-9)] }, { label: 'Fans\' bond', fx: [m(9000), fans(-7)] }, { label: 'Tough it out', fx: [morale(-4)] } ] },
  { id: 'windfall', title: 'A sell-on clause', text: 'An old transfer had a clause nobody had read. It is good news.', weight: 0.6, choices: [
    { label: 'Bank it', fx: [m(7000)] }, { label: 'Share it with the squad', fx: [m(2500), morale(9)] }, { label: 'Spend it on the pitch', fx: [effect('growth', 0.22, 6, 'A relaid practice turf')] } ] },
  { id: 'documentary', title: 'Cameras', text: 'A film crew wants to follow the team for a month, everywhere, all the time.', when: (s) => s.manager.rep > 25, choices: [
    { label: 'Open the doors', fx: [m(6500), fans(6), morale(-7)] }, { label: 'Match days only', fx: [m(2500), fans(2)] }, { label: 'No cameras', fx: [morale(2)] } ] },
  { id: 'sticks', title: 'Carbon or wood', text: 'A stick maker offers stiffer sticks. They hit harder and trap worse.', choices: [
    { label: 'Hand them to {0}', fx: [attr('sho', 2), attr('stk', -1)] }, { label: 'Hand them to {1}', fx: [attr('sho', 2, 1), attr('stk', -1, 1)] }, { label: 'Stay with the old ones', fx: [mood(1)] } ], who: ['forward', 'other'] },
  { id: 'homesick', title: 'Homesick', text: '{0} has been here a year and still eats alone.', who: ['young', 'other'], choices: [
    { label: 'Fly the family in', fx: [m(-1300), mood(18)] }, { label: 'Pair them with {1}', fx: [mood(9, 0), mood(3, 1)] }, { label: 'They will settle', fx: [mood(-8)] } ] },
  { id: 'old-boy', title: 'One more year?', text: '{0} asks, not quite looking at you, whether there is a coaching job here one day.', who: ['old'], choices: [
    { label: 'There is', fx: [mood(15), { k: 'trait', t: 'loyal' }] }, { label: 'Play first, talk later', fx: [form(2), mood(-4)] } ], weight: 0.6 },
  { id: 'board-lunch', title: 'Lunch with the chair', text: 'The chair wants to know why you never press higher. The soup is getting cold.', choices: [
    { label: 'Explain with the salt pots', risk: { p: 0.6, win: [board(8)], lose: [board(-5)], winText: 'The chair keeps the salt pots.', loseText: 'The chair played on the wing, apparently.' } }, { label: 'Nod', fx: [board(3)] }, { label: 'Ask for more money', fx: [m(5000), board(-6)] } ] },
  { id: 'pitch-invader', title: 'A dog on the pitch', text: 'It took the ball, beat three defenders and has not been seen since. The internet loves it.', weight: 0.7, choices: [
    { label: 'Adopt the dog', fx: [fans(6), m(-400), morale(4)] }, { label: 'Sell dog shirts', fx: [m(4200)] } ] },
  { id: 'extra-shift', title: 'Day jobs', text: '{0} drives a van before dawn to make ends meet, and it shows.', when: (s) => s.clubs[s.mine]!.div === 3, who: ['tired'], choices: [
    { label: 'Pay enough to quit the van', fx: [{ k: 'wage', n: 0.25 }, { k: 'tired', n: 25 }, mood(12)] }, { label: 'Move training to evenings', fx: [{ k: 'tired', n: 15 }, morale(-2)] }, { label: 'It builds character', fx: [mood(-8), attr('sta', 1)] } ] },
  { id: 'travel', title: 'The coach has broken down', text: 'You are two hours from the next ground and the driver is looking at the engine sadly.', choices: [
    { label: 'Hire taxis', fx: [m(-1500)] }, { label: 'Wait for the mechanic', fx: [energy(-10)] }, { label: 'Fans give you a lift', fx: [fans(4), energy(-4)] } ] },
  { id: 'psych', title: 'Deep breaths', text: 'A sports psychologist offers a month of sessions. Half the squad rolls its eyes.', choices: [
    { label: 'Sign up', fx: [m(-2200), morale(7), form(2)] }, { label: 'Only for {0}', fx: [m(-600), { k: 'trait', t: 'ice' }] }, { label: 'We have a pinball machine', fx: [morale(2)] } ], who: ['cold'], weight: 0.8 },
];

/** Money in events grows with the division, so choices keep their bite. */
export const moneyScale = (s: GameState): number => [0, 4.2, 2.1, 1][s.clubs[s.mine]!.div]!;

export function fxText(s: GameState, fx: Fx[], who: Player[]): string {
  const name = (i = 0): string => (who[i] ? shortName(who[i]!) : 'Someone');
  const sg = (n: number): string => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);
  return fx.map((f): string => {
    switch (f.k) {
      case 'money': return `${f.n > 0 ? '+' : '−'}${money(Math.abs(Math.round((f.n * moneyScale(s)) / 100) * 100))}`;
      case 'fans': return `Fans ${sg(f.n)}`;
      case 'board': return `Board ${sg(f.n)}`;
      case 'morale': return `Team morale ${sg(f.n)}`;
      case 'energy': return `Team energy ${sg(f.n)}`;
      case 'mood': return `${name(f.who)} morale ${sg(f.n)}`;
      case 'form': return `${name(f.who)} form ${sg(f.n)}`;
      case 'tired': return `${name(f.who)} energy ${sg(f.n)}`;
      case 'attr': return `${name(f.who)} ${ATTRS.find((a) => a.id === f.a)!.name.toLowerCase()} ${sg(f.n)}`;
      case 'injury': return `${name(f.who)} out ${f.n} week${f.n > 1 ? 's' : ''}`;
      case 'ban': return `${name(f.who)} misses ${f.n} match${f.n > 1 ? 'es' : ''}`;
      case 'trait': return `${name(f.who)} gains ${TRAITS[f.t].name}`;
      case 'scout': return `${sg(f.n)} scout report${f.n > 1 ? 's' : ''}`;
      case 'wage': return `${name(f.who)} wage +${Math.round(f.n * 100)}%`;
      case 'pot': return `${name(f.who)} potential ${sg(f.n)}`;
      case 'effect': {
        const pct = `${f.n > 0 ? '+' : '−'}${Math.abs(Math.round(f.n * 100))}%`;
        const what = { corner: `Corners ${pct}`, growth: `Growth ${pct}`, gate: `Gate money ${pct}`, energy: `Energy ${sg(f.n)} a week`, injury: `Injuries ${pct}` }[f.kind];
        return `${what} for ${f.weeks} weeks`;
      }
    }
  }).join(', ');
}
export function choiceText(s: GameState, c: Choice, who: Player[]): string {
  if (c.risk) return `${Math.round(c.risk.p * 100)}%: ${fxText(s, c.risk.win, who)}. If not: ${fxText(s, c.risk.lose, who)}`;
  return c.fx?.length ? fxText(s, c.fx, who) : 'Nothing changes';
}
export const fillNames = (t: string, who: Player[]): string => t.replace(/\{(\d)\}/g, (_, i: string) => (who[Number(i)] ? shortName(who[Number(i)]!) : 'someone'));

export function applyFx(s: GameState, fx: Fx[], who: Player[]): void {
  const o = s.office;
  const squad = playersOf(s, s.mine);
  for (const f of fx) {
    const p = 'who' in f || ['mood', 'form', 'tired', 'attr', 'injury', 'ban', 'trait', 'wage', 'pot'].includes(f.k) ? who[(f as { who?: number }).who ?? 0] : undefined;
    switch (f.k) {
      case 'money': pay(s, 'other', Math.round((f.n * moneyScale(s)) / 100) * 100); break;
      case 'fans': o.fans = clamp(o.fans + f.n, 0, 100); break;
      case 'board': o.confidence = clamp(o.confidence + f.n, 1, 100); break;
      case 'morale': for (const q of squad) q.morale = clamp(q.morale + f.n, 0, 100); break;
      case 'energy': for (const q of squad) q.energy = clamp(q.energy + f.n, 10, 100); break;
      case 'mood': if (p) p.morale = clamp(p.morale + f.n, 0, 100); break;
      case 'form': if (p) p.form = clamp(p.form + f.n, -10, 10); break;
      case 'tired': if (p) p.energy = clamp(p.energy + f.n, 10, 100); break;
      case 'attr': if (p) addXp(p, f.a, f.n); break;
      case 'injury': if (p) p.injury = Math.max(p.injury, f.n); break;
      case 'ban': if (p) p.ban += f.n; break;
      case 'trait': if (p && !p.traits.includes(f.t)) p.traits.push(f.t); break;
      case 'scout': o.scoutsLeft += f.n; break;
      case 'wage': if (p) p.wage = Math.round((p.wage * (1 + f.n)) / 10) * 10; break;
      case 'pot': if (p) p.pot = clamp(p.pot + f.n, ovr(p), 97); break;
      case 'effect': o.effects.push({ kind: f.kind, amount: f.n, weeks: f.weeks, note: f.note }); break;
    }
  }
}

function choose(s: GameState, k: Pick, taken: Player[], r: Rng): Player | null {
  const sq = playersOf(s, s.mine).filter((p) => !taken.includes(p) && p.injury === 0);
  const tests: Record<Pick, (p: Player) => boolean> = {
    any: () => true, other: () => true, star: (p) => p.star, young: (p) => p.age <= 21, old: (p) => p.age >= 29, unhappy: (p) => p.morale < 42,
    benched: (p) => !s.office.lineup.xi.includes(p.id), hot: (p) => p.form >= 4, cold: (p) => p.form <= -3, keeper: (p) => p.pos === 'GK',
    forward: (p) => p.pos === 'FW', hothead: (p) => p.traits.includes('hothead') || p.season.cards > 0, tired: (p) => p.energy < 65,
  };
  const list = sq.filter(tests[k]);
  return list.length ? r.pick(list) : null;
}

/** Picks something new. An event cannot return until many others have been seen. */
export function rollEvent(s: GameState, r: Rng, chance = 0.6): void {
  s.event = null;
  if (!r.chance(chance)) return;
  const fits: { e: GameEvent; who: Player[] }[] = [];
  for (const e of EVENTS) {
    if (s.recentEvents.includes(e.id) || (e.when && !e.when(s))) continue;
    const who: Player[] = [];
    let ok = true;
    for (const k of e.who ?? []) {
      const p = choose(s, k, who, r);
      if (!p) {
        ok = false;
        break;
      }
      who.push(p);
    }
    if (ok) fits.push({ e, who });
  }
  if (!fits.length) return;
  const f = r.weighted(fits, (x) => x.e.weight ?? 1);
  s.event = { id: f.e.id, who: f.who.map((p) => p.id), n: 0 };
  s.recentEvents.push(f.e.id);
  if (s.recentEvents.length > 26) s.recentEvents.shift();
}
export const eventOf = (s: GameState): { e: GameEvent; who: Player[] } | null => {
  const e = s.event && EVENTS.find((x) => x.id === s.event!.id);
  return e ? { e, who: s.event!.who.map((id) => s.players[id]!).filter(Boolean) } : null;
};
export function answerEvent(s: GameState, i: number, r: Rng): string {
  const x = eventOf(s);
  if (!x) return '';
  const c = x.e.choices[i]!;
  s.event = null;
  let text = c.done ?? '';
  if (c.risk) {
    const win = r.chance(c.risk.p);
    applyFx(s, win ? c.risk.win : c.risk.lose, x.who);
    text = win ? c.risk.winText : c.risk.loseText;
  } else if (c.fx) applyFx(s, c.fx, x.who);
  text = fillNames(text, x.who);
  if (text) news(s, text, 'plain');
  return text;
}
