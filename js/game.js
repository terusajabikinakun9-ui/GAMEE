// ══════════════════════════════════════════════════════════════
// PENTAGO GAME ENGINE
// ══════════════════════════════════════════════════════════════

// Board: 6x6 grid. 0=empty, 1=black, 2=white
// Quadrants: 0=TL, 1=TR, 2=BL, 3=BR

const EMPTY=0, BLACK=1, WHITE=2;

let board = Array(6).fill(null).map(()=>Array(6).fill(EMPTY));
let currentTurn = BLACK; // black goes first
let phase = 'place'; // 'place' | 'rotate'
let gameOver = false;
let gameMode = 'hvai'; // 'hvai' | 'hvh'
let aiAlgo = 'alphabeta'; // 'minimax' | 'alphabeta'
let searchDepth = 2;
let humanIsBlack = true; // if false, human is white (AI goes first)
let scores = {black:0, white:0};
let moveLog = [];
let lastPlacedCell = null;
let lastAIMove = null;

// Node counters
let totalMinimaxNodes = 0;
let totalABNodes = 0;
let lastMMNodes = 0;
let lastABNodes = 0;
let lastPrunedCount = 0;

// Game tree data for visualization
let treeData = null;

// ── Quadrant coordinate mapping ──
// Quadrant 0: rows 0-2, cols 0-2
// Quadrant 1: rows 0-2, cols 3-5
// Quadrant 2: rows 3-5, cols 0-2
// Quadrant 3: rows 3-5, cols 3-5

function quadrantOrigin(q) {
  return q < 2 ? {r:0, c: q*3} : {r:3, c:(q-2)*3};
}

function boardToQuadCell(row, col) {
  const q = (row<3?0:2)+(col<3?0:1);
  const o = quadrantOrigin(q);
  return {q, qr: row-o.r, qc: col-o.c};
}

function cloneBoard(b) { return b.map(r=>[...r]); }

function rotateQuadrantMatrix(b, q, dir) {
  // dir: 1=CW, -1=CCW
  const nb = cloneBoard(b);
  const {r,c} = quadrantOrigin(q);
  const sub = [[b[r][c],b[r][c+1],b[r][c+2]],
                [b[r+1][c],b[r+1][c+1],b[r+1][c+2]],
                [b[r+2][c],b[r+2][c+1],b[r+2][c+2]]];
  let rotated;
  if(dir===1) { // CW
    rotated = [[sub[2][0],sub[1][0],sub[0][0]],
               [sub[2][1],sub[1][1],sub[0][1]],
               [sub[2][2],sub[1][2],sub[0][2]]];
  } else { // CCW
    rotated = [[sub[0][2],sub[1][2],sub[2][2]],
               [sub[0][1],sub[1][1],sub[2][1]],
               [sub[0][0],sub[1][0],sub[2][0]]];
  }
  for(let i=0;i<3;i++) for(let j=0;j<3;j++) nb[r+i][c+j]=rotated[i][j];
  return nb;
}

// ── Win Detection ──
function checkWin(b) {
  const lines = getLines(b);
  let blackWin=false, whiteWin=false;
  let winCells = [];
  for(const {cells,vals} of lines) {
    for(let s=0;s<=vals.length-5;s++){
      const slice=vals.slice(s,s+5);
      if(slice.every(v=>v===BLACK)){ blackWin=true; winCells=[...winCells,...cells.slice(s,s+5)]; }
      if(slice.every(v=>v===WHITE)){ whiteWin=true; winCells=[...winCells,...cells.slice(s,s+5)]; }
    }
  }
  if(blackWin&&whiteWin) return {winner:'draw', cells:[]};
  if(blackWin) return {winner:'black', cells:winCells};
  if(whiteWin) return {winner:'white', cells:winCells};
  const full=b.every(r=>r.every(c=>c!==EMPTY));
  if(full) return {winner:'draw', cells:[]};
  return null;
}

