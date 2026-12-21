"""Stockfish pass over recent games. Writes analysis.json.

Classification uses drop in win chance (Lichess-style) so that +8 -> +5 is not a "blunder";
centipawn loss is also kept (capped at 1000) for average-CPL stats.
"""
import io, json, math, sys
from concurrent.futures import ProcessPoolExecutor
import chess, chess.engine, chess.pgn

USER = "magmuscarlsun"
DEPTH = int(sys.argv[1]) if len(sys.argv) > 1 else 16
ENGINE = "/opt/homebrew/bin/stockfish"
VALUES = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}


def win_chance(cp):  # -1..1 from mover-agnostic POV
    return 2 / (1 + math.exp(-0.00368208 * cp)) - 1


def cp_of(score, pov):
    return score.pov(pov).score(mate_score=10000)


def material(board):
    return sum(len(board.pieces(p, c)) * v for p, v in VALUES.items() for c in chess.COLORS)


def phase(board, ply):
    if ply < 24:
        return "opening"
    pawns = len(board.pieces(chess.PAWN, chess.WHITE)) + len(board.pieces(chess.PAWN, chess.BLACK))
    return "endgame" if material(board) - pawns <= 26 else "middlegame"  # non-pawn material <= ~2R+2 minors


def label(drop):
    if drop >= 0.3:
        return "blunder"
    if drop >= 0.2:
        return "mistake"
    if drop >= 0.1:
        return "inaccuracy"
    return None


def analyse_game(g):
    game = chess.pgn.read_game(io.StringIO(g["pgn"]))
    color = chess.WHITE if g["white"]["username"].lower() == USER else chess.BLACK
    side = "white" if color else "black"
    opp = "black" if color else "white"
    engine = chess.engine.SimpleEngine.popen_uci(ENGINE)
    engine.configure({"Threads": 1, "Hash": 64})
    limit = chess.engine.Limit(depth=DEPTH)
    board = game.board()
    nodes = list(game.mainline())
    info = engine.analyse(board, limit)
    moves = []
    for ply, node in enumerate(nodes):
        mover = board.turn
        before = info
        fen = board.fen()
        san = board.san(node.move)
        best = before.get("pv", [None])[0]
        best_san = board.san(best) if best else None
        pv_san = []
        if before.get("pv"):
            b2 = board.copy()
            for m in before["pv"][:6]:
                pv_san.append(b2.san(m)); b2.push(m)
        captured = board.piece_at(node.move.to_square)
        board.push(node.move)
        info = engine.analyse(board, limit) if not board.is_game_over() else None
        cb = cp_of(before["score"], mover)
        if info is None:
            ca = 10000 if board.is_checkmate() else 0
        else:
            ca = cp_of(info["score"], mover)
        drop = max(0.0, (win_chance(cb) - win_chance(ca)) / 2)  # 0..1 scale
        reply = info.get("pv", [None])[0] if info else None
        reply_capture = None
        if reply is not None and board.is_capture(reply):
            p = board.piece_at(reply.to_square)
            reply_capture = chess.piece_name(p.piece_type) if p else "pawn"
        moves.append({
            "ply": ply, "move_no": ply // 2 + 1, "mover": "user" if mover == color else "opp",
            "fen": fen, "san": san, "best": best_san, "pv": pv_san,
            "cp_before": cb, "cp_after": ca, "cpl": max(0, min(cb, 1000) - min(ca, 1000)) if node.move != best else 0,
            "win_drop": round(drop * 2, 3), "label": label(drop * 2) if node.move != best else None,
            "clock": node.clock(), "phase": phase(chess.Board(fen), ply),
            "best_reply_captures": reply_capture, "captured": chess.piece_name(captured.piece_type) if captured else None,
            "mate_before": before["score"].pov(mover).mate(),
        })
    engine.quit()
    h = game.headers
    return {
        "url": g["url"], "end_time": g["end_time"], "color": side,
        "result": g[side]["result"], "opp_result": g[opp]["result"],
        "my_rating": g[side]["rating"], "opp_rating": g[opp]["rating"], "opp": g[opp]["username"],
        "eco": h.get("ECO"), "opening": h.get("ECOUrl", "").rsplit("/", 1)[-1],
        "termination": h.get("Termination"), "moves": moves,
    }


if __name__ == "__main__":
    games = json.load(open("data/recent.json"))
    out = []
    with ProcessPoolExecutor(max_workers=8) as ex:
        for i, r in enumerate(ex.map(analyse_game, games), 1):
            out.append(r)
            print(f"{i}/{len(games)}", flush=True)
    json.dump(out, open("analysis.json", "w"))
    print("done")
