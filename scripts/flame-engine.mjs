import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createFlameEngine } from '../lib/flame.mjs';

export function startFlameServer(port=8787, engine=createFlameEngine()) {
  const server=http.createServer(async (req,res)=>{
    const send = (body, status=200) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify(body));
    };
    const error=(code,message)=>({error:{code,message}});
    if (req.method!=='POST' || !['/find','/inspect','/open'].includes(req.url))
      return send(error('unsupported','Use POST /find, /inspect or /open.'),404);
    const chunks=[]; let bytes=0;
    try {
      for await(const chunk of req) {
        bytes+=chunk.length;
        if(bytes>65536) return send(error('unsupported','Request exceeds 64 KiB.'),413);
        chunks.push(chunk);
      }
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const reply=await engine(req.url,input,AbortSignal.timeout(18000));
      const limit=req.url==='/open'?262144:65536;
      if(Buffer.byteLength(JSON.stringify(reply))>limit) return send(error('internal','Response exceeds contract limit.'));
      return send(reply);
    } catch { return send(error('unsupported','Invalid JSON request.'),400); }
  });
  server.listen(port,'127.0.0.1');
  return server;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const i=process.argv.indexOf('--port');
  const port=Number(i>=0?process.argv[i+1]:process.env.PORT||8787);
  if (!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid port.');
  const server=startFlameServer(port);
  server.on('listening',()=>console.log('IntentLens benchmark adapter listening on http://127.0.0.1:'+port));
}
