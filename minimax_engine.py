"""
Pentago AI Engine — Python Implementation
Algoritma Minimax + Alpha-Beta Pruning

Dapat dijalankan sebagai:
  1. Modul Python standalone
  2. Flask API server (python minimax_engine.py --server)

Endpoint Flask:
  POST /api/best-move   body: { board, player, depth, algo }
  POST /api/evaluate    body: { board }
  GET  /api/health
"""

import copy
import json
import sys
import time
from typing import Optional

# ──────────────────────────────────────────────
# KONSTANTA
# ──────────────────────────────────────────────
EMPTY = 0
BLACK = 1   # Hitam (giliran pertama)
WHITE = 2   # Putih

QUAD_ORIGINS = {
    0: (0, 0),  # Atas-Kiri
    1: (0, 3),  # Atas-Kanan
    2: (3, 0),  # Bawah-Kiri
    3: (3, 3),  # Bawah-Kanan
}


# ──────────────────────────────────────────────
# BOARD UTILITIES
# ──────────────────────────────────────────────

def make_board():
    """Buat papan 6x6 kosong."""
    return [[EMPTY] * 6 for _ in range(6)]


def clone_board(board):
    """Salin papan."""
    return [row[:] for row in board]


def rotate_quadrant(board, quad, direction):
    """
    Putar kuadran 90 derajat.
    direction: +1 = CW (searah jarum jam), -1 = CCW
    """
    nb = clone_board(board)
    r0, c0 = QUAD_ORIGINS[quad]
    sub = [[board[r0+i][c0+j] for j in range(3)] for i in range(3)]

    if direction == 1:  # CW
        rotated = [
            [sub[2][0], sub[1][0], sub[0][0]],
            [sub[2][1], sub[1][1], sub[0][1]],
            [sub[2][2], sub[1][2], sub[0][2]],
        ]
    else:  # CCW
        rotated = [
            [sub[0][2], sub[1][2], sub[2][2]],
            [sub[0][1], sub[1][1], sub[2][1]],
            [sub[0][0], sub[1][0], sub[2][0]],
        ]

    for i in range(3):
        for j in range(3):
            nb[r0 + i][c0 + j] = rotated[i][j]
    return nb


def apply_move(board, row, col, quad, direction, player):
    """Taruh bidak + putar kuadran."""
    nb = clone_board(board)
    nb[row][col] = player
    return rotate_quadrant(nb, quad, direction)


# ──────────────────────────────────────────────
# WIN DETECTION
# ──────────────────────────────────────────────

def get_lines(board):
    """Ambil semua baris, kolom, dan diagonal."""
    lines = []

    # Baris
    for r in range(6):
        lines.append([(r, c) for c in range(6)])

    # Kolom
    for c in range(6):
        lines.append([(r, c) for r in range(6)])

    # Diagonal kanan-bawah
    for start_r in range(2):
        for start_c in range(2):
            diag = [(start_r + i, start_c + i) for i in range(6 - max(start_r, start_c))]
            if len(diag) >= 5:
                lines.append(diag)

    # Diagonal kiri-bawah
    for start_r in range(2):
        for start_c in range(4, 6):
            diag = [(start_r + i, start_c - i) for i in range(6 - max(start_r, 5 - start_c))]
            if len(diag) >= 5:
                lines.append(diag)

    return lines


def check_win(board):
    """
    Cek kondisi menang.
    Return: 'black' | 'white' | 'draw' | None
    """
    black_win = False
    white_win = False
    win_cells = []

    lines = get_lines(board)
    for line in lines:
        vals = [board[r][c] for r, c in line]
        for start in range(len(vals) - 4):
            segment = vals[start:start + 5]
            cells_seg = line[start:start + 5]
            if all(v == BLACK for v in segment):
                black_win = True
                win_cells.extend(cells_seg)
            if all(v == WHITE for v in segment):
                white_win = True
                win_cells.extend(cells_seg)

    if black_win and white_win:
        return {'winner': 'draw', 'cells': []}
    if black_win:
        return {'winner': 'black', 'cells': list(set(win_cells))}
    if white_win:
        return {'winner': 'white', 'cells': list(set(win_cells))}

    # Papan penuh = seri
    if all(board[r][c] != EMPTY for r in range(6) for c in range(6)):
        return {'winner': 'draw', 'cells': []}

    return None


# ──────────────────────────────────────────────
# EVALUASI HEURISTIK
# ──────────────────────────────────────────────

def evaluate(board, for_player):
    """
    Hitung skor papan untuk pemain tertentu.
    Skor positif = menguntungkan for_player.
    """
    result = check_win(board)
    if result:
        if result['winner'] == 'draw':
            return 0
        if result['winner'] == ('black' if for_player == BLACK else 'white'):
            return 10000
        return -10000

    score = 0
    opp = WHITE if for_player == BLACK else BLACK
    piece_scores = [0, 1, 4, 16, 64, 256]

    lines = get_lines(board)
    for line in lines:
        vals = [board[r][c] for r, c in line]
        for start in range(len(vals) - 4):
            segment = vals[start:start + 5]
            my_count = segment.count(for_player)
            opp_count = segment.count(opp)
            if my_count > 0 and opp_count == 0:
                score += piece_scores[my_count]
            elif opp_count > 0 and my_count == 0:
                score -= piece_scores[opp_count]

    return score


