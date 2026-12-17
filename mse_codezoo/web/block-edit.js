// What the commands (commands.js) do to the blocks: adding at a mark, moving, changing a
// number, deleting. Every command is one step for undo. The mark, a line in the program,
// shows where the next block goes; without one being set it is the end of the program.

const Blockly = window.Blockly;

// workspace: the blocks; stateOf(key): a palette entry as a block's saved state, or null when
// the level doesn't have it; at(line): the id of the block with this code line; describe(block)
export function createEditor({ workspace, container, stateOf, at, describe }) {
  let mark = null; // {id, inside}: after this block, or first inside it ("ELSE": in that part of it);
  // {id, before: true}: before the first block of the program, which has nothing above it
  let group = ""; // the undo step of the last command, for a number that follows it
  let shown = false;

  const line = document.createElement("div");
  line.className = "insert-mark";
  line.setAttribute("aria-hidden", "true");
  line.hidden = true;
  container.append(line);

  const block = (id) => workspace.getBlockById(id);
  // the blocks on their own, without the preview of a block being dragged
  const stacks = () => workspace.getTopBlocks(true).filter((b) => (b.previousConnection || b.nextConnection) && !b.isInsertionMarker?.());
  // the room inside a block: its first, or the one with this name
  const room = (b, name = true) => b?.inputList.find((input) => input.connection?.type === Blockly.inputs.inputTypes.STATEMENT && (name === true || input.name === name))?.connection ?? null;
  const valueIn = (b, type) => {
    for (const input of b?.inputList || []) {
      const target = input.connection?.targetBlock();
      if (target?.type === type) return target;
    }
    return null;
  };
  const numberIn = (b) => valueIn(b, "cz_number");
  function lastOf(b) {
    while (b.getNextBlock()) b = b.getNextBlock();
    return b;
  }
  // where the next block goes: a connection, or null in an empty program. The mark's block may
  // be gone (undo, another level, typed code): then it is the end of the program again.
  function place() {
    const marked = mark && block(mark.id);
    if (marked) {
      const connection = mark.before ? marked.previousConnection : mark.inside ? room(marked, mark.inside) : marked.nextConnection;
      if (connection) return connection;
    }
    mark = null;
    const last = stacks().at(-1);
    return last ? lastOf(last).nextConnection : null;
  }
  function edit(change, { together = false } = {}) {
    if (!together || !group) group = Blockly.utils.idGenerator.genUid();
    Blockly.Events.setGroup(group);
    try {
      return change();
    } finally {
      Blockly.Events.setGroup(false);
      refresh({ follow: true });
    }
  }
  function show(b) {
    b.select?.();
    const root = b.getSvgRoot?.();
    root?.classList.add("cz-wiggle");
    setTimeout(() => root?.classList.remove("cz-wiggle"), 700);
  }

  function draw() {
    const connection = shown ? place() : null;
    line.hidden = !connection;
    if (!connection) return;
    const spot = Blockly.utils.svgMath.wsToScreenCoordinates(workspace, new Blockly.utils.Coordinate(connection.x, connection.y));
    const box = container.getBoundingClientRect();
    const left = workspace.getMetricsManager().getAbsoluteMetrics().left; // never over the palette
    line.hidden = spot.x < box.left + left || spot.y < box.top || spot.y > box.bottom;
    line.style.transform = `translate(${spot.x - box.left}px, ${spot.y - box.top}px)`;
  }
  // follow: scroll to the mark, so the child sees where they are working
  async function refresh({ follow = false } = {}) {
    await Blockly.renderManagement.finishQueuedRenders();
    const connection = follow && shown ? place() : null;
    if (connection) {
      const { x, y } = connection;
      workspace.scrollBoundsIntoView(new Blockly.utils.Rect(y - 60, y + 40, x - 80, x + 120));
    }
    draw();
  }
  workspace.addChangeListener(() => refresh());
  // the bar took some of the blocks' height, or gave it back
  new ResizeObserver(() => {
    Blockly.svgResize(workspace);
    refresh({ follow: true });
  }).observe(container);

  return {
    // the mark shows only while commands are used
    showMark(on) {
      shown = on;
      refresh();
    },
    can: (key) => stateOf(key) !== null,
    at,
    describe: (id) => (block(id) ? describe(block(id)) : ""),
    takesNumber: (id) => numberIn(block(id)) !== null,
    takesQuestion: (id) => Boolean(block(id)?.getInput("COND")),
    // the question of an "if" or a "while"; another one there before is gone
    ask(id, key, { not = false, together = false } = {}) {
      const socket = block(id)?.getInput("COND")?.connection;
      const states = [...(not ? [stateOf("not")] : []), stateOf(key)];
      if (!socket || states.includes(null)) return false;
      return edit(() => {
        socket.targetBlock()?.dispose(false);
        let into = socket;
        for (const state of states) {
          const added = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
          into.connect(added.outputConnection);
          into = added.getInput("A")?.connection;
        }
        show(block(id));
        return true;
      }, { together });
    },
    // into the "else" of the "if" around the mark, or just before it; an "if" without one gets it
    goElse() {
      place(); // forgets a mark whose block is gone
      const last = stacks().at(-1);
      let found = mark ? block(mark.id) : last ? lastOf(last) : null;
      const fits = (b) => ["cz_if", "cz_if_else"].includes(b.type);
      while (found && !fits(found)) found = found.getSurroundParent();
      if (!found) return false;
      if (room(found, "ELSE")) {
        mark = { id: found.id, inside: "ELSE" };
        refresh({ follow: true });
        return true;
      }
      const state = stateOf("if_else");
      if (!state) return false;
      return edit(() => {
        const both = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
        for (const name of ["COND", "DO"]) {
          const moved = found.getInput(name).connection.targetBlock();
          if (!moved) continue;
          const plug = moved.outputConnection || moved.previousConnection;
          plug.disconnect();
          both.getInput(name).connection.connect(plug);
        }
        const before = found.previousConnection.targetConnection;
        const after = found.nextConnection.targetConnection;
        before?.disconnect();
        after?.disconnect();
        if (before) before.connect(both.previousConnection);
        else {
          const { x, y } = found.getRelativeToSurfaceXY();
          both.moveTo(new Blockly.utils.Coordinate(x, y));
        }
        if (after) both.nextConnection.connect(after);
        found.dispose(false);
        mark = { id: both.id, inside: "ELSE" };
        show(both);
        return true;
      });
    },
    add(key) {
      const state = stateOf(key);
      if (!state) return null;
      return edit(() => {
        const target = place();
        const added = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
        if (mark?.before) {
          // on top of the program: in its place, the program under it
          const { x, y } = block(mark.id).getRelativeToSurfaceXY();
          added.moveTo(new Blockly.utils.Coordinate(x, y));
          added.nextConnection.connect(target);
        } else if (target) target.connect(added.previousConnection); // what was there moves under it
        else added.moveBy(64, 24);
        // a block with room is filled first: "repeat", "step"
        mark = { id: added.id, inside: room(added) !== null };
        show(added);
        return added.id;
      });
    },
    setNumber(id, n, { together = false } = {}) {
      const number = numberIn(block(id));
      if (!number) return false;
      return edit(() => {
        number.setFieldValue(String(n), "NUM");
        show(block(id));
        return true;
      }, { together });
    },
    setText(id, words, { together = false } = {}) {
      const text = valueIn(block(id), "cz_text");
      if (!text) return false;
      return edit(() => {
        text.setFieldValue(words, "TEXT");
        show(block(id));
        return true;
      }, { together });
    },
    goAfter(id) {
      if (!block(id)?.nextConnection) return false;
      mark = { id, inside: false };
      show(block(id));
      refresh({ follow: true });
      return true;
    },
    // the next block goes where this one is, and this one under it
    goBefore(id) {
      const b = block(id);
      if (!b?.previousConnection) return false;
      const above = b.previousConnection.targetConnection;
      if (!above) mark = { id, before: true };
      else {
        const parent = above.getSourceBlock();
        const input = parent.inputList.find((one) => one.connection === above);
        mark = { id: parent.id, inside: input ? input.name : false };
      }
      show(b);
      refresh({ follow: true });
      return true;
    },
    goInside() {
      place(); // forgets a mark whose block is gone
      const last = stacks().at(-1);
      const id = mark?.id ?? (last ? lastOf(last).id : null);
      if (mark?.inside) return true;
      if (!id || !room(block(id))) return false;
      mark = { id, inside: true };
      refresh({ follow: true });
      return true;
    },
    goOutside() {
      place();
      if (!mark) return false;
      const around = mark.inside ? block(mark.id) : block(mark.id).getSurroundParent();
      if (!around?.nextConnection) return false;
      mark = { id: around.id, inside: false };
      refresh({ follow: true });
      return true;
    },
    move(id, to, { inside = false } = {}) {
      const moved = block(id);
      const target = block(to);
      const connection = inside ? room(target) : target?.nextConnection;
      // not after itself, nor into or behind a block that moves along
      if (!moved?.previousConnection || !connection || target === moved || isWithin(target, moved)) return false;
      return edit(() => {
        moved.unplug(true); // the blocks under it close the gap
        connection.connect(moved.previousConnection);
        mark = { id, inside: false };
        show(moved);
        return true;
      });
    },
    remove(id) {
      const gone = block(id);
      if (!gone) return false;
      return edit(() => {
        const before = gone.getPreviousBlock();
        const around = gone.getSurroundParent();
        mark = before ? { id: before.id, inside: false } : around ? { id: around.id, inside: true } : null;
        gone.dispose(true);
        return true;
      });
    },
    undo() {
      if (!workspace.getUndoStack().length) return false;
      workspace.undo(false);
      group = "";
      refresh({ follow: true });
      return true;
    },
  };

  // inside the moved block (it moves along); the blocks under it stay
  function isWithin(b, moved) {
    for (let parent = b.getSurroundParent(); parent; parent = parent.getSurroundParent()) if (parent === moved) return true;
    return false;
  }
}