function getLines(b) {
  const lines=[];
  // Rows
  for(let r=0;r<6;r++){
    lines.push({cells:Array.from({length:6},(_,c)=>({r,c})),vals:b[r].slice()});
  }
  // Cols
  for(let c=0;c<6;c++){
    lines.push({cells:Array.from({length:6},(_,r)=>({r,c})),vals:b.map(row=>row[c])});
  }
  // Diagonals (need length >= 5)
  for(let r=0;r<=1;r++) for(let c=0;c<=1;c++){
    const len=6-Math.max(r,c);
    if(len>=5){
      lines.push({
        cells:Array.from({length:len},(_,i)=>({r:r+i,c:c+i})),
        vals:Array.from({length:len},(_,i)=>b[r+i][c+i])
      });
    }
  }
  for(let r=0;r<=1;r++) for(let c=4;c<=5;c++){
    const len=6-Math.max(r,5-c);
    if(len>=5){
      lines.push({
        cells:Array.from({length:len},(_,i)=>({r:r+i,c:c-i})),
        vals:Array.from({length:len},(_,i)=>b[r+i][c-i])
      });
    }
  }
  return lines;
}

// ── Evaluation ──
function evaluate(b, forPlayer) {
  const result = checkWin(b);
  if(result){
    if(result.winner==='draw') return 0;
    if(result.winner==='black') return forPlayer===BLACK ? 10000 : -10000;
    return forPlayer===WHITE ? 10000 : -10000;
  }
  let score=0;
  const lines=getLines(b);
  for(const {vals} of lines){
    for(let s=0;s<=vals.length-5;s++){
      const slice=vals.slice(s,s+5);
      const bCount=slice.filter(v=>v===BLACK).length;
      const wCount=slice.filter(v=>v===WHITE).length;
      if(bCount>0&&wCount===0){
        const pts=[0,1,4,16,64,256][bCount];
        score += forPlayer===BLACK?pts:-pts;
      }
      if(wCount>0&&bCount===0){
        const pts=[0,1,4,16,64,256][wCount];
        score += forPlayer===WHITE?pts:-pts;
      }
    }
  }
  return score;
}

// ── Move Generation ──
function getMoves(b, player) {
  const moves=[];
  for(let r=0;r<6;r++) for(let c=0;c<6;c++){
    if(b[r][c]===EMPTY){
      for(let q=0;q<4;q++) for(let d of [1,-1]){
        moves.push({r,c,q,d});
      }
    }
  }
  return moves;
}

function applyMove(b, move, player) {
  const nb = cloneBoard(b);
  nb[move.r][move.c] = player;
  return rotateQuadrantMatrix(nb, move.q, move.d);
}

// ── Minimax ──
let mmNodeCount=0, abNodeCount=0, prunedCount=0;
let treeNodes=[];

function minimax(b, depth, isMax, player, treeNode) {
  mmNodeCount++;
  const result=checkWin(b);
  if(result||depth===0){
    const val=evaluate(b,player);
    if(treeNode){ treeNode.value=val; treeNode.terminal=true; }
    return val;
  }
  const moves=getMoves(b, isMax?player:(player===BLACK?WHITE:BLACK));
  const curPlayer=isMax?player:(player===BLACK?WHITE:BLACK);
  let best=isMax?-Infinity:Infinity;
  const children=[];
  const maxChildren=Math.min(moves.length,8); // limit for tree vis
  for(let i=0;i<moves.length;i++){
    const m=moves[i];
    const nb=applyMove(b,m,curPlayer);
    const childNode= i<maxChildren ? {label:`r${m.r}c${m.c}q${m.q}${m.d>0?'↻':'↺'}`,children:[],pruned:false} : null;
    const val=minimax(nb,depth-1,!isMax,player,childNode);
    if(childNode) children.push(childNode);
    if(isMax){ if(val>best) best=val; }
    else { if(val<best) best=val; }
  }
  if(treeNode){ treeNode.value=best; treeNode.children=children; }
  return best;
}

