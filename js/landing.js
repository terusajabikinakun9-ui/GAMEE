// ══════════════════════════════════════════════════════════════
// LANDING SCREEN LOGIC
// ══════════════════════════════════════════════════════════════
(function initLanding(){
  const preset=['b','w','e','e','w','b','e','b','w','e','b','e','w','e','e','b','e','w','e','w','b','e','w','e','b','e','e','w','e','b','e','b','w','b','e','w'];
  const mb=document.getElementById('mini-board');
  preset.forEach(v=>{
    const c=document.createElement('div');
    c.className='mini-cell'+(v==='b'?' b':v==='w'?' w':'');
    mb.appendChild(c);
  });
  const deco=document.getElementById('deco-pieces');
  const colors=['#e8c547','#4fc3f7','#69f0ae','#f0f0f0','#ff6b35'];
  for(let i=0;i<18;i++){
    const d=document.createElement('div');
    const size=20+Math.random()*60;
    const col=colors[Math.floor(Math.random()*colors.length)];
    const left=Math.random()*100;
    const delay=Math.random()*12;
    const dur=8+Math.random()*10;
    d.className='deco-piece';
    d.style.cssText='width:'+size+'px;height:'+size+'px;background:'+col+';left:'+left+'%;animation-duration:'+dur+'s;animation-delay:'+delay+'s';
    deco.appendChild(d);
  }
  let tick=0;
  setInterval(function(){
    const cells=mb.querySelectorAll('.mini-cell');
    const empties=[].slice.call(cells).map(function(c,i){ return (c.classList.contains('b')||c.classList.contains('w'))?null:i; }).filter(function(i){ return i!==null; });
    if(!empties.length) return;
    const idx=empties[Math.floor(Math.random()*empties.length)];
    cells[idx].classList.add(tick%2===0?'b':'w');
    tick++;
    const filled=[].slice.call(cells).filter(function(c){ return c.classList.contains('b')||c.classList.contains('w'); });
    if(filled.length>=36){
      setTimeout(function(){
        cells.forEach(function(c){ c.classList.remove('b','w'); });
        tick=0;
      },1500);
    }
  },400);
})();

function enterGame(){
  var landing=document.getElementById('landing');
  landing.classList.add('hide');
  setTimeout(function(){ landing.style.display='none'; },650);
}