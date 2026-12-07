import {createHash} from 'node:crypto';

const states = new Set(['Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn']);
const validKey = /^[a-f0-9]{64}$/;
const idFor = (company, url) => createHash('sha256').update(JSON.stringify([company,url])).digest('hex');
const folder = user => user.id + '/applications';
const pathFor = (user,id) => folder(user) + '/' + id + '.txt';
const privateFiles = req => req.db.storage.from('private-resumes');
const encode = record => Buffer.from(JSON.stringify(record));
const fileOptions = {contentType:'text/plain', cacheControl:'0'};
const missing = error => ['404','NoSuchKey','not_found'].includes(String(error?.statusCode)) || /not found|does not exist/i.test(error?.message || '');

async function readRecord(storage,user,id) {
  const {data,error} = await storage.download(pathFor(user,id));
  if (error && missing(error)) return null;
  if (error) throw error;
  return JSON.parse(await data.text());
}

export function listingSignal(company, url, now=Date.now()) {
  if (!company || company.feedState === 'unavailable') return 'Listing update unavailable';
  const checked = Date.parse(company.checkedAt);
  if (!Number.isFinite(checked)) return 'Listing has no verified check time';
  const date = new Date(checked).toISOString().slice(0,10);
  const present = company.jobs.some(job => job.url === url);
  if (now-checked > 2*86400000) return 'Last catalogue check ' + date + ' · current listing unconfirmed';
  if (present) return 'Listed at last check · ' + date;
  if (company.feedState !== 'live') return 'Listing status unconfirmed · ' + date;
  return 'Absent from latest catalogue check · ' + date;
}

export function companyHeadlines(company,stories) {
  const words = value => ' ' + value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim() + ' ';
  const name = words(company);
  if (name.trim().length < 2) return [];
  return stories.filter(s => words(s.title).includes(name)).slice(0,3).map(({title,url,date})=>({title,url,date}));
}

export function registerApplications(app,{directory,news}) {
  app.post('/api/applications',async(req,res)=>{
    const {companyId,jobUrl} = req.body || {};
    if (typeof companyId!=='string' || typeof jobUrl!=='string' || jobUrl.length>4000) return res.sendStatus(400);
    const company = (await directory()).find(c=>c.id===companyId);
    const job = company?.jobs.find(j=>j.url===jobUrl);
    if (!job) return res.status(404).json({error:'This job is no longer in the catalogue.'});
    const now = new Date().toISOString();
    const id = idFor(company.id,job.url);
    const record = {id,companyId,company:company.name,title:job.title,url:job.url,status:'Applied',appliedAt:now,updatedAt:now};
    const storage = privateFiles(req);
    const {error} = await storage.upload(pathFor(req.user,id),encode(record),{...fileOptions,upsert:false});
    if (!error) return res.status(201).json(record);
    if (String(error.statusCode)==='409' || /duplicate|already exists/i.test(error.message || '')) {
      const existing=await readRecord(storage,req.user,id);
      if(existing) return res.json(existing);
    }
    throw error;
  });

  app.get('/api/applications',async(req,res)=>{
    const storage = privateFiles(req);
    const records=[];
    for(let offset=0;;offset+=100) {
      const {data,error}=await storage.list(folder(req.user),{limit:100,offset,sortBy:{column:'name',order:'asc'}});
      if(error) throw error;
      const ids=data.map(f=>f.name.replace(/\.txt$/,'')).filter(id=>validKey.test(id));
      for(let start=0;start<ids.length;start+=8) {
        const batch=await Promise.all(ids.slice(start,start+8).map(id=>readRecord(storage,req.user,id)));
        records.push(...batch.filter(Boolean));
      }
      if(data.length<100)break;
    }
    if(typeof req.query.company==='string')return res.json(records.filter(r=>r.companyId===req.query.company).map(r=>({url:r.url})));
    if(!records.length)return res.json([]);
    const [companies,stories]=await Promise.all([directory().catch(()=>[]),news().catch(()=>[])]);
    const byId=new Map(companies.map(c=>[c.id,c]));
    res.json(records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(record=>({
      ...record,listing:listingSignal(byId.get(record.companyId),record.url),news:companyHeadlines(record.company,stories)
    })));
  });

  app.patch('/api/applications/:id',async(req,res)=>{
    if(!validKey.test(req.params.id)) return res.sendStatus(404);
    if(!states.has(req.body?.status)) return res.status(400).json({error:'Choose a valid application status.'});
    const storage=privateFiles(req);
    const record=await readRecord(storage,req.user,req.params.id);
    if(!record) return res.sendStatus(404);
    record.status=req.body.status;
    record.updatedAt=new Date().toISOString();
    const {error}=await storage.update(pathFor(req.user,record.id),encode(record),fileOptions);
    if(error)throw error;
    res.json(record);
  });
}
