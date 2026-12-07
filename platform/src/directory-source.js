import {readFile} from 'node:fs/promises';
import {createClient} from '@supabase/supabase-js';

let shared;
let cached;
let pending;

function normalize({slug,profile,company_id}){
  const c=profile;
  const coordinates=Array.isArray(c.coordinates)&&c.coordinates.length===2&&c.coordinates.every(Number.isFinite)&&
    Math.abs(c.coordinates[0])<=90&&Math.abs(c.coordinates[1])<=180?c.coordinates:null;
  return {id:slug,companyId:company_id,name:c.name,city:c.city,sector:c.sector,summary:c.summary,
    founder:c.founder,role:c.role,background:c.background||'',website:c.website,careers:c.careers,
    email:c.email||null,emailLabel:c.emailLabel||'Public business contact',sources:c.sources,
    tags:Array.isArray(c.tags)?c.tags:[],coordinates,precision:c.precision||'Office location unconfirmed',board:c.board};
}
async function databaseDirectory(){
  shared??=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const rows=[];
  for(let offset=0;;offset+=250){
    const {data,error}=await shared.from('atlas_listings').select('slug,company_id,profile').eq('published',true)
      .order('slug').range(offset,offset+249).abortSignal(AbortSignal.timeout(8000));
    if(error)throw error;
    rows.push(...data.map(normalize));
    if(data.length<250)return rows;
  }
}
export async function readDirectory(){
  if(process.env.ATLAS_CATALOGUE!=='supabase'){
    const records=JSON.parse(await readFile(process.env.DIRECTORY_FILE||new URL('../data/directory.json',import.meta.url),'utf8'));
    return records.map(profile=>normalize({slug:profile.id,profile}));
  }
  if(cached?.until>Date.now())return cached.rows;
  pending??=databaseDirectory().then(rows=>{cached={until:Date.now()+60000,rows};return rows}).finally(()=>{pending=null});
  return pending;
}
