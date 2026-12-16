"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const os=require("node:os");
global.window=global;
for(const file of ["assets/catalogue-utils.js","admin/product-import.js","admin/product-workbook.js"]){
    vm.runInThisContext(fs.readFileSync(file,"utf8"),{filename:file});
}
const urls=Array.from({length:20},(_,i)=>"https://brand.example/image-"+(i+1)+".jpg?x=1&y=2");
const data={brands:[{id:"hp",name:"HP"},{id:"epson",name:"Epson"}],products:[
    {id:"p1",name:"=Literal & Product",brand:"hp",category:"Laptop",tags:["Business","16 GB RAM"],model:"00123",description:"Line 1\nLine 2",specs:["RAM: 8GB","Color: Black"],mrp:59999.5,ourPrice:0,...SPProducts.imageFields(urls),customField:"keep"},
    {id:"p2",name:"Printer",brand:"epson",category:"Printers",model:"002",description:"",specs:[],mrp:null,ourPrice:null,image:"https://brand.example/cover.jpg"}
],business:{}};
const makeRows=matrix=>matrix.map((values,i)=>({number:i+1,values:[...values]}));
const workbookRows=SPWorkbook.productRows(data);
assert.equal(workbookRows[0][5],"Tags");
assert.equal(workbookRows[1][5],"Business, 16 GB RAM");
assert(SPImport.hasTagsColumn({rows:makeRows(workbookRows)}));
const untouched=SPImport.prepare(makeRows(workbookRows),data);
assert.equal(untouched.unchanged,2);assert.equal(untouched.accepted.length,0);
const change=makeRows(workbookRows);
change[1].values[1]="Renamed product";change[1].values[5]="Gaming, business, GAMING, ,";change[1].values[10]="49999.75";change[1].values[11]="https://brand.example/new-cover.jpg";
change.push({number:4,values:["","New printer","Epson","Printers","","Wi-Fi, Duplex","003","","","1234","1099"]});
const result=SPImport.prepare(change,data);
assert.deepEqual([result.added,result.updated,result.unchanged,result.rejected.length],[1,1,1,0]);
assert.equal(result.accepted[0].item.id,"p1");
assert.equal(result.accepted[0].item.customField,"keep");
assert.equal(result.accepted[0].item.ourPrice,49999.75);
assert.deepEqual(result.accepted[0].item.tags,["Gaming","business"]);
assert.deepEqual(result.accepted[1].item.tags,["Wi-Fi","Duplex"]);
const noTagColumn=makeRows(workbookRows.map(row=>row.filter((_,i)=>i!==5)));
assert(!SPImport.hasTagsColumn({rows:noTagColumn}));
noTagColumn[1].values[1]="Changed without tags";
assert.deepEqual(SPImport.prepare(noTagColumn,data).accepted[0].item.tags,["Business","16 GB RAM"]);
const clearTags=makeRows(workbookRows);clearTags[1].values[5]="";
assert.deepEqual(SPImport.prepare(clearTags,data).accepted[0].item.tags,[]);

