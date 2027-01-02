// What the commands (commands.js) do to the blocks: adding at a mark, moving, changing a
// number, deleting. Every command is one step for undo. The mark, a line in the program,
// shows where the next block goes; without one being set it is the end of the program.

const Blockly = window.Blockly;

// The yellow outline on this block. With the keyboard in the blocks (one was clicked) Blockly's own
// focus goes there too, or Delete would remove the clicked block, not the outlined one; from
// anywhere else (the code, a menu) the keyboard stays where it is.
export function selectBlock(b) {
  if (b.workspace.getInjectionDiv().contains(document.activeElement)) Blockly.common.setSelected(b);
  else b.select?.();
}

// workspace: the blocks; stateOf(key): a palette entry as a block's saved state, or null when
// the level doesn't have it; at(line): the id of the block with this code line; describe(block);
// history(): the page's own undo and redo, if it has one (blocks.js)
export function createEditor({ workspace, container, stateOf, at, describe, history = () => null }) {
  let mark = null; // {id, inside}: after this block, or first inside it ("ELSE": in that part of it);
  // {id, before: true}: before the first block of the program, which has nothing above it
  let group = ""; // the undo step of the last command, for a number that follows it
  let shown = false;
  let picked = []; // the blocks lit up by "riadok 3" or "riadky 2 až 5"
  let lit = null; // the current line's block, lit softly while nothing is picked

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
  // The text a child can change in this block: what it says ("cz_text"), else its own first text
  // field (a name, a note), else that of a block put in it. {block, name}, or null
  const textIn = (b) => {
    const said = valueIn(b, "cz_text");
    if (said) return { block: said, name: "TEXT" };
    const own = (one) => {
      const field = [...(one?.getFields() || [])].find((f) => f instanceof Blockly.FieldTextInput && !(f instanceof Blockly.FieldNumber) && f.isVisible());
      return field ? { block: one, name: field.name } : null;
    };
    const values = (b?.inputList || []).filter((input) => input.connection?.type === Blockly.inputs.inputTypes.VALUE);
    return own(b) || values.map((input) => own(input.connection.targetBlock())).find(Boolean) || null;
  };
  // said words as a field takes them: a text as it is, a name as Python writes one
  // ("zlatý kľúč" -> zlaty_kluc); null when nothing is left
  const FREE_TEXT = /^(TEXT|T\d)$/;
  const written = (words, name) =>
    FREE_TEXT.test(name)
      ? words
      : words.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[_\d]+|_+$/g, "") || null;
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
    selectBlock(b);
    const root = b.getSvgRoot?.();
    root?.classList.add("cz-wiggle");
    setTimeout(() => root?.classList.remove("cz-wiggle"), 700);
  }

  // the current line: the block the mark is after (or inside, or before), else the program's last
  function current() {
    place(); // forgets a mark whose block is gone
    if (mark) return mark.id;
    const last = stacks().at(-1);
    return last ? lastOf(last).id : null;
  }
  function draw() {
    const now = shown && !picked.length ? current() : null;
    if (now !== lit) {
      block(lit)?.getSvgRoot?.()?.classList.remove("cz-current");
      lit = now;
      block(lit)?.getSvgRoot?.()?.classList.add("cz-current");
    }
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
    // the blocks "riadok 3" or "riadky 2 až 5" picked light up until others are (null: none)
    pick(first, last = first) {
      for (const id of picked) block(id)?.getSvgRoot?.()?.classList.remove("cz-picked");
      picked = first && block(first) ? chain(block(first), block(last))?.map((b) => b.id) || [] : [];
      for (const id of picked) block(id).getSvgRoot?.()?.classList.add("cz-picked");
      if (picked.length) show(block(picked[0]));
      refresh({ follow: true });
    },
    // the blocks from one to another, one under the other in one row: [first, last] ids, or null.
    // The last may be inside a block of the row (a loop's line): then that block is the last.
    range(first, last) {
      const from = block(first);
      let to = block(last);
      if (!from || !to) return null;
      for (let b = from; b; b = b.getNextBlock()) if (b === to || isWithin(to, b)) return [first, b.id];
      return null;
    },
    takesText: (id) => textIn(block(id)) !== null,
    // the text box of a "say" opens for typing: a voice can't spell a text
    editText(id) {
      const text = textIn(block(id));
      if (!text) return false;
      show(block(id));
      text.block.getField(text.name).showEditor();
      return true;
    },
    // the box for typing that editText opened: still there; closed, with what was typed kept
    typing: () => Blockly.WidgetDiv.isVisible(),
    stopTyping: () => Blockly.WidgetDiv.hide(),
    removeRange(first, last) {
      const blocks = chain(block(first), block(last));
      if (!blocks) return false;
      return edit(() => {
        const before = blocks[0].getPreviousBlock();
        const around = blocks[0].getSurroundParent();
        detach(blocks);
        mark = before ? { id: before.id, inside: false } : around ? { id: around.id, inside: true } : null;
        blocks[0].dispose(false); // and the rest of the row, which hangs under it
        return true;
      });
    },
    moveRange(first, last, to, { inside = false } = {}) {
      const blocks = chain(block(first), block(last));
      const target = block(to);
      const connection = inside ? room(target) : target?.nextConnection;
      if (!blocks || !blocks[0].previousConnection || !connection || blocks.some((b) => b === target || isWithin(target, b))) return false;
      return edit(() => {
        detach(blocks);
        connection.connect(blocks[0].previousConnection); // what was there goes under the last one
        mark = { id: last, inside: false };
        show(blocks[0]);
        return true;
      });
    },
    // the blocks in place of other blocks (a row, "riadky 6 až 8"), which are gone: neither may
    // be inside the other
    replaceRange(first, last, from, to) {
      const blocks = chain(block(first), block(last));
      const gone = chain(block(from), block(to));
      if (!blocks || !gone || !blocks[0].previousConnection) return false;
      const apart = (a, b) => a.every((x) => b.every((y) => x !== y && !isWithin(x, y) && !isWithin(y, x)));
      if (!apart(blocks, gone)) return false;
      return edit(() => {
        detach(blocks);
        const above = gone[0].previousConnection?.targetConnection;
        const { x, y } = gone[0].getRelativeToSurfaceXY();
        const after = gone.at(-1).getNextBlock();
        detach(gone);
        gone[0].dispose(false);
        if (above) above.connect(blocks[0].previousConnection); // what was under them goes under the last
        else {
          blocks[0].moveTo(new Blockly.utils.Coordinate(x, y));
          if (after) blocks.at(-1).nextConnection.connect(after.previousConnection);
        }
        mark = { id: last, inside: false };
        show(blocks[0]);
        return true;
      });
    },
    // the blocks go inside a new block ("opakuj", "ak", "kým") in their place: its id
    wrap(first, last, key) {
      const blocks = chain(block(first), block(last));
      const state = stateOf(key);
      if (!blocks || !state) return null;
      const [top] = blocks;
      const end = blocks.at(-1);
      return edit(() => {
        const around = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
        if (!room(around)) {
          around.dispose(false);
          return null;
        }
        const above = top.previousConnection?.targetConnection;
        const after = end.getNextBlock();
        const { x, y } = top.getRelativeToSurfaceXY();
        after?.previousConnection.disconnect();
        if (above) top.previousConnection.disconnect();
        if (above) above.connect(around.previousConnection);
        else around.moveTo(new Blockly.utils.Coordinate(x, y));
        room(around).connect(top.previousConnection);
        if (after) around.nextConnection.connect(after.previousConnection);
        mark = { id: around.id, inside: false };
        show(around);
        return around.id;
      });
    },
    // a copy of the blocks right under them: the ids of the copy's first and last block
    duplicate(first, last) {
      const blocks = chain(block(first), block(last));
      if (!blocks || !blocks.at(-1).nextConnection) return null;
      return edit(() => {
        let connection = blocks.at(-1).nextConnection;
        let firstCopy = null;
        for (const b of blocks) {
          const state = Blockly.serialization.blocks.save(b, { addCoordinates: false, addNextBlocks: false, saveIds: false });
          const copy = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
          connection.connect(copy.previousConnection); // what was there goes under the copy
          connection = copy.nextConnection;
          firstCopy ??= copy;
        }
        const lastCopy = connection.getSourceBlock();
        mark = { id: lastCopy.id, inside: false };
        show(firstCopy);
        return [firstCopy.id, lastCopy.id];
      });
    },
    // another block in this one's place: the number, the question and the blocks inside stay
    // where the new one has room for them. The new block's id.
    replace(id, key) {
      const old = block(id);
      const state = stateOf(key);
      if (!old?.previousConnection || !state) return null;
      return edit(() => {
        const added = Blockly.serialization.blocks.append(state, workspace, { recordUndo: true });
        if (!added.previousConnection) {
          added.dispose(false);
          return null;
        }
        const oldNumber = numberIn(old);
        const newNumber = numberIn(added);
        if (oldNumber && newNumber) newNumber.setFieldValue(oldNumber.getFieldValue("NUM"), "NUM");
        const question = old.getInput("COND")?.connection?.targetBlock();
        const socket = added.getInput("COND")?.connection;
        if (question && socket) {
          question.outputConnection.disconnect();
          socket.targetBlock()?.dispose(false);
          socket.connect(question.outputConnection);
        }
        const above = old.previousConnection.targetConnection;
        const after = old.getNextBlock();
        const { x, y } = old.getRelativeToSurfaceXY();
        after?.previousConnection.disconnect();
        // the blocks inside: into the new one's room of the same name, else under it
        const homeless = [];
        for (const input of old.inputList) {
          const inner = input.connection?.type === Blockly.inputs.inputTypes.STATEMENT && input.connection.targetBlock();
          if (!inner) continue;
          inner.previousConnection.disconnect();
          const into = room(added, input.name) || (input.name === "DO" ? room(added) : null);
          if (into && !into.targetBlock()) into.connect(inner.previousConnection);
          else homeless.push(inner);
        }
        if (above) {
          old.previousConnection.disconnect();
          above.connect(added.previousConnection);
        } else added.moveTo(new Blockly.utils.Coordinate(x, y));
        let end = added;
        for (const inner of homeless) {
          end.nextConnection.connect(inner.previousConnection);
          end = lastOf(inner);
        }
        if (after) end.nextConnection.connect(after.previousConnection);
        old.dispose(false);
        mark = { id: added.id, inside: false };
        show(added);
        return added.id;
      });
    },
    current,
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
      const text = textIn(block(id));
      const value = text && written(words, text.name);
      if (!value) return false;
      return edit(() => {
        text.block.setFieldValue(value, text.name);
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
      const own = history();
      if (own ? !own.undo() : !workspace.getUndoStack().length) return false;
      if (!own) workspace.undo(false);
      group = "";
      refresh({ follow: true });
      return true;
    },
    // the change undo() took back, done again; a new change leaves none to do again
    redo() {
      const own = history();
      if (own ? !own.redo() : !workspace.getRedoStack().length) return false;
      if (!own) workspace.undo(true);
      group = "";
      refresh({ follow: true });
      return true;
    },
  };

  // the blocks from first to last in one row, or null
  function chain(first, last) {
    const blocks = [];
    for (let b = first; b; b = b.getNextBlock()) {
      blocks.push(b);
      if (b === last) return blocks;
    }
    return null;
  }
  // the row taken out of the program, the blocks above and under it joined
  function detach(blocks) {
    const [top] = blocks;
    const above = top.previousConnection?.targetConnection;
    const after = blocks.at(-1).getNextBlock();
    const { x, y } = top.getRelativeToSurfaceXY();
    after?.previousConnection.disconnect();
    if (above) top.previousConnection.disconnect();
    if (after) {
      if (above) above.connect(after.previousConnection);
      else after.moveTo(new Blockly.utils.Coordinate(x, y));
    }
  }
  // inside the moved block (it moves along); the blocks under it stay
  function isWithin(b, moved) {
    for (let parent = b.getSurroundParent(); parent; parent = parent.getSurroundParent()) if (parent === moved) return true;
    return false;
  }
}
