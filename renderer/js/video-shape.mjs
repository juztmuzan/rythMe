// The shape of a video's real picture: a film comes with black bars inside the video, an old clip is narrower. Pure logic.

const NEAR = 0.005, SEEN = 3;

/** Collects looks at one video and says where its picture ends. The bars count once they were the same several times, so a dark
 *  scene is not taken for a bar, and they give way as soon as something shows in them: the picture itself is never cut. */
export class Shape {
  constructor() { this.x = []; this.y = []; this.ratio = 16 / 9; this.held = { x: 0, y: 0 }; }
  add({ ratio, edge }) {
    if (ratio) this.ratio = ratio;
    if (!edge || edge.x + edge.y > .4) return; // a small text on black says nothing about the picture
    this.x.push(edge.x); this.y.push(edge.y);
  }
  get looks() { return this.y.length; }
  /** { ratio of the picture, x and y: the share of the video to leave out on each side } */
  get cut() {
    const bar = side => {
      const list = this[side], least = Math.min(...list), held = this.held[side];
      if (held && Math.abs(least - held) < NEAR) return held; // another quality draws the edge a little differently
      return this.held[side] = least > .012 && list.filter(v => v - least < NEAR).length >= SEEN ? least : 0;
    };
    const x = bar('x'), y = bar('y');
    return { x, y, ratio: this.ratio * (1 - 2 * x) / (1 - 2 * y) };
  }
}

const lines = label => parseInt(label) || 0;
/** The level for a wish (lines, 0 is automatic): that one or the best below it, or the lowest there is. */
export const levelFor = (levels, wish) => (wish && levels.length ? levels.find(l => lines(l.label) <= wish) ?? levels.at(-1) : null);
/** "2160p 4K", as YouTube writes it. */
export const levelName = label => { const n = lines(label); return label + (n >= 4320 ? ' 8K' : n >= 2160 ? ' 4K' : n >= 1080 ? ' HD' : ''); };
export { lines };
