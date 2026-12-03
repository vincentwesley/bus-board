// Boards remembered on this device (localStorage only, never sent anywhere).
import { BOARDS_KEY, readBoards, type SavedBoard } from "../common";

const write = (list: SavedBoard[]) => {
  try {
    localStorage.setItem(BOARDS_KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: the links on screen still work */
  }
};
export const saveBoard = (b: SavedBoard) => write([b, ...readBoards().filter((x) => x.boardId !== b.boardId)]);
export const removeBoard = (boardId: string) => write(readBoards().filter((x) => x.boardId !== boardId));
