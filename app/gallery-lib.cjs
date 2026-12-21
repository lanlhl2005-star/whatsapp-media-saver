'use strict';
/** Pure helpers for gallery index/filter/tag logic (unit-testable, no Electron). */
const IMAGE_EXT = new Set(['.jpg','.jpeg','.png','.gif','.webp','.bmp','.heic','.heif']);
const VIDEO_EXT = new Set(['.mp4','.mov','.mkv','.webm','.avi','.3gp']);
const AUDIO_EXT = new Set(['.ogg','.opus','.mp3','.m4a','.wav','.aac']);
function extOf(name){const i=String(name||'').lastIndexOf('.');return i<0?'':String(name).slice(i).toLowerCase();}
function kindOf(name,mediaType){
  const e=extOf(name);
  if(IMAGE_EXT.has(e))return 'image';
  if(VIDEO_EXT.has(e))return 'video';
  if(AUDIO_EXT.has(e))return 'audio';
  const m=String(mediaType||'').toLowerCase();
  if(m.includes('image')||m.includes('sticker'))return 'image';
  if(m.includes('video'))return 'video';
  if(m.includes('audio')||m.includes('ptt'))return 'audio';
  return 'document';
}
/**
 * Normalize a timestamp to milliseconds.
 * WhatsApp mediaTs is in seconds; stat.mtimeMs / Date.now() are milliseconds.
 * Accepts numbers, numeric strings and ISO date strings. Returns fallback
 * (itself normalized, else 0) when value is missing/invalid/non-positive.
 */
function normalizeTs(value,fallback){
  let n=null;
  if(typeof value==='number')n=value;
  else if(typeof value==='string'&&value.trim()){
    const s=value.trim();
    n=/^[+-]?\d+(\.\d+)?$/.test(s)?Number(s):Date.parse(s);
  }
  if(n!=null&&Number.isFinite(n)&&n>0){
    if(n<1e12)return Math.round(n*1000); // seconds
    if(n>=1e15)return Math.round(n/1000); // microseconds
    return Math.round(n); // milliseconds
  }
  if(fallback!==undefined&&fallback!==value)return normalizeTs(fallback);
  return 0;
}
function normalizeTags(tags){
  if(!Array.isArray(tags))return [];
  const out=[];const seen=new Set();
  for(const raw of tags){const tag=String(raw||'').trim();if(!tag)continue;const k=tag.toLowerCase();if(seen.has(k))continue;seen.add(k);out.push(tag);}
  return out;
}
function autoTags(item){
  const tags=[];
  if(item.chatName)tags.push(item.chatName);
  if(item.sender)tags.push(String(item.sender));
  if(item.kind)tags.push(item.kind);
  if(item.viewOnce)tags.push('view-once');
  if(item.deleted)tags.push('deleted');
  return normalizeTags(tags);
}
function allTags(item){return normalizeTags([...autoTags(item),...normalizeTags(item.tags)]);}
/** filters: {query,from,to,chat,kind,tags[]} — tags are AND-matched, case-insensitive. */
function matchesFilters(item,filters={}){
  const q=String(filters.query||'').trim().toLowerCase();
  if(q){
    const hay=[item.fileName,item.caption,item.sender,item.chatName,item.chatId,...allTags(item),
      ...(item.lines||[]).map(l=>l&&l.text)].filter(Boolean).join('\n').toLowerCase();
    if(!hay.includes(q))return false;
  }
  if(filters.chat&&item.chatName!==filters.chat)return false;
  if(filters.kind&&item.kind!==filters.kind)return false;
  const ts=Number(item.ts)||0;
  if(filters.from&&ts<Number(filters.from))return false;
  if(filters.to&&ts>Number(filters.to))return false;
  const wanted=normalizeTags(filters.tags).map(x=>x.toLowerCase());
  if(wanted.length){
    const have=new Set(allTags(item).map(x=>x.toLowerCase()));
    for(const w of wanted)if(!have.has(w))return false;
  }
  return true;
}
function filterItems(items,filters){return (items||[]).filter(i=>matchesFilters(i,filters));}
function collectTags(items){
  const map=new Map();
  for(const item of items||[])for(const tag of allTags(item)){
    const k=tag.toLowerCase();const cur=map.get(k)||{tag,count:0};cur.count+=1;map.set(k,cur);
  }
  return [...map.values()].sort((a,b)=>b.count-a.count||a.tag.localeCompare(b.tag));
}
function groupByDate(items){
  const groups=[];let cur=null;
  for(const item of items||[]){
    const d=new Date(Number(item.ts)||0);
    const key=isNaN(d)?'unknown':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    if(!cur||cur.key!==key){cur={key,items:[]};groups.push(cur);}
    cur.items.push(item);
  }
  return groups;
}
module.exports={kindOf,normalizeTs,normalizeTags,autoTags,allTags,matchesFilters,filterItems,collectTags,groupByDate};