# ──────────────────────────────────────────────
# MOVE GENERATION
# ──────────────────────────────────────────────

def get_moves(board):
    """
    Hasilkan semua kemungkinan gerakan.
    Setiap gerakan = (row, col, quad, direction)
    """
    moves = []
    for r in range(6):
        for c in range(6):
            if board[r][c] == EMPTY:
                for q in range(4):
                    for d in [1, -1]:
                        moves.append((r, c, q, d))
    return moves


def order_moves(board, moves, player, depth):
    """Urutkan gerakan untuk meningkatkan pruning (move ordering)."""
    if depth <= 1:
        return moves

    scored = []
    for move in moves:
        r, c, q, d = move
        nb = apply_move(board, r, c, q, d, player)
        score = evaluate(nb, player)
        scored.append((score, move))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [m for _, m in scored]


# ──────────────────────────────────────────────
# MINIMAX
# ──────────────────────────────────────────────

class MinimaxStats:
    """Statistik node untuk perbandingan."""
    def __init__(self):
        self.minimax_nodes = 0
        self.alphabeta_nodes = 0
        self.pruned_count = 0
        self.tree_nodes = []


def minimax(board, depth, is_max, player, stats, tree_node=None):
    """
    Minimax murni tanpa pruning.
    """
    stats.minimax_nodes += 1
    result = check_win(board)

    if result or depth == 0:
        val = evaluate(board, player)
        if tree_node is not None:
            tree_node['value'] = val
            tree_node['terminal'] = True
        return val

    cur_player = player if is_max else (WHITE if player == BLACK else BLACK)
    moves = get_moves(board)

    best = float('-inf') if is_max else float('inf')
    children = []

    for i, (r, c, q, d) in enumerate(moves):
        nb = apply_move(board, r, c, q, d, cur_player)
        child_node = {
            'label': f'r{r}c{c}q{q}{"↻" if d==1 else "↺"}',
            'children': [],
            'pruned': False,
            'value': None
        } if (tree_node is not None and i < 6) else None

        val = minimax(nb, depth - 1, not is_max, player, stats, child_node)

        if child_node is not None:
            children.append(child_node)

        if is_max:
            best = max(best, val)
        else:
            best = min(best, val)

    if tree_node is not None:
        tree_node['value'] = best
        tree_node['children'] = children

    return best


def alphabeta(board, depth, alpha, beta, is_max, player, stats, tree_node=None):
    """
    Minimax dengan Alpha-Beta Pruning.
    """
    stats.alphabeta_nodes += 1
    result = check_win(board)

    if result or depth == 0:
        val = evaluate(board, player)
        if tree_node is not None:
            tree_node['value'] = val
            tree_node['terminal'] = True
        return val

    cur_player = player if is_max else (WHITE if player == BLACK else BLACK)
    moves = get_moves(board)
    moves = order_moves(board, moves, cur_player, depth)

    best = float('-inf') if is_max else float('inf')
    children = []
    pruned = False

    for i, (r, c, q, d) in enumerate(moves):
        if pruned:
            if tree_node is not None and i < 8:
                children.append({
                    'label': 'pruned',
                    'pruned': True,
                    'children': [],
                    'value': None
                })
            continue

        nb = apply_move(board, r, c, q, d, cur_player)
        child_node = {
            'label': f'r{r}c{c}q{q}{"↻" if d==1 else "↺"}',
            'children': [],
            'pruned': False,
            'value': None
        } if (tree_node is not None and i < 8) else None

        val = alphabeta(nb, depth - 1, alpha, beta, not is_max, player, stats, child_node)

        if child_node is not None:
            children.append(child_node)

        if is_max:
            best = max(best, val)
            alpha = max(alpha, val)
        else:
            best = min(best, val)
            beta = min(beta, val)

        if beta <= alpha:
            stats.pruned_count += 1
            if child_node is not None:
                child_node['pruned'] = True
            pruned = True

    if tree_node is not None:
        tree_node['value'] = best
        tree_node['children'] = children

    return best


# ──────────────────────────────────────────────
# BEST MOVE SELECTOR
# ──────────────────────────────────────────────

