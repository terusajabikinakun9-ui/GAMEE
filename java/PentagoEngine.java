/**
 * Pentago AI Engine — Java Implementation
 * Algoritma Minimax + Alpha-Beta Pruning
 *
 * Kompilasi : javac java/PentagoEngine.java
 * Jalankan  : java -cp java PentagoEngine
 *
 * Kelas utama:
 *   PentagoBoard  — representasi papan 6x6
 *   MoveResult    — hasil gerakan terbaik dengan statistik
 *   MinimaxEngine — implementasi Minimax & Alpha-Beta
 *   PentagoEngine — entry point + demo CLI
 */

import java.util.*;

// ══════════════════════════════════════════════
// MODEL PAPAN
// ══════════════════════════════════════════════

class PentagoBoard {

    static final int EMPTY = 0;
    static final int BLACK = 1;
    static final int WHITE = 2;

    // Koordinat sudut kiri-atas tiap kuadran
    static final int[][] QUAD_ORIGINS = {
        {0, 0},  // Kuadran 0: Atas-Kiri
        {0, 3},  // Kuadran 1: Atas-Kanan
        {3, 0},  // Kuadran 2: Bawah-Kiri
        {3, 3},  // Kuadran 3: Bawah-Kanan
    };

    int[][] grid; // [baris][kolom]

    /** Papan kosong 6x6. */
    PentagoBoard() {
        grid = new int[6][6];
    }

    /** Salin papan. */
    PentagoBoard(PentagoBoard other) {
        grid = new int[6][6];
        for (int r = 0; r < 6; r++)
            grid[r] = Arrays.copyOf(other.grid[r], 6);
    }

    /** Taruh bidak (tidak mengubah state papan ini, return papan baru). */
    PentagoBoard place(int row, int col, int player) {
        PentagoBoard nb = new PentagoBoard(this);
        nb.grid[row][col] = player;
        return nb;
    }

    /**
     * Putar kuadran.
     * @param quad     0-3 (TL, TR, BL, BR)
     * @param direction +1 = CW, -1 = CCW
     */
    PentagoBoard rotate(int quad, int direction) {
        PentagoBoard nb = new PentagoBoard(this);
        int r0 = QUAD_ORIGINS[quad][0];
        int c0 = QUAD_ORIGINS[quad][1];

        // Ambil sub-matrix 3x3
        int[][] sub = new int[3][3];
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
                sub[i][j] = grid[r0 + i][c0 + j];

        // Putar
        if (direction == 1) {   // CW
            for (int i = 0; i < 3; i++)
                for (int j = 0; j < 3; j++)
                    nb.grid[r0 + j][c0 + 2 - i] = sub[i][j];
        } else {                // CCW
            for (int i = 0; i < 3; i++)
                for (int j = 0; j < 3; j++)
                    nb.grid[r0 + 2 - j][c0 + i] = sub[i][j];
        }
        return nb;
    }

    /** Taruh bidak + putar kuadran sekaligus. */
    PentagoBoard applyMove(int row, int col, int quad, int direction, int player) {
        return place(row, col, player).rotate(quad, direction);
    }

    /** Cek apakah sel kosong. */
    boolean isEmpty(int r, int c) {
        return grid[r][c] == EMPTY;
    }

    /** Cek papan penuh. */
    boolean isFull() {
        for (int r = 0; r < 6; r++)
            for (int c = 0; c < 6; c++)
                if (grid[r][c] == EMPTY) return false;
        return true;
    }

    /** Tampilkan papan di konsol. */
    void print() {
        String[] sym = {".", "⚫", "⚪"};
        System.out.println("  0 1 2   3 4 5");
        for (int r = 0; r < 6; r++) {
            System.out.print(r + " ");
            for (int c = 0; c < 6; c++) {
                System.out.print(sym[grid[r][c]] + " ");
                if (c == 2) System.out.print("| ");
            }
            System.out.println();
            if (r == 2) System.out.println("  -------+-------");
        }
    }
}


// ══════════════════════════════════════════════
// STRUKTUR DATA GERAKAN & HASIL
// ══════════════════════════════════════════════

class Move {
    int row, col, quad, direction;

    Move(int row, int col, int quad, int direction) {
        this.row = row;
        this.col = col;
        this.quad = quad;
        this.direction = direction;
    }

    @Override
    public String toString() {
        return String.format("(%d,%d) → Q%d %s", row, col, quad,
                direction == 1 ? "↻ CW" : "↺ CCW");
    }
}

