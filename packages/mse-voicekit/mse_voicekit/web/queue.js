// So that nothing said gets lost: what is heard while an earlier sentence is still being worked
// out waits its turn, and what was said over the game's own voice can be told apart.

// work(item): a promise; one at a time, in order. More than `most` waiting: the oldest goes, and
// lost() is told, so the person can be.
export function createQueue({ work, most = 3, lost = () => {} }) {
  const waiting = [];
  let busy = false;
  return {
    get busy() {
      return busy;
    },
    async push(item) {
      waiting.push(item);
      if (waiting.length > most) {
        waiting.shift();
        lost();
      }
      if (busy) return;
      busy = true;
      try {
        while (waiting.length) {
          try {
            await work(waiting.shift());
          } catch (error) {
            console.error(error);
          }
        }
      } finally {
        busy = false;
      }
    },
    clear() {
      waiting.length = 0;
    },
  };
}

// Whether a sound of so many seconds, just ended, began while the game was speaking (or just
// after, while it still rings in the room). quietFor: ms since the game last spoke; before:
// seconds the sound has from before the voice began (listen.js BEFORE), which don't count: a
// child who answers as soon as the game is quiet is heard.
export function saidOver(quietFor, seconds, before = 0.5) {
  return quietFor < Math.max(0, seconds - before) * 1000 + 300;
}
