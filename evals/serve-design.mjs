// Expose only the reference and its static dependencies, never the repo root.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const files=new Map([
  ['/','api/_admin-pages/design.html'],['/favicon.svg','favicon.svg'],['/EZZY_DESIGN_SYSTEM.md','EZZY_DESIGN_SYSTEM.md'],
  ...['design.css','shell.css','face.css','face.js'].map(name=>['/js/'+name,'js/'+name])
]);
const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',md:'text/plain'};
createServer(async(req,res)=>{
  const file=files.get(req.url.split('?')[0]);
  if(!file){res.writeHead(404).end();return}
  try{
    const bytes=await readFile(new URL('../'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store'}).end(bytes);
  }catch{res.writeHead(500).end()}
}).listen(8083,'127.0.0.1',()=>console.log('Ezzy design system at http://127.0.0.1:8083/'));