class WinResult {
    String winner;     // "black" | "white" | "draw" | null
    List<int[]> cells; // sel-sel pemenang

    WinResult(String winner, List<int[]> cells) {
        this.winner = winner;
        this.cells = cells;
    }
}

class MoveResult {
    Move bestMove;
    int  value;
    long minimaxNodes;
    long alphabetaNodes;
    int  prunedCount;
    double savingsPct;
    long timeMs;

    @Override
    public String toString() {
        return String.format(
            "Gerakan Terbaik : %s\n" +
            "Nilai Heuristik : %d\n" +
            "Minimax Nodes   : %,d\n" +
            "Alpha-β Nodes   : %,d\n" +
            "Pruned          : %d\n" +
            "Penghematan     : %.1f%%\n" +
            "Waktu AI        : %d ms",
            bestMove, value, minimaxNodes,
            alphabetaNodes, prunedCount, savingsPct, timeMs
        );
    }
}


// ══════════════════════════════════════════════
// EVALUASI & WIN CHECK
// ══════════════════════════════════════════════

class Evaluator {

    /** Semua baris/kolom/diagonal dengan panjang >= 5. */
    static List<List<int[]>> getAllLines() {
        List<List<int[]>> lines = new ArrayList<>();

        // Baris
        for (int r = 0; r < 6; r++) {
            List<int[]> line = new ArrayList<>();
            for (int c = 0; c < 6; c++) line.add(new int[]{r, c});
            lines.add(line);
        }

        // Kolom
        for (int c = 0; c < 6; c++) {
            List<int[]> line = new ArrayList<>();
            for (int r = 0; r < 6; r++) line.add(new int[]{r, c});
            lines.add(line);
        }

        // Diagonal kanan-bawah
        for (int sr = 0; sr <= 1; sr++) {
            for (int sc = 0; sc <= 1; sc++) {
                int len = 6 - Math.max(sr, sc);
                if (len >= 5) {
                    List<int[]> line = new ArrayList<>();
                    for (int i = 0; i < len; i++)
                        line.add(new int[]{sr + i, sc + i});
                    lines.add(line);
                }
            }
        }

        // Diagonal kiri-bawah
        for (int sr = 0; sr <= 1; sr++) {
            for (int sc = 4; sc <= 5; sc++) {
                int len = 6 - Math.max(sr, 5 - sc);
                if (len >= 5) {
                    List<int[]> line = new ArrayList<>();
                    for (int i = 0; i < len; i++)
                        line.add(new int[]{sr + i, sc - i});
                    lines.add(line);
                }
            }
        }

        return lines;
    }

    static final List<List<int[]>> ALL_LINES = getAllLines();

    /** Cek kemenangan. Return WinResult atau null jika belum ada. */
    static WinResult checkWin(PentagoBoard board) {
        boolean blackWin = false, whiteWin = false;
        List<int[]> winCells = new ArrayList<>();

        for (List<int[]> line : ALL_LINES) {
            int[] vals = new int[line.size()];
            for (int i = 0; i < line.size(); i++) {
                int[] rc = line.get(i);
                vals[i] = board.grid[rc[0]][rc[1]];
            }
            for (int s = 0; s <= vals.length - 5; s++) {
                boolean allB = true, allW = true;
                for (int k = s; k < s + 5; k++) {
                    if (vals[k] != PentagoBoard.BLACK) allB = false;
                    if (vals[k] != PentagoBoard.WHITE) allW = false;
                }
                if (allB) { blackWin = true; for (int k = s; k < s+5; k++) winCells.add(line.get(k)); }
                if (allW) { whiteWin = true; for (int k = s; k < s+5; k++) winCells.add(line.get(k)); }
            }
        }

        if (blackWin && whiteWin) return new WinResult("draw", new ArrayList<>());
        if (blackWin) return new WinResult("black", winCells);
        if (whiteWin) return new WinResult("white", winCells);
        if (board.isFull()) return new WinResult("draw", new ArrayList<>());
        return null;
    }

    static final int[] PIECE_SCORES = {0, 1, 4, 16, 64, 256};

