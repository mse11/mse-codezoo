// Hands the microphone's sound to listen.js in pieces of 20 ms (320 samples at 16 kHz).
class Pieces extends AudioWorkletProcessor {
  piece = new Float32Array(320);
  at = 0;
  process([input]) {
    for (const v of input[0] || []) {
      this.piece[this.at++] = v;
      if (this.at === this.piece.length) {
        this.port.postMessage(this.piece, [this.piece.buffer]);
        this.piece = new Float32Array(320);
        this.at = 0;
      }
    }
    return true;
  }
}
registerProcessor("pieces", Pieces);
