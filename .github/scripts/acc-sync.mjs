// Переносит облачные аккаунты из канала ntfy в accounts.json.
// Правила те же, что в игре (acMerge): первая регистрация логина побеждает,
// изменения принимаются только с подписью ключа аккаунта.
import fs from 'node:fs';
const {subtle}=globalThis.crypto;
const TOPIC='mfacc-qweeky-v1',FILE='accounts.json';
const db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{v:1,a:{}};db.a=db.a||{};
const before=JSON.stringify(db);
const U=s=>Uint8Array.from(Buffer.from(s,'base64'));
const str=o=>JSON.stringify([o.t,o.k,o.l||'',o.n||'',o.av||'',o.c||0,o.e||'',o.sa||'',o.it||0,o.ep||'',o.iv||'',o.pub?o.pub.x+'.'+o.pub.y:'',o.at||0,o.s?JSON.stringify(o.s):'']);
async function ver(o,p){try{const k=await subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:p.x,y:p.y,ext:true},{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 return await subtle.verify({name:'ECDSA',hash:'SHA-256'},k,U(o.sig),new TextEncoder().encode(str(o)))}catch(e){return false}}
const okKey=k=>typeof k==='string'&&/^[a-z0-9._-]{3,16}$/.test(k);
async function merge(o){if(!o||!okKey(o.k)||!o.sig||JSON.stringify(o).length>60000)return;const a=db.a[o.k];
 if(o.t==='r'){if(!o.pub||!o.ep)return;if(a&&a.r&&(a.r.pub.x!==o.pub.x||a.r.pub.y!==o.pub.y))return;if(a&&a.r&&a.r.at>=o.at)return;
  if(!a&&o.e&&Object.values(db.a).some(q=>q.r&&q.r.e===o.e))return;if(await ver(o,o.pub))db.a[o.k]=Object.assign(db.a[o.k]||{},{r:o});return}
 if(o.t==='s'){if(!a||!a.r||(a.s&&a.s.at>=o.at))return;if(await ver(o,a.r.pub))a.s=o}}
// MSGS_FILE — для проверки без сети
const txt=process.env.MSGS_FILE?fs.readFileSync(process.env.MSGS_FILE,'utf8'):await (async()=>{const res=await fetch(`https://ntfy.sh/${TOPIC}/json?poll=1&since=12h`);if(!res.ok)throw new Error('ntfy '+res.status);return res.text()})();
const msgs=[];for(const ln of txt.split('\n')){if(!ln)continue;try{const m=JSON.parse(ln);if(m.event!=='message')continue;
 if(m.attachment&&m.attachment.url){const r=await fetch(m.attachment.url);if(r.ok)msgs.push(JSON.parse(await r.text()))}else msgs.push(JSON.parse(m.message))}catch(e){}}
msgs.sort((p,q)=>(p.t==='r'?0:1)-(q.t==='r'?0:1)||(p.at||0)-(q.at||0));
for(const o of msgs)await merge(o);
if(JSON.stringify(db)!==before){fs.writeFileSync(FILE,JSON.stringify(db));console.log('changed',Object.keys(db.a).length)}else console.log('no changes');