function alphabeta(b, depth, alpha, beta, isMax, player, treeNode) {
  abNodeCount++;
  const result=checkWin(b);
  if(result||depth===0){
    const val=evaluate(b,player);
    if(treeNode){ treeNode.value=val; treeNode.terminal=true; }
    return val;
  }
  const curPlayer=isMax?player:(player===BLACK?WHITE:BLACK);
  const moves=getMoves(b,curPlayer);
  let best=isMax?-Infinity:Infinity;
  const children=[];
  const maxChildren=Math.min(moves.length,8);
  for(let i=0;i<moves.length;i++){
    const m=moves[i];
    const nb=applyMove(b,m,curPlayer);
    const childNode= i<maxChildren ? {label:`r${m.r}c${m.c}q${m.q}${m.d>0?'↻':'↺'}`,children:[],pruned:false} : null;
    const val=alphabeta(nb,depth-1,alpha,beta,!isMax,player,childNode);
    if(childNode) children.push(childNode);
    if(isMax){
      if(val>best) best=val;
      if(val>alpha) alpha=val;
      if(beta<=alpha){
        prunedCount++;
        if(childNode) childNode.pruned=true;
        // Mark remaining as pruned
        for(let j=i+1;j<Math.min(moves.length,maxChildren);j++){
          children.push({label:'pruned',pruned:true,children:[],value:null});
        }
        break;
      }
    } else {
      if(val<best) best=val;
      if(val<beta) beta=val;
      if(beta<=alpha){
        prunedCount++;
        if(childNode) childNode.pruned=true;
        for(let j=i+1;j<Math.min(moves.length,maxChildren);j++){
          children.push({label:'pruned',pruned:true,children:[],value:null});
        }
        break;
      }
    }
  }
  if(treeNode){ treeNode.value=best; treeNode.children=children; }
  return best;
}

function getBestMove(b, player) {
  const moves=getMoves(b,player);
  if(!moves.length) return null;
  let best=null, bestVal=-Infinity;
  mmNodeCount=0; abNodeCount=0; prunedCount=0;
  const rootNode={label:'ROOT',children:[],value:null};
  
  // Run minimax to count nodes
  const mmRoot={label:'ROOT',children:[],value:null};
  for(const m of moves){
    const nb=applyMove(b,m,player);
    const childMM={label:`m`,children:[],pruned:false};
    minimax(nb,searchDepth-1,false,player,childMM);
    mmRoot.children.push(childMM);
  }
  lastMMNodes=mmNodeCount;
  
  // Reset and run alpha-beta
  abNodeCount=0; prunedCount=0;
  let alpha=-Infinity, beta=Infinity;
  for(let i=0;i<moves.length;i++){
    const m=moves[i];
    const nb=applyMove(b,m,player);
    const childAB= i<8 ? {label:`r${m.r}c${m.c}q${m.q}${m.d>0?'↻':'↺'}`,children:[],pruned:false} : null;
    let val;
    if(aiAlgo==='alphabeta'){
      val=alphabeta(nb,searchDepth-1,-Infinity,Infinity,false,player,childAB);
    } else {
      mmNodeCount-=lastMMNodes; // recount
      val=minimax(nb,searchDepth-1,false,player,childAB);
    }
    if(childAB) rootNode.children.push(childAB);
    if(val>bestVal){ bestVal=val; best=m; }
    if(aiAlgo==='alphabeta'){
      if(val>alpha){ alpha=val; }
    }
  }
  lastABNodes = aiAlgo==='alphabeta' ? abNodeCount : lastMMNodes;
  lastPrunedCount=prunedCount;
  
  totalMinimaxNodes+=lastMMNodes;
  totalABNodes+=lastABNodes;
  
  treeData=rootNode;
  return best;
}

// ══════════════════════════════════════════════════════════════
// UI RENDERING
// ══════════════════════════════════════════════════════════════

function renderBoard() {
  for(let q=0;q<4;q++){
    const el=document.getElementById(`q-${q}`);
    el.innerHTML='';
    const {r:or,c:oc}=quadrantOrigin(q);
    for(let qr=0;qr<3;qr++) for(let qc=0;qc<3;qc++){
      const row=or+qr, col=oc+qc;
      const val=board[row][col];
      const cell=document.createElement('div');
      cell.className='cell'+(val?` occupied`:'');
      cell.dataset.row=row; cell.dataset.col=col;
      if(val){
        const piece=document.createElement('div');
        piece.className=`piece ${val===BLACK?'black':'white'}`;
        if(lastAIMove&&lastAIMove.r===row&&lastAIMove.c===col){
          piece.classList.add('ai-move');
          setTimeout(()=>piece.classList.remove('ai-move'),600);
          lastAIMove=null;
        }
        cell.appendChild(piece);
      }
      if(!gameOver && phase==='place' && !val && isHumanTurn()) {
        cell.onclick=()=>placeAt(row,col);
      }
      el.appendChild(cell);
    }
  }
  updateRotControls();
  highlightWinCells();
}