def get_best_move(board, player, depth=2, algo='alphabeta'):
    """
    Cari gerakan terbaik menggunakan algoritma yang dipilih.

    Returns:
        dict: {
            move: (row, col, quad, direction),
            value: int,
            minimax_nodes: int,
            alphabeta_nodes: int,
            pruned_count: int,
            savings_pct: float,
            tree: dict,
            time_ms: float
        }
    """
    start_time = time.time()
    moves = get_moves(board)
    if not moves:
        return None

    stats = MinimaxStats()
    best_move = None
    best_val = float('-inf')

    # Hitung node Minimax murni (untuk perbandingan)
    mm_stats = MinimaxStats()
    for r, c, q, d in moves[:min(len(moves), 20)]:
        nb = apply_move(board, r, c, q, d, player)
        minimax(nb, depth - 1, False, player, mm_stats)

    # Jalankan algoritma pilihan
    tree_root = {'label': 'ROOT', 'children': [], 'value': None}
    ab_stats = MinimaxStats()
    alpha, beta = float('-inf'), float('inf')

    for i, (r, c, q, d) in enumerate(moves):
        nb = apply_move(board, r, c, q, d, player)
        child_node = {
            'label': f'r{r}c{c}q{q}{"↻" if d==1 else "↺"}',
            'children': [],
            'pruned': False,
            'value': None
        } if i < 8 else None

        if algo == 'alphabeta':
            val = alphabeta(nb, depth - 1, alpha, beta, False, player, ab_stats, child_node)
            if val > alpha:
                alpha = val
        else:
            val = minimax(nb, depth - 1, False, player, ab_stats, child_node)

        if child_node:
            tree_root['children'].append(child_node)

        if val > best_val:
            best_val = val
            best_move = (r, c, q, d)

    mm_nodes = mm_stats.minimax_nodes
    ab_nodes = ab_stats.alphabeta_nodes if algo == 'alphabeta' else ab_stats.minimax_nodes
    savings = round((1 - ab_nodes / mm_nodes) * 100, 1) if mm_nodes > 0 else 0.0
    elapsed = round((time.time() - start_time) * 1000, 2)

    return {
        'move': {
            'row': best_move[0],
            'col': best_move[1],
            'quad': best_move[2],
            'direction': best_move[3]
        },
        'value': best_val,
        'minimax_nodes': mm_nodes,
        'alphabeta_nodes': ab_nodes,
        'pruned_count': ab_stats.pruned_count,
        'savings_pct': savings,
        'tree': tree_root,
        'time_ms': elapsed
    }


# ──────────────────────────────────────────────
# FLASK API SERVER (opsional)
# ──────────────────────────────────────────────

def run_server():
    try:
        from flask import Flask, request, jsonify
        from flask_cors import CORS
    except ImportError:
        print("Install Flask dulu: pip install flask flask-cors")
        sys.exit(1)

    app = Flask(__name__)
    CORS(app)

    @app.route('/api/health', methods=['GET'])
    def health():
        return jsonify({'status': 'ok', 'engine': 'Pentago Minimax v1.0'})

    @app.route('/api/best-move', methods=['POST'])
    def best_move():
        data = request.get_json()
        board = data.get('board')
        player = data.get('player', BLACK)
        depth = min(int(data.get('depth', 2)), 4)
        algo = data.get('algo', 'alphabeta')

        result = get_best_move(board, player, depth, algo)
        if not result:
            return jsonify({'error': 'Tidak ada gerakan tersedia'}), 400
        return jsonify(result)

    @app.route('/api/evaluate', methods=['POST'])
    def evaluate_board():
        data = request.get_json()
        board = data.get('board')
        player = data.get('player', BLACK)
        result = check_win(board)
        score = evaluate(board, player)
        return jsonify({'win': result, 'score': score})

    print("Pentago API Server berjalan di http://localhost:5000")
    app.run(debug=True, port=5000)


# ──────────────────────────────────────────────
# CLI DEMO
# ──────────────────────────────────────────────

def print_board(board):
    symbols = {EMPTY: '.', BLACK: '⚫', WHITE: '⚪'}
    print("  0 1 2   3 4 5")
    for r in range(6):
        row_str = f"{r} "
        for c in range(6):
            row_str += symbols[board[r][c]] + ' '
            if c == 2:
                row_str += '| '
        print(row_str)
        if r == 2:
            print("  ------+-------")


def demo():
    """Demo: AI vs AI selama 3 giliran."""
    print("=" * 40)
    print("  PENTAGO — Demo AI vs AI")
    print("=" * 40)

    board = make_board()
    current = BLACK

    for turn in range(6):
        player_name = "HITAM" if current == BLACK else "PUTIH"
        print(f"\nGiliran {turn + 1} — {player_name}")
        print_board(board)

        result = get_best_move(board, current, depth=2, algo='alphabeta')
        if not result:
            print("Tidak ada gerakan!")
            break

        m = result['move']
        board = apply_move(board, m['row'], m['col'], m['quad'], m['direction'], current)

        dir_str = "↻ CW" if m['direction'] == 1 else "↺ CCW"
        print(f"  Gerakan: ({m['row']},{m['col']}) → Kuadran {m['quad']} {dir_str}")
        print(f"  Minimax nodes : {result['minimax_nodes']:,}")
        print(f"  Alpha-β nodes : {result['alphabeta_nodes']:,}")
        print(f"  Penghematan   : {result['savings_pct']}%")
        print(f"  Waktu AI      : {result['time_ms']} ms")

        win = check_win(board)
        if win:
            print(f"\nHasil: {win['winner'].upper()} MENANG!")
            print_board(board)
            break

        current = WHITE if current == BLACK else BLACK

    print("\nDemo selesai.")


if __name__ == '__main__':
    if '--server' in sys.argv:
        run_server()
    else:
        demo()
