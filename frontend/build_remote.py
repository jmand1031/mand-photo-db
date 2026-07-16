#!/usr/bin/env python3
"""Produce the remote (Cloudflare Worker) template from the local one.
Keeps __PHOTO_DATA__/__DAYS_DATA__ placeholders for the Worker to fill;
swaps browser-storage uploads for authenticated API calls."""
import re

OUT = '/Users/jeremymand/Claude/mand-photo-app/public/template.html'
tpl = open('mand-photo-db.template.html').read()
subs = 0
def swap(old, new, pattern=False):
    global tpl, subs
    if pattern:
        tpl, n = re.subn(old, lambda m: new, tpl, count=1, flags=re.S)
    else:
        n = tpl.count(old)
        assert n == 1, (n, old[:60])
        tpl = tpl.replace(old, new)
        n = 1
    assert n == 1, old[:60]
    subs += 1

# 1. IndexedDB helpers -> upload-key helper
swap(re.escape("""let idb=null;
const idbOpen=()=>new Promise(res=>{
  try{
    const rq=indexedDB.open('mand-photo-db',1);
    rq.onupgradeneeded=()=>rq.result.createObjectStore('uploads',{keyPath:'id'});
    rq.onsuccess=()=>res(rq.result); rq.onerror=()=>res(null);
  }catch(e){ res(null); }
});
const idbAll=db=>new Promise(res=>{
  if(!db) return res([]);
  const rq=db.transaction('uploads').objectStore('uploads').getAll();
  rq.onsuccess=()=>res(rq.result||[]); rq.onerror=()=>res([]);
});
const idbPut=(db,rec)=>{ try{ if(db) db.transaction('uploads','readwrite').objectStore('uploads').put(rec); }catch(e){} };
const idbDel=(db,id)=>{ try{ if(db) db.transaction('uploads','readwrite').objectStore('uploads').delete(id); }catch(e){} };"""),
"""let uploadKey='';
try{ uploadKey=localStorage.getItem('mand_upload_key')||''; }catch(e){}
function needKey(){
  if(!uploadKey){
    uploadKey=(prompt('Enter the owner upload key:')||'').trim();
    if(uploadKey){ try{ localStorage.setItem('mand_upload_key',uploadKey); }catch(e){} }
  }
  return uploadKey;
}
function dropKey(){ uploadKey=''; try{ localStorage.removeItem('mand_upload_key'); }catch(e){} }""", pattern=True)

# 2. shrink returns a Blob for multipart upload
swap("  return cv.toDataURL('image/jpeg',0.82);",
     "  return new Promise(res=>cv.toBlob(res,'image/jpeg',0.82));")

# 3a. targetDay -> permissive (the day form can create any day)
swap(r"function targetDay\(iso\)\{.*?\n\}", "function targetDay(iso){ return iso || selected; }", pattern=True)

# 3b. handleFiles -> day-log form, then /api/day upsert, then photo uploads
swap(r"async function handleFiles\(files\)\{.*?\n\}\n\$\('#uplBtn'\)",
"""async function handleFiles(files){
  if(!needKey()) return;
  const groups={};
  for(const f of files){
    if(!/^image\\//.test(f.type)) continue;
    let iso=null;
    try{ iso=exifDate(await f.slice(0,262144).arrayBuffer()); }catch(e){}
    if(!iso && f.lastModified) iso=fmtISO(new Date(f.lastModified));
    const day=targetDay(iso);
    (groups[day]=groups[day]||[]).push(f);
  }
  const dks=Object.keys(groups).sort();
  if(!dks.length){ botReply('I could not read those files as photos - try JPG or PNG images.'); return; }
  let newDay=false, added=0; const doneDays=[];
  for(const day of dks){
    const rec=dayMap[day];
    const caps=groups[day].map(f=>f.name.replace(/\\.[^.]+$/,'').replace(/[_-]+/g,' ').trim()||'Site photo');
    const meta=await openDayForm(day, groups[day].length, rec, caps.join('; '));
    if(!meta) continue;
    let res;
    try{ res=await fetch('/api/day',{method:'POST',
      headers:{authorization:'Bearer '+uploadKey,'content-type':'application/json'},
      body:JSON.stringify(Object.assign({job:CURRENT_JOB,d:day},meta))}); }
    catch(e){ botReply('Saving the day log failed - check your connection.'); return; }
    if(res.status===401){ dropKey(); botReply('That upload key was rejected - click Upload again and re-enter it.'); return; }
    if(!res.ok){ botReply('Could not save the day log for '+niceDate(day)+'.'); continue; }
    if(!rec) newDay=true;
    const tags=((rec&&PHASE_TAGS[rec.phase])||[]).concat(['uploaded']);
    for(let i=0;i<groups[day].length;i++){
      let blob; try{ blob=await shrink(groups[day][i]); }catch(e){ continue; }
      const fd=new FormData();
      fd.append('file',blob,'photo.jpg'); fd.append('day',day); fd.append('job',CURRENT_JOB);
      fd.append('caption',caps[i]); fd.append('tags',JSON.stringify(tags));
      const r2=await fetch('/api/photos',{method:'POST',headers:{authorization:'Bearer '+uploadKey},body:fd});
      if(r2.ok){ const out=await r2.json(); mergeUpload({id:out.id, day, cap:caps[i], tags, src:'/img/'+out.id}); added++; }
    }
    const t=dayMap[day];
    if(t){ t.crew=meta.crew.split(',').map(s=>s.trim()).filter(Boolean); t.h=meta.hours; t.c=meta.cost;
      t.w=[meta.weather_cond,meta.weather_hi,meta.weather_lo]; t.notes=meta.notes; t.ns=meta.next_steps; t.p=meta.pct;
      t.mat=meta.materials; t.iss=meta.issues; t.co=meta.change_order; t.suc=meta.successes;
      t.fal=meta.failures; t.rsk=meta.risks; t.opp=meta.opportunities; }
    doneDays.push(day);
  }
  if(!doneDays.length) return;
  if(newDay){ location.href='/?job='+encodeURIComponent(CURRENT_JOB); return; }
  selectDay(doneDays[0]); renderCal();
  botReply('Saved the day log and <b>'+added+' photo(s)</b> for '+doneDays.map(niceDate).join(', ')+
    ' - crew, hours, weather, work done, next steps, and % complete are all in the shared database.');
}
$('#uplBtn')""", pattern=True)