function updateRotControls(){
  for(let q=0;q<4;q++){
    const rc=document.getElementById(`rc-${q}`);
    const show = !gameOver && phase==='rotate' && isHumanTurn();
    rc.className='rotation-controls'+(show?' active':'');
  }
}

function highlightWinCells(){
  const result=checkWin(board);
  if(result&&result.cells.length){
    result.cells.forEach(({r,c})=>{
      const q=(r<3?0:2)+(c<3?0:1);
      const el=document.getElementById(`q-${q}`);
      const cells=el.querySelectorAll('.cell');
      const {r:or,c:oc}=quadrantOrigin(q);
      const idx=(r-or)*3+(c-oc);
      if(cells[idx]) cells[idx].classList.add('winning');
    });
  }
}

function isHumanTurn(){
  if(gameMode==='hvh') return true;
  // In hvai: human plays BLACK if humanIsBlack, else WHITE
  if(humanIsBlack) return currentTurn===BLACK;
  return currentTurn===WHITE;
}

function placeAt(row, col){
  if(gameOver||phase!=='place'||board[row][col]!==EMPTY) return;
  if(!isHumanTurn()) return;
  board[row][col]=currentTurn;
  lastPlacedCell={r:row,c:col};
  // Animate
  const q=boardToQuadCell(row,col).q;
  const el=document.getElementById(`q-${q}`);
  const {r:or,c:oc}=quadrantOrigin(q);
  const idx=(row-or)*3+(col-oc);
  const cells=el.querySelectorAll('.cell');
  if(cells[idx]){
    const p=document.createElement('div');
    p.className=`piece ${currentTurn===BLACK?'black':'white'} placed`;
    cells[idx].appendChild(p);
    cells[idx].classList.add('occupied');
  }
  phase='rotate';
  updateUI();
}

function rotateQuadrant(q, dir){
  if(gameOver||phase!=='rotate'||!isHumanTurn()) return;
  const prevBoard=cloneBoard(board);
  board=rotateQuadrantMatrix(board,q,dir);
  const quadEl=document.getElementById(`q-${q}`);
  quadEl.style.setProperty('--rot-deg', dir===1?'90deg':'-90deg');
  quadEl.classList.add('rotating');
  setTimeout(()=>{
    quadEl.classList.remove('rotating');
    renderBoard();
  },500);
  logMove(currentTurn, lastPlacedCell, q, dir);
  const result=checkWin(board);
  if(result){ endGame(result); return; }
  currentTurn=currentTurn===BLACK?WHITE:BLACK;
  phase='place';
  updateUI();
  // If AI turn, trigger AI
  if(!gameOver&&gameMode==='hvai'&&!isHumanTurn()){
    setTimeout(doAITurn, 600);
  }
}

function doAITurn(){
  if(gameOver) return;
  document.getElementById('thinking-indicator').classList.add('active');
  setTimeout(()=>{
    const move=getBestMove(board,currentTurn);
    document.getElementById('thinking-indicator').classList.remove('active');
    if(!move){ endGame({winner:'draw',cells:[]}); return; }
    board[move.r][move.c]=currentTurn;
    lastAIMove={r:move.r,c:move.c};
    const rotated=rotateQuadrantMatrix(board,move.q,move.d);
    const quadEl=document.getElementById(`q-${move.q}`);
    quadEl.style.setProperty('--rot-deg',move.d===1?'90deg':'-90deg');
    // Render placed piece first
    renderBoard();
    quadEl.classList.add('rotating');
    setTimeout(()=>{
      board=rotated;
      quadEl.classList.remove('rotating');
      logMove(currentTurn,{r:move.r,c:move.c},move.q,move.d);
      updateNodeStats();
      renderBoard();
      renderTree();
      const result=checkWin(board);
      if(result){ endGame(result); return; }
      currentTurn=currentTurn===BLACK?WHITE:BLACK;
      phase='place';
      updateUI();
    },520);
  },80);
}

