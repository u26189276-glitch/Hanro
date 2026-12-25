import type { Device } from '../input';

/** Shown once each, the first time something new happens. */
export const TIPS: Record<string, { title: string; body: (d: Device) => string[] }> = {
  corner: {
    title: 'Your first short corner',
    body: () => ['Read the line about the defence, then pick a routine that beats it.', 'You then get two timing taps and a shot. A first hit has to stay under the backboard. A drag flick can go anywhere.'],
  },
  stroke: {
    title: 'Penalty stroke',
    body: () => ['Only the goalkeeper to beat. They lean towards your target, slowly. Show them one side, then go the other way.', 'The smaller the ring, the truer the shot.'],
  },
  save: {
    title: 'You are in goal',
    body: (d) => ['The red ring shows where the ball is heading. It starts vague and tightens as the ball comes.', d === 'touch' ? 'Tap that spot. Your gloves need time to get there.' : 'Move the gloves there. They need time to arrive.'],
  },
  tackle: {
    title: 'Win it back',
    body: (d) => ['The attacker may sell you a dummy first. Hollow arrows are dummies. A solid arrow is the real move.', `${d === 'keys' ? 'Press' : 'Swipe'} the way the solid arrow points. Go early and you are beaten.`],
  },
  shootout: {
    title: 'Shootout',
    body: () => ['Five each, eight seconds a go, one against one. Start from the 23 metre line and beat the goalkeeper any way you like.', 'The goalkeeper will rush out. A cut or a drag back leaves them on the floor.'],
  },
  lift: {
    title: 'Over the top',
    body: (d) => [d === 'touch' ? 'Hold your aim and tap LIFT with another finger, or tap it first.' : d === 'mouse' ? 'Right-click, or press LIFT, to raise the ball.' : 'Press the lift key while aiming to raise the ball.',
      'In the open it becomes an aerial over the defenders. In the circle it becomes a flick for the top corners, but a full pull goes over the bar.'],
  },
};