    /** Hitung skor heuristik untuk pemain tertentu. */
    static int evaluate(PentagoBoard board, int forPlayer) {
        WinResult result = checkWin(board);
        if (result != null) {
            if (result.winner.equals("draw")) return 0;
            boolean playerWin = (forPlayer == PentagoBoard.BLACK && result.winner.equals("black"))
                             || (forPlayer == PentagoBoard.WHITE && result.winner.equals("white"));
            return playerWin ? 10000 : -10000;
        }

        int score = 0;
        int opp = (forPlayer == PentagoBoard.BLACK) ? PentagoBoard.WHITE : PentagoBoard.BLACK;

        for (List<int[]> line : ALL_LINES) {
            int[] vals = new int[line.size()];
            for (int i = 0; i < line.size(); i++) {
                int[] rc = line.get(i);
                vals[i] = board.grid[rc[0]][rc[1]];
            }
            for (int s = 0; s <= vals.length - 5; s++) {
                int myCount = 0, oppCount = 0;
                for (int k = s; k < s + 5; k++) {
                    if (vals[k] == forPlayer) myCount++;
                    else if (vals[k] == opp) oppCount++;
                }
                if (myCount > 0 && oppCount == 0) score += PIECE_SCORES[myCount];
                else if (oppCount > 0 && myCount == 0) score -= PIECE_SCORES[oppCount];
            }
        }
        return score;
    }
}


// ══════════════════════════════════════════════
// MINIMAX ENGINE
// ══════════════════════════════════════════════

class MinimaxEngine {

    // Statistik untuk perbandingan
    long minimaxNodes;
    long alphabetaNodes;
    int  prunedCount;

    /** Hasilkan semua kemungkinan gerakan. */
    List<Move> getMoves(PentagoBoard board) {
        List<Move> moves = new ArrayList<>();
        for (int r = 0; r < 6; r++)
            for (int c = 0; c < 6; c++)
                if (board.isEmpty(r, c))
                    for (int q = 0; q < 4; q++)
                        for (int d : new int[]{1, -1})
                            moves.add(new Move(r, c, q, d));
        return moves;
    }

    // ── Minimax Murni ────────────────────────

    int minimax(PentagoBoard board, int depth, boolean isMax, int player) {
        minimaxNodes++;
        WinResult result = Evaluator.checkWin(board);
        if (result != null || depth == 0)
            return Evaluator.evaluate(board, player);

        int curPlayer = isMax ? player
                              : (player == PentagoBoard.BLACK ? PentagoBoard.WHITE : PentagoBoard.BLACK);
        List<Move> moves = getMoves(board);

        int best = isMax ? Integer.MIN_VALUE : Integer.MAX_VALUE;
        for (Move m : moves) {
            PentagoBoard nb = board.applyMove(m.row, m.col, m.quad, m.direction, curPlayer);
            int val = minimax(nb, depth - 1, !isMax, player);
            best = isMax ? Math.max(best, val) : Math.min(best, val);
        }
        return best;
    }

    // ── Alpha-Beta Pruning ───────────────────

    int alphabeta(PentagoBoard board, int depth, int alpha, int beta, boolean isMax, int player) {
        alphabetaNodes++;
        WinResult result = Evaluator.checkWin(board);
        if (result != null || depth == 0)
            return Evaluator.evaluate(board, player);

        int curPlayer = isMax ? player
                              : (player == PentagoBoard.BLACK ? PentagoBoard.WHITE : PentagoBoard.BLACK);
        List<Move> moves = getMoves(board);

        int best = isMax ? Integer.MIN_VALUE : Integer.MAX_VALUE;
        for (Move m : moves) {
            PentagoBoard nb = board.applyMove(m.row, m.col, m.quad, m.direction, curPlayer);
            int val = alphabeta(nb, depth - 1, alpha, beta, !isMax, player);

            if (isMax) {
                best = Math.max(best, val);
                alpha = Math.max(alpha, val);
            } else {
                best = Math.min(best, val);
                beta = Math.min(beta, val);
            }

            if (beta <= alpha) {
                prunedCount++;
                break; // Pangkas!
            }
        }
        return best;
    }

    // ── Cari Gerakan Terbaik ─────────────────

