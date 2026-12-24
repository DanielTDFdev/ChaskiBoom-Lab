import { Chess } from "chess-classic";
import { bestAt } from "./search";
self.onmessage = ({ data: { id, fen, depth } }) =>
  self.postMessage({ id, m: bestAt(new Chess(fen), depth) });
