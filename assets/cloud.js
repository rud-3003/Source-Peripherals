"use strict";
window.SPCloud=(()=>{
 const config=window.SP_CONFIG||{};
 const base=(config.supabaseUrl||"").replace(/\/$/,""),key=config.supabaseKey||"";
 const configured=Boolean(base&&key);
 let token="";
 async function request(path,options={}){
  if(!configured)throw Error("Supabase is not configured.");
  const headers={apikey:key,...options.headers};if(token)headers.Authorization="Bearer "+token;
  if(options.body&&typeof options.body==="string")headers["Content-Type"]="application/json";
  const r=await fetch(base+path,{...options,headers});const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}
  if(!r.ok)throw Error(data?.message||data?.msg||data?.error_description||"Request failed ("+r.status+")");
  return data;
 }
 return {configured,
  async login(email,password){const result=await request("/auth/v1/token?grant_type=password",{method:"POST",body:JSON.stringify({email,password})});token=result.access_token;return result.user;},
  async logout(){try{await request("/auth/v1/logout",{method:"POST"});}finally{token="";}},
  async load(){const rows=await request("/rest/v1/catalogue?id=eq.main&select=data,revision",{cache:"no-store"});if(!rows.length)throw Error("Catalogue not initialized.");return rows[0];},
  async save(data,revision,workbookBase64){return request("/rest/v1/rpc/save_catalogue_workbook",{method:"POST",body:JSON.stringify({p_data:data,p_expected_revision:revision,p_workbook_base64:workbookBase64})});},
  async getWorkbook(){return request("/rest/v1/rpc/get_catalogue_workbook",{method:"POST",body:"{}"});},
  async initializeWorkbook(revision,workbookBase64){return request("/rest/v1/rpc/save_catalogue_workbook",{method:"POST",body:JSON.stringify({p_data:null,p_expected_revision:revision,p_workbook_base64:workbookBase64})});},
  async upload(file){const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif"}[file.type];if(!ext||file.size>2*1024*1024)throw Error("Choose a JPG, PNG, WebP or AVIF image up to 2 MB.");const path=crypto.randomUUID()+"."+ext;await request("/storage/v1/object/catalogue-images/"+path,{method:"POST",headers:{"Content-Type":file.type,"x-upsert":"false"},body:file});return base+"/storage/v1/object/public/catalogue-images/"+path;},
  async isAdmin(){const rows=await request("/rest/v1/catalogue_admins?select=user_id");return rows.length>0;}
 };
})();