function endGame(result){
  gameOver=true;
  phase='done';
  let icon='🤝', title='SERI', sub='Tidak ada pemenang.';
  let badgeClass='draw';
  if(result.winner!=='draw'){
    const winnerIsBlack=result.winner==='black';
    const humanWon=(gameMode==='hvai')&&((humanIsBlack&&winnerIsBlack)||(!humanIsBlack&&!winnerIsBlack));
    const playerName=winnerIsBlack?'HITAM':'PUTIH';
    if(gameMode==='hvai'){
      if(humanWon){ icon='🏆'; title='MENANG!'; sub=`Selamat! ${playerName} menang!`; badgeClass='win'; }
      else { icon='🤖'; title='AI MENANG'; sub=`AI (${playerName}) mengalahkan kamu!`; badgeClass='lose'; }
    } else {
      icon='🏆'; title='MENANG!'; sub=`${playerName} memenangkan permainan!`; badgeClass='win';
    }
    if(winnerIsBlack) scores.black++;
    else scores.white++;
    document.getElementById('p1-score').textContent=scores.black;
    document.getElementById('p2-score').textContent=scores.white;
  }
  document.getElementById('status-badge').className=`status-badge ${badgeClass}`;
  document.getElementById('status-badge').textContent=
    badgeClass==='win'?'🏆 Menang!':badgeClass==='lose'?'💀 Kalah':badgeClass==='draw'?'🤝 Seri':'';
  renderBoard();
  setTimeout(()=>{
    document.getElementById('modal-icon').textContent=icon;
    document.getElementById('modal-title').textContent=title;
    document.getElementById('modal-sub').textContent=sub;
    document.getElementById('modal-overlay').classList.add('show');
  },800);
}

function updateUI(){
  // Turn piece & name
  const tp=document.getElementById('turn-piece');
  const tn=document.getElementById('turn-name');
  const ts=document.getElementById('turn-sub');
  const isBlack=currentTurn===BLACK;
  tp.className=`turn-piece ${isBlack?'black':'white'}`;
  const pname=isBlack?'HITAM':'PUTIH';
  const isHuman=isHumanTurn();
  tn.textContent=`Giliran: ${pname} (${isHuman?'Kamu':'AI'})`;
  // Phase
  const phaseEl=document.getElementById('phase-text');
  const phaseHint=document.getElementById('phase-hint');
  if(phase==='place'){
    phaseEl.textContent='TARUH BIDAK';
    phaseHint.textContent=' — Klik sel kosong untuk menaruh bidak';
  } else if(phase==='rotate'){
    phaseEl.textContent='PUTAR KUADRAN';
    phaseHint.textContent=' — Pilih kuadran & arah rotasi';
  } else {
    phaseEl.textContent='SELESAI';
    phaseHint.textContent='';
  }
  // Score active
  document.getElementById('score-p1').className='score-player'+(isBlack?' active':'');
  document.getElementById('score-p2').className='score-player'+(isBlack?'':' active');
  ts.textContent=`— Fase: ${phase==='place'?'Taruh Bidak':'Putar Kuadran'} —`;
  renderBoard();
}

function updateNodeStats(){
  document.getElementById('mm-count').textContent=lastMMNodes.toLocaleString();
  document.getElementById('ab-count').textContent=lastABNodes.toLocaleString();
  document.getElementById('h-minimax').textContent=totalMinimaxNodes.toLocaleString();
  document.getElementById('h-ab').textContent=totalABNodes.toLocaleString();
  const saving = lastMMNodes>0 ? Math.round((1-lastABNodes/lastMMNodes)*100) : 0;
  const pct = Math.max(0,Math.min(100,saving));
  document.getElementById('savings-pct').textContent=pct+'%';
  document.getElementById('progress-fill').style.width=pct+'%';
  document.getElementById('h-pruned').textContent=pct+'%';
}