# 4. mergeUpload: src comes with the record in remote mode
swap("""function mergeUpload(u){
  PHOTOS[u.id]={src:u.src};""",
"""function mergeUpload(u){
  PHOTOS[u.id]={src:u.src};   // '/img/<id>' URL in remote mode""")

# 5. lightbox remove -> DELETE API
swap(re.escape("""$('#lbRm').addEventListener('click',()=>{
  const id=$('#lbRm').dataset.img, day=$('#lbRm').dataset.day;
  if(!confirm('Remove this uploaded photo from the database?')) return;
  const rec=dayMap[day]; rec.ph=rec.ph.filter(p=>p[0]!==id);
  delete PHOTOS[id]; idbDel(idb,id);
  $('#lb').classList.remove('on');
  renderCal(); renderDay();
});"""),
"""$('#lbRm').addEventListener('click',async()=>{
  const id=$('#lbRm').dataset.img, day=$('#lbRm').dataset.day;
  if(!confirm('Remove this uploaded photo from the shared database?')) return;
  if(!needKey()) return;
  let res;
  try{ res=await fetch('/api/photos/'+encodeURIComponent(id),{method:'DELETE',headers:{authorization:'Bearer '+uploadKey}}); }
  catch(e){ alert('Delete failed - check your connection.'); return; }
  if(res.status===401){ dropKey(); alert('That upload key was rejected - try again.'); return; }
  if(!res.ok){ alert('Could not delete this photo.'); return; }
  const rec=dayMap[day]; rec.ph=rec.ph.filter(p=>p[0]!==id);
  delete PHOTOS[id];
  $('#lb').classList.remove('on');
  renderCal(); renderDay();
});""", pattern=True)

# 6. init: no browser-storage merge needed (server data already has uploads)
swap("""renderCal(); renderDay(); renderReport();
idbOpen().then(async db=>{
  idb=db;
  const ups=await idbAll(db);
  if(ups.length){ ups.forEach(mergeUpload); renderCal(); renderDay(); renderReport(); }
});""",
"""renderCal(); renderDay(); renderReport();""")

# 7. footer message
swap("""  Photos you upload are auto-sorted by date taken and saved in this browser only — connecting a shared
  backend (photo storage + database) makes them visible to everyone.""",
"""  Photos you upload are auto-sorted by date taken and saved to the shared project database —
  everyone with the link sees them. Uploading requires the owner key.""")

# 8. sample DAYS literal -> placeholder the Worker fills from D1
swap(r'const DAYS = \[.*?\n\];', 'const DAYS = __DAYS_DATA__;', pattern=True)

# 9. remote flag on (enables the click-to-edit site notes editor)
swap("const REMOTE = __REMOTE__;", "const REMOTE = true;")

assert subs == 10, subs
# ascii-safety (same as build.py): entities in markup, \\u escapes in script
i = tpl.index('<script>')
head, script = tpl[:i], tpl[i:]
head = ''.join(c if ord(c) < 128 else '&#%d;' % ord(c) for c in head)
script = ''.join(c if ord(c) < 128 else '\\u%04x' % ord(c) for c in script)
out = head + script
assert '__PHOTO_DATA__' in out and '__DAYS_DATA__' in out
assert '__JOBS_DATA__' in out and '__CURRENT_JOB__' in out and '__ROLE__' in out
open(OUT, 'w').write(out)
import os
print('wrote', OUT, os.path.getsize(OUT), 'bytes,', subs, 'sections swapped')
