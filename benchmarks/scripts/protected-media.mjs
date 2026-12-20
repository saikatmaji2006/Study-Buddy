import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { root, local, requireBackend } from './env.mjs';
if (process.env.BENCH_USE_CONFIGURED_CLOUDINARY !== '1') throw new Error('Explicit Cloudinary test opt-in required');
const configured = requireBackend('dotenv').parse(await fs.readFile(path.join(root,'backend','.env')));
for (const key of ['CLOUD_NAME','CLOUD_KEY','CLOUD_SECRET']) {
  if (!configured[key]) throw new Error('Missing configured Cloudinary credential');
  process.env[key] = configured[key];
}
const { initCloudinary, cloudinary } = await import('../../backend/src/config/cloudinary.js');
const { uploadOriginal, uploadPreview, signPostMedia } = await import('../../backend/src/services/cloudinary.service.js');
initCloudinary();
const sharp = requireBackend('sharp');
const requireFrontend = createRequire(path.join(root,'frontend','package.json'));
const { jsPDF } = requireFrontend('jspdf');
const pdf = new jsPDF(); pdf.text('StudyBuddy protected delivery synthetic fixture', 10, 20);
const fixtures = [
  ['png','image/png',await sharp({create:{width:64,height:64,channels:3,background:'#eeeeee'}}).png().toBuffer()],
  ['pdf','application/pdf',Buffer.from(pdf.output('arraybuffer'))],
];
const report = { checks: [], cleanup: [], errors: [] };
const assets = [];
for (const [format,mime,bytes] of fixtures) {
  const prefix = 'production-readiness-' + randomUUID();
  const file = path.join(local,prefix+'.'+format);
  await fs.writeFile(file,bytes);
  try {
    const original = await uploadOriginal(file,prefix+'-original',mime);
    assets.push(original.publicId);
    const preview = await uploadPreview(file,prefix+'-preview',mime);
    assets.push(preview.publicId);
    const [signed] = signPostMedia({files:[{deliveryType:'authenticated',cloudinaryOriginalId:original.publicId,originalFormat:original.format,cloudinaryPublicId:preview.publicId,previewFormat:preview.format}]}).files;
    for (const [kind,raw,url] of [['original',original.downloadUrl,signed.downloadUrl],['preview',preview.previewUrl,signed.previewUrl]]) {
      const unsigned = new URL(raw);
      const providerReturnedSignature = /\/s--[^/]+--\//.test(unsigned.pathname);
      unsigned.pathname = unsigned.pathname.replace(/\/s--[^/]+--\//, '/');
      unsigned.search = '';
      const plain = await fetch(unsigned,{signal:AbortSignal.timeout(15000)});
      const permitted = await fetch(url,{signal:AbortSignal.timeout(15000)});
      const body = Buffer.from(await permitted.arrayBuffer());
      await plain.body?.cancel();
      report.checks.push({format,kind,providerReturnedSignature,unsignedStatus:plain.status,signedStatus:permitted.status,bytes:body.length,passed:!plain.ok&&permitted.ok&&body.length>0});
    }
  } catch (error) { report.errors.push({format,code:error.http_code||error.code||'verification failed'}); }
  finally { await fs.unlink(file).catch(()=>{}); }
}
for (const id of assets) {
  if (!id.includes('production-readiness-')) throw new Error('Unexpected asset identifier');
  try {
    const result = await cloudinary.uploader.destroy(id,{resource_type:'image',type:'authenticated',invalidate:true});
    let absent=false;
    try { await cloudinary.api.resource(id,{resource_type:'image',type:'authenticated'}); }
    catch (error) { absent=(error.http_code||error.error?.http_code)===404; }
    report.cleanup.push({removed:result.result==='ok'||result.result==='not found', verifiedAbsent:absent});
  } catch (error) { report.cleanup.push({removed:false,code:error.http_code||error.code||'cleanup failed'}); }
}
await fs.writeFile(path.join(root,'benchmarks','production-media-results.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
if (report.errors.length || report.checks.length !== 4 || report.checks.some(check=>!check.passed) || report.cleanup.some(check=>!check.verifiedAbsent)) process.exitCode=1;