// ── Move Log ──
function logMove(player, cell, quad, dir){
  const num=moveLog.length+1;
  const pname=player===BLACK?'Hitam':'Putih';
  const qname=['TL','TR','BL','BR'][quad];
  const dname=dir===1?'↻ CW':'↺ CCW';
  const entry={num,player:pname,cell,quad:qname,dir:dname};
  moveLog.push(entry);
  const log=document.getElementById('move-log');
  if(log.querySelector('.tree-empty')) log.innerHTML='';
  const div=document.createElement('div');
  div.className=`log-entry ${player===BLACK?'black':'white'}`;
  div.innerHTML=`<span class="move-num">#${num}</span><span class="move-desc">${pname}: (${cell.r},${cell.c}) → Q${qname} ${dname}</span>`;
  log.appendChild(div);
  log.scrollTop=log.scrollHeight;
}

// ── Game Tree Visualization ──
function renderTree(){
  const container=document.getElementById('tree-container');
  if(!treeData||!treeData.children.length){
    container.innerHTML='<div class="tree-empty">Buat gerakan untuk<br>melihat game tree</div>';
    return;
  }
  // Build SVG tree (3 levels max)
  const W=800, NODE_R=18, LEVEL_H=70;
  const maxDepth=3;
  
  // Count nodes per level
  function countNodes(node, d){
    if(d>=maxDepth||!node.children.length) return 1;
    return 1+node.children.reduce((s,c)=>s+countNodes(c,d+1),0);
  }
  
  // Assign x positions
  let positions=[];
  function assignPos(node, d, xOffset){
    if(d>=maxDepth){
      positions.push({node,d,x:xOffset,w:1});
      return 1;
    }
    const visChildren=node.children.slice(0,6);
    if(!visChildren.length){
      positions.push({node,d,x:xOffset,w:1});
      return 1;
    }
    let w=0;
    const childPositions=[];
    for(const ch of visChildren){
      const cw=assignPos(ch,d+1,xOffset+w);
      childPositions.push(xOffset+w+cw/2);
      w+=cw;
    }
    const cx=childPositions.reduce((s,x)=>s+x,0)/childPositions.length;
    positions.push({node,d,x:cx,w,childPositions});
    return w;
  }
  
  positions=[];
  const rootW=assignPos(treeData,0,0);
  const scale=Math.min(1,(W-40)/(rootW*50));
  const svgH=(maxDepth+1)*LEVEL_H+40;
  
  let paths='', circles='', labels='';
  const nodeMap=new Map();
  
  // Sort by depth for edge drawing
  positions.sort((a,b)=>a.d-b.d);
  
  for(const {node,d,x,childPositions} of positions){
    const px=(x*50*scale)+20, py=d*LEVEL_H+30;
    nodeMap.set(node,{px,py});
    // Draw edges to children
    if(childPositions&&node.children){
      const visChildren=node.children.slice(0,6);
      visChildren.forEach((ch,i)=>{
        const cp=childPositions[i];
        const cx2=(cp*50*scale)+20-(50*scale/2)+25*scale, cy2=py;
        // Find child position
        const chPos=positions.find(p=>p.node===ch);
        if(chPos){
          const chPx=(chPos.x*50*scale)+20, chPy=chPos.d*LEVEL_H+30;
          const color=ch.pruned?'#ff5252':'rgba(100,100,150,0.5)';
          const dash=ch.pruned?'4,3':'';
          paths+=`<line x1="${px}" y1="${py}" x2="${chPx}" y2="${chPy}" stroke="${color}" stroke-width="${ch.pruned?1.5:1}" stroke-dasharray="${dash}" opacity="0.7"/>`;
        }
      });
    }
  }
  
  for(const {node,d,x} of positions){
    const px=(x*50*scale)+20, py=d*LEVEL_H+30;
    const color=node.pruned?'#ff5252':d===0?'#e8c547':d%2===1?'#4fc3f7':'#69f0ae';
    const fill=node.pruned?'rgba(255,82,82,0.2)':d===0?'rgba(232,197,71,0.15)':'rgba(20,20,35,0.9)';
    const val=node.value!==null&&node.value!==undefined?node.value.toString().slice(0,5):'?';
    circles+=`<circle cx="${px}" cy="${py}" r="${NODE_R}" fill="${fill}" stroke="${color}" stroke-width="${d===0?2:1.5}"/>`;
    labels+=`<text x="${px}" y="${py+4}" text-anchor="middle" fill="${color}" font-size="8">${val}</text>`;
    if(node.pruned&&d>0){
      circles+=`<text x="${px}" y="${py-25}" text-anchor="middle" fill="#ff5252" font-size="8">✂</text>`;
    }
    // Level labels
  }
  
  // Level labels
  const levelLabels=['ROOT','Depth 1','Depth 2','Depth 3'];
  let levelLbl='';
  for(let i=0;i<=Math.min(maxDepth,3);i++){
    levelLbl+=`<text x="4" y="${i*LEVEL_H+34}" fill="rgba(136,136,170,0.6)" font-size="8">${levelLabels[i]||''}</text>`;
  }
  
  // Legend
  const legend=`
    <rect x="5" y="${svgH-26}" width="8" height="8" fill="none" stroke="#ff5252" rx="1"/>
    <text x="16" y="${svgH-20}" fill="#ff5252" font-size="7">Dipangkas</text>
    <rect x="60" y="${svgH-26}" width="8" height="8" fill="none" stroke="#4fc3f7" rx="1"/>
    <text x="71" y="${svgH-20}" fill="#4fc3f7" font-size="7">Dievaluasi</text>
  `;
  
  container.innerHTML=`
    <svg class="tree-svg" viewBox="0 0 ${W} ${svgH}" style="width:100%;min-width:400px">
      ${levelLbl}
      ${paths}
      ${circles}
      ${labels}
      ${legend}
    </svg>`;
}

