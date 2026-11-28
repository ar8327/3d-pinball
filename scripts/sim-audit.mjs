import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
await mkdir('.verify',{recursive:true})
const outfile=resolve(process.argv.includes('--baseline')?'.verify/baseline-engine.mjs':'.verify/audit-engine.mjs')
let entry='src/trajectory-audit.ts'
if(process.argv.includes('--baseline')){
  await mkdir('.verify/baseline',{recursive:true})
  for(const name of ['physics.ts','table.ts','collision.ts','rules.ts']){
    await writeFile('.verify/baseline/'+name,execFileSync('git',['show','e6f1f87:src/'+name]))
  }
  entry='.verify/baseline/trajectory-audit.ts'
  await writeFile(entry,await readFile('src/trajectory-audit.ts'))
}
await build({entryPoints:[entry],outfile,bundle:true,platform:'node',format:'esm'})
const {runAudit,auditFailures}=await import(pathToFileURL(outfile).href)
const result=runAudit(process.argv.includes('--holdout'))
const label=process.argv.find(x=>x.startsWith('--label='))?.split('=')[1]??'latest'
await writeFile(`.verify/audit-${label}.json`,JSON.stringify(result,null,2))
console.log(JSON.stringify({scan:result.scan,active:result.active},null,2))
if(!process.argv.includes('--measure')){
  const errors=auditFailures(result)
  if(errors.length)throw Error(errors.join('、'))
}
const traces=result.flights.scan.map((r,i)=>{
  const points=r.path.map(([,x,y])=>`${(x+6)*30},${(20-y)*30}`).join(' ')
  return `<polyline points="${points}" fill="none" stroke="${r.firstChance===null?'#f77':'hsl('+i*3.6+' 65% 65%)'}" stroke-width=".8" opacity=".35"/>`
}).join('')
await writeFile(`.verify/audit-${label}.svg`,`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 620"><rect width="360" height="620" fill="#0a1019"/>${traces}</svg>`)
