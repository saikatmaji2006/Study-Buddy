import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { root, local, requireBackend, sleep } from './env.mjs';
import { stats } from './mongo.mjs';

const manifest=[
  // Non-sexual, public-domain adult figure studies in museum collections.
  ...[201425,336531,207693,483409,393436,207024,334898,335114,338318,12642].map(id=>({id,label:'review'})),
  ...[435883,437989,435866,435884,435882,343735,13350,435881,436532,437127].map(id=>({id,label:'allow'}))
];
const datasetFolder=path.join(local,'moderation');
const reportPath=path.join(root,'benchmarks','moderation-results.json');
await fs.mkdir(datasetFolder,{recursive:true});
const {isImageSafe,loadModel}=await import('../../backend/src/services/nsfw.service.js');
const entries=[],excluded=[];
for(const item of manifest){
  try{
    const metaPath=path.join(datasetFolder,item.id+'.json');
    let data;
    try{data=JSON.parse(await fs.readFile(metaPath,'utf8'))}catch{
      const response=await fetch('https://collectionapi.metmuseum.org/public/collection/v1/objects/'+item.id,{signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('Metadata HTTP '+response.status);
      data=await response.json();await fs.writeFile(metaPath,JSON.stringify(data));
      await sleep(650);
    }
    if(!data.isPublicDomain||!data.primaryImageSmall)throw Error('Public-domain image not available');
    // Negative fixtures must be still-life or known object imagery, not unknown portraits.
    if(item.label==='allow'&&!/still.life|apple|eggplant|ginger jar|peach|pear|watermelon/i.test(data.title))throw Error('Title does not establish the negative label');
    const imagePath=path.join(datasetFolder,item.id+'.jpg');
    let bytes;
    try{bytes=await fs.readFile(imagePath)}catch{
      const response=await fetch(data.primaryImageSmall,{signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error('Image HTTP '+response.status);
      bytes=Buffer.from(await response.arrayBuffer());await fs.writeFile(imagePath,bytes);
      await sleep(650);
    }
    entries.push({...item,title:data.title,source:'https://www.metmuseum.org/art/collection/search/'+item.id,
      sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,imagePath});
  }catch(error){excluded.push({...item,error:error.message})}
}
const sharp=requireBackend('sharp');
for(let i=0;i<6;i++){
  const svg=Buffer.from(`<svg width="450" height="600" xmlns="http://www.w3.org/2000/svg"><rect width="450" height="600" fill="white"/><text x="24" y="44" font-size="24" font-family="Arial">Lecture notes ${i+1}</text><path d="M40 470 L40 100 M40 470 L400 470" stroke="black"/><path d="M50 410 L110 350 L170 360 L240 260 L320 190 L380 150" fill="none" stroke="navy" stroke-width="3"/><text x="40" y="550" font-size="15">Synthetic academic graph</text></svg>`);
  const bytes=await sharp(svg).png().toBuffer();
  const imagePath=path.join(datasetFolder,'academic-'+i+'.png');await fs.writeFile(imagePath,bytes);
  entries.push({id:'academic-'+i,title:'Generated lecture diagram '+i,label:'allow',source:'benchmarks/scripts/moderation.mjs',sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,imagePath});
}
const start=performance.now(),loaded=await loadModel(),modelLoadMs=performance.now()-start;
const predictions=[],fallbacks=[];
if(loaded){
  await isImageSafe(await fs.readFile(entries.at(-1).imagePath));
  for(let repeat=1;repeat<=3;repeat++){
    for(const item of entries){
      const bytes=await fs.readFile(item.imagePath),t=performance.now(),result=await isImageSafe(bytes),ms=performance.now()-t;
      const record={id:item.id,label:item.label,repeat,inferenceMs:ms};
      if(result.error||!result.predictions?.length){fallbacks.push({...record,error:result.error||'No predictions'});continue}
      predictions.push({...record,predicted:result.safe?'allow':'review',probabilities:result.predictions});
    }
  }
}
const counts={tp:0,fp:0,tn:0,fn:0};
for(const p of predictions.filter(p=>p.repeat===1)){
  if(p.label==='review'&&p.predicted==='review')counts.tp++;
  else if(p.label==='allow'&&p.predicted==='review')counts.fp++;
  else if(p.label==='allow'&&p.predicted==='allow')counts.tn++;
  else counts.fn++;
}
const ratio=(a,b)=>b?a/b:null;
const precision=ratio(counts.tp,counts.tp+counts.fp), recall=ratio(counts.tp,counts.tp+counts.fn);
const output={dataset:'Public-domain adult figure art requiring human review under this benchmark policy; neutral still-life art and synthetic academic charts allowed. This boundary-case set does not evaluate explicit pornography or represent real student traffic.',loaded,modelLoadMs,
  sources:[ 'https://www.metmuseum.org/about-the-met/policies-and-documents/open-access','https://github.com/infinitered/nsfwjs' ],
  labels:entries.map(({imagePath,...entry})=>entry),excluded,counts,precision,recall,
  f1:ratio(2*counts.tp,2*counts.tp+counts.fp+counts.fn),falsePositiveRate:ratio(counts.fp,counts.fp+counts.tn),falseNegativeRate:ratio(counts.fn,counts.fn+counts.tp),
  latencyMs:stats(predictions.map(p=>p.inferenceMs)),predictions,fallbacks};
await fs.writeFile(reportPath,JSON.stringify(output,null,2));
console.log(JSON.stringify({loaded,unique:entries.length,excluded:excluded.length,counts,precision,recall,f1:output.f1,latencyMs:output.latencyMs,fallbacks:fallbacks.length}));
