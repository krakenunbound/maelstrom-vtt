'use strict';
// Read only the Matroska header and first video track. Never search frame payloads for element IDs.
module.exports=function webmSize(bytes){
 const b=Buffer.from(bytes.buffer,bytes.byteOffset,Math.min(bytes.byteLength,4194304));
 let at=0,budget=8192;
 function vint(id,end){
  const first=b[at++];
  if(!first)throw Error();
  const n=Math.clz32(first)-23;
  if(n>(id?4:8)||at+n-1>end)throw Error();
  let value=id?first:first&(255>>n);
  for(let i=1;i<n;i++)value=value*256+b[at++];
  if(!id&&value===2**(7*n)-1)return Infinity;
  if(!Number.isSafeInteger(value))throw Error();
  return value;
 }
 function integer(end){
  if(end<=at||end-at>4)throw Error();
  return b.readUIntBE(at,end-at);
 }
 function walk(end,parent,track){
  while(at<end){
   if(--budget<0)throw Error();
   const id=vint(true,end),len=vint(false,end);
   const next=at+len;
   if(id===0x18538067&&parent===0){
    const found=walk(Math.min(next,end),id);
    if(found)return found;
   }else if(next>end)throw Error();
   else if(parent===0x18538067&&id===0x1654ae6b){
    const found=walk(next,id);
    if(found)return found;
   }else if(parent===0x1654ae6b&&id===0xae){
    const t={};walk(next,id,t);
    if(t.type===1&&t.width>0&&t.height>0&&t.width<=65535&&t.height<=65535)return {width:t.width,height:t.height};
   }else if(parent===0xae&&id===0x83)track.type=integer(next);
   else if(parent===0xae&&id===0xe0)walk(next,id,track);
   else if(parent===0xe0&&id===0xb0)track.width=integer(next);
   else if(parent===0xe0&&id===0xba)track.height=integer(next);
   at=next;
  }
  return null;
 }
 try{return b.readUInt32BE(0)===0x1a45dfa3?walk(b.length,0):null}catch{return null}
};