assert.equal(result.accepted[0].item.images.length,20);
assert.equal(result.accepted[0].item.images[0],"https://brand.example/new-cover.jpg");
const updated=SPImport.apply(result,data,()=>"p3");
assert.equal(updated.length,3);assert.equal(updated[0].name,"Renamed product");assert.equal(updated[2].id,"p3");assert.equal(data.products[0].name,"=Literal & Product");
assert.equal(SPImport.apply(SPImport.prepare([change[0],change[1]],data),data,()=>"unused").length,2,"Omitting rows must not delete existing products");
const stale={rows:change,revision:12};
assert.throws(()=>SPImport.validateRevision(stale,13),/older catalogue revision/);
assert.throws(()=>SPImport.validateRevision({...stale,revision:null},12),/revision information/);
SPImport.validateRevision(stale,12);
const duplicate=SPImport.prepare([...change,{number:5,values:change[1].values}],data);
assert(duplicate.rejected.some(r=>/repeated/.test(r.reason)));
const invalid=SPImport.prepare([change[0],{number:2,values:["missing","Invalid","HP","Laptop"]}],data);
assert.equal(invalid.rejected.length,1);
const bytes=SPWorkbook.create({...data,products:updated},13);
assert.deepEqual(SPWorkbook.fromBase64(SPWorkbook.toBase64(bytes)),bytes);
(async()=>{
    const entries=await SPImport.unzip(bytes.buffer);
    assert(entries.get("xl/worksheets/sheet1.xml").includes("Image 20"));
    assert(entries.get("xl/worksheets/sheet1.xml").includes("Gaming, business"));
    assert(entries.get("xl/worksheets/sheet1.xml").includes("Wi-Fi, Duplex"));
    assert(entries.get("xl/worksheets/sheet2.xml").includes("Separate multiple tags with commas"));
    assert(entries.get("xl/worksheets/sheet1.xml").includes("Renamed product"));
    assert(entries.get("xl/worksheets/sheet1.xml").includes("p3"));
    assert(entries.get("xl/worksheets/sheet2.xml").includes("Catalogue revision"));
    assert(entries.get("xl/worksheets/sheet2.xml").includes(">13<"));
    if(process.argv[2])fs.writeFileSync(process.argv[2],bytes);
    // Check REST client calls preserve expected revision and binary payload together.
    const calls=[];
    const context=vm.createContext({window:{SP_CONFIG:{supabaseUrl:"https://example.test",supabaseKey:"publishable"}},fetch:async(url,options)=>{
        calls.push({url,options});
        return {ok:true,text:async()=>JSON.stringify({revision:13,data:{products:updated}})};
    },JSON,Error});
    vm.runInContext(fs.readFileSync("assets/cloud.js","utf8"),context);
    await context.window.SPCloud.save({...data,products:updated},12,SPWorkbook.toBase64(bytes));
    await context.window.SPCloud.getWorkbook();
    assert(calls[0].url.endsWith("/rpc/save_catalogue_workbook"));
    const body=JSON.parse(calls[0].options.body);
    assert.equal(body.p_expected_revision,12);assert.equal(body.p_data.products.length,3);assert.deepEqual(body.p_data.products[2].tags,["Wi-Fi","Duplex"]);assert.equal(body.p_workbook_base64,SPWorkbook.toBase64(bytes));
    assert(calls[1].url.endsWith("/rpc/get_catalogue_workbook"));
    // Verify the old stored workbook upgrade uses the existing revision and never publishes edited catalogue JSON.
    const adminSource=fs.readFileSync("admin/admin.js","utf8");
    let refreshed=false,reads=0;
    const upgrade=vm.createContext({data,revision:12,File,SPWorkbook,SPImport:{...SPImport,readWorkbook:async()=>({rows:noTagColumn})},cloud:{
        getWorkbook:async()=>{reads++;return {revision:12,workbook_base64:SPWorkbook.toBase64(bytes)};},
        initializeWorkbook:async(rev,base64)=>{assert.equal(rev,12);const x=await SPImport.unzip(SPWorkbook.fromBase64(base64).buffer);assert(x.get("xl/worksheets/sheet1.xml").includes("Business, 16 GB RAM"));refreshed=true;}
    }});
    vm.runInContext(adminSource.slice(adminSource.indexOf("async function currentWorkbook("),adminSource.indexOf("async function run(")),upgrade);
    await upgrade.currentWorkbook();assert.equal(refreshed,true);assert.equal(reads,2);
    console.log("PASS: tags in Excel, backward-compatible imports, same-revision legacy workbook upgrade and Supabase payload.");
    console.log("PASS: XLSX generation, all 20 images, stable IDs, additions/edits, unchanged rows, no implicit deletion, stale-file protection, base64 and atomic RPC payload.");
})().catch(e=>{console.error(e);process.exitCode=1;});