    /**
     * Cari gerakan terbaik menggunakan algoritma yang dipilih.
     *
     * @param board   Papan saat ini
     * @param player  BLACK atau WHITE
     * @param depth   Kedalaman pencarian (1-4 disarankan)
     * @param useAB   true = Alpha-Beta, false = Minimax murni
     * @return MoveResult dengan statistik lengkap
     */
    MoveResult getBestMove(PentagoBoard board, int player, int depth, boolean useAB) {
        long startTime = System.currentTimeMillis();

        // Reset statistik
        minimaxNodes = 0;
        alphabetaNodes = 0;
        prunedCount = 0;

        List<Move> moves = getMoves(board);
        if (moves.isEmpty()) return null;

        // ─ Hitung node Minimax murni (untuk perbandingan) ─
        long mmNodesTotal = 0;
        for (int i = 0; i < Math.min(moves.size(), 15); i++) {
            Move m = moves.get(i);
            PentagoBoard nb = board.applyMove(m.row, m.col, m.quad, m.direction, player);
            minimaxNodes = 0;
            minimax(nb, depth - 1, false, player);
            mmNodesTotal += minimaxNodes;
        }
        // Estimasi total (scaling)
        double mmScale = (double) moves.size() / Math.min(moves.size(), 15);
        mmNodesTotal = (long)(mmNodesTotal * mmScale);

        // ─ Jalankan algoritma utama ─
        alphabetaNodes = 0;
        prunedCount = 0;

        Move bestMove = null;
        int bestVal = Integer.MIN_VALUE;
        int alpha = Integer.MIN_VALUE;
        int beta = Integer.MAX_VALUE;

        for (Move m : moves) {
            PentagoBoard nb = board.applyMove(m.row, m.col, m.quad, m.direction, player);
            int val;
            if (useAB) {
                val = alphabeta(nb, depth - 1, alpha, beta, false, player);
                if (val > alpha) alpha = val;
            } else {
                val = minimax(nb, depth - 1, false, player);
            }
            if (val > bestVal) {
                bestVal = val;
                bestMove = m;
            }
        }

        long abNodes = useAB ? alphabetaNodes : minimaxNodes;
        double savings = mmNodesTotal > 0
            ? Math.max(0.0, (1.0 - (double) abNodes / mmNodesTotal) * 100)
            : 0.0;

        MoveResult result = new MoveResult();
        result.bestMove = bestMove;
        result.value = bestVal;
        result.minimaxNodes = mmNodesTotal;
        result.alphabetaNodes = abNodes;
        result.prunedCount = prunedCount;
        result.savingsPct = savings;
        result.timeMs = System.currentTimeMillis() - startTime;
        return result;
    }
}


// ══════════════════════════════════════════════
// ENTRY POINT + DEMO CLI
// ══════════════════════════════════════════════

public class PentagoEngine {

    public static void main(String[] args) {
        System.out.println("╔══════════════════════════════════════╗");
        System.out.println("║   PENTAGO AI Engine — Java Demo      ║");
        System.out.println("║   Minimax + Alpha-Beta Pruning       ║");
        System.out.println("╚══════════════════════════════════════╝\n");

        PentagoBoard board = new PentagoBoard();
        MinimaxEngine engine = new MinimaxEngine();
        int currentPlayer = PentagoBoard.BLACK;
        int depth = 2;
        boolean useAB = true;

        System.out.printf("Kedalaman: %d | Algoritma: %s%n%n",
                depth, useAB ? "Alpha-Beta Pruning" : "Minimax Murni");

        for (int turn = 0; turn < 10; turn++) {
            String pName = currentPlayer == PentagoBoard.BLACK ? "HITAM" : "PUTIH";
            System.out.println("─".repeat(40));
            System.out.printf("Giliran %d — %s%n", turn + 1, pName);
            board.print();
            System.out.println();

            MoveResult result = engine.getBestMove(board, currentPlayer, depth, useAB);
            if (result == null) {
                System.out.println("Tidak ada gerakan tersedia!");
                break;
            }

            board = board.applyMove(
                result.bestMove.row, result.bestMove.col,
                result.bestMove.quad, result.bestMove.direction,
                currentPlayer
            );

            System.out.println("  " + result);
            System.out.println();

            WinResult win = Evaluator.checkWin(board);
            if (win != null) {
                System.out.println("═".repeat(40));
                if (win.winner.equals("draw")) {
                    System.out.println("  Hasil: SERI!");
                } else {
                    System.out.printf("  Hasil: %s MENANG!%n",
                            win.winner.toUpperCase());
                }
                System.out.println("═".repeat(40));
                board.print();
                break;
            }

            currentPlayer = (currentPlayer == PentagoBoard.BLACK)
                    ? PentagoBoard.WHITE : PentagoBoard.BLACK;
        }

        System.out.println("\nDemo selesai.");
    }
}