// ══════════════════════════════════════════════════════════════
// SETTINGS
// ══════════════════════════════════════════════════════════════

function setMode(m){
  gameMode=m;
  document.getElementById('btn-hvai').className='btn'+(m==='hvai'?' active':'');
  document.getElementById('btn-hvh').className='btn'+(m==='hvh'?' active':'');
  document.getElementById('algo-group').style.display=m==='hvai'?'':'none';
  document.getElementById('depth-group').style.display=m==='hvai'?'':'none';
  document.getElementById('p2-name').textContent=m==='hvai'?'PUTIH (AI)':'PUTIH';
  resetGame();
}

function setAlgo(a){
  aiAlgo=a;
  document.getElementById('btn-mm').className='btn'+(a==='minimax'?' active':'');
  document.getElementById('btn-ab').className='btn'+(a==='alphabeta'?' active':'');
}

function setDepth(v){
  searchDepth=parseInt(v);
  document.getElementById('depth-val').textContent=v;
}

function setFirstPlayer(fp){
  humanIsBlack=(fp==='human');
  document.getElementById('btn-human-first').className='btn'+(fp==='human'?' active':'');
  document.getElementById('btn-ai-first').className='btn'+(fp==='ai'?' active':'');
  resetGame();
}

function resetGame(){
  board=Array(6).fill(null).map(()=>Array(6).fill(EMPTY));
  currentTurn=BLACK;
  phase='place';
  gameOver=false;
  moveLog=[];
  lastPlacedCell=null;
  lastAIMove=null;
  lastMMNodes=0; lastABNodes=0;
  treeData=null;
  document.getElementById('move-log').innerHTML='<div class="tree-empty" style="padding:10px 0">Belum ada gerakan</div>';
  document.getElementById('tree-container').innerHTML='<div class="tree-empty">Buat gerakan untuk<br>melihat game tree</div>';
  document.getElementById('mm-count').textContent='0';
  document.getElementById('ab-count').textContent='0';
  document.getElementById('savings-pct').textContent='— %';
  document.getElementById('progress-fill').style.width='0%';
  document.getElementById('status-badge').className='status-badge playing';
  document.getElementById('status-badge').textContent='⚡ Permainan Berlangsung';
  document.getElementById('thinking-indicator').classList.remove('active');
  closeModal();
  updateUI();
  // If AI goes first
  if(gameMode==='hvai'&&!humanIsBlack){
    setTimeout(doAITurn, 500);
  }
}

function closeModal(){
  document.getElementById('modal-overlay').classList.remove('show');
}

// ── Init ──
document.getElementById('p2-name').textContent='PUTIH (AI)';
updateUI();