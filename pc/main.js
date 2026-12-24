const {app,BrowserWindow,session,shell}=require('electron');
const http=require('http');const fs=require('fs');const path=require('path');
const root=__dirname;
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json','.css':'text/css'};
function startServer(){return new Promise(res=>{const srv=http.createServer((req,rsp)=>{try{let u=decodeURIComponent((req.url||'/').split('?')[0]);if(u==='/')u='/index.html';const f=path.join(root,u);if(f!==root&&!f.startsWith(root+path.sep)){rsp.writeHead(403);return rsp.end()}fs.readFile(f,(e,data)=>{if(e){rsp.writeHead(404);return rsp.end('not found')}rsp.writeHead(200,{'Content-Type':MIME[path.extname(f).toLowerCase()]||'application/octet-stream','Cache-Control':'no-store'});rsp.end(data)})}catch(e){try{rsp.writeHead(500);rsp.end()}catch(x){}}});srv.listen(0,'127.0.0.1',()=>res(srv.address().port))})}
app.setName('Мини-Фронт');
app.whenReady().then(async()=>{
 try{session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(true))}catch(e){}
 const port=await startServer();
 const local='http://127.0.0.1:'+port+'/';
 const w=new BrowserWindow({width:1280,height:800,minWidth:900,minHeight:560,autoHideMenuBar:true,backgroundColor:'#0b0e11',title:'Мини-Фронт',webPreferences:{contextIsolation:true,nodeIntegration:false}});
 w.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(local)){e.preventDefault();shell.openExternal(url).catch(()=>{})}});
 w.setWindowOpenHandler(({url})=>{if(!url.startsWith(local))shell.openExternal(url).catch(()=>{});return{action:'deny'}});
 w.loadURL(local+'index.html');
});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
