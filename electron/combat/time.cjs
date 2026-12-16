'use strict';
// Seconds are physical units. Round and exploration turn lengths belong to the game.
const positive=(n,fallback)=>Number.isFinite(n)&&n>0?n:fallback;
const roundLength=game=>positive(game?.roundSeconds,6);
function durationRounds(value,unit,game){
  const round=roundLength(game);
  const seconds={minute:60,hour:3600,day:86400,turn:positive(game?.turnSeconds,600)}[unit];
  const count=Number(value);
  if(!Number.isFinite(count)||count<=0)return 0;
  return Math.max(1,Math.round(count*(typeof seconds==='number'?seconds:round)/round));
}
function elapsed(state,minutes,game){
  const round=roundLength(game);
  const carry=state.elapsedRound===round && state.elapsedSeconds>=0 && state.elapsedSeconds<round ? state.elapsedSeconds : 0;
  const time=carry+(Number.isFinite(Number(minutes))?Math.max(0,Number(minutes))*60:0);
  return {rounds:Math.floor(time/round),elapsedSeconds:time%round,elapsedRound:round};
}
function failedDuration(total,unit,game,override){
  const seconds={minute:60,hour:3600,day:86400,turn:positive(game?.failedTurnSeconds,positive(game?.turnSeconds,600))}[unit];
  const round=positive(override,positive(game?.failedRoundSeconds,roundLength(game)));
  return typeof seconds==="number" ? Math.ceil(total*seconds/round) : total;
}
module.exports={roundLength,durationRounds,elapsed,failedDuration};
