"use strict";
const $=id=>document.getElementById(id), cloud=window.SPCloud;
let data, revision, dirty=false, busy=false, selectedProductId="";
const status=msg=>$("status").textContent=msg;
function mark(){dirty=true;clearImport();render();status("Changes saved to draft. Click Publish changes to update the website and Excel workbook.");}
function fields(form,values){
    form.reset();
    for(const [k,v] of Object.entries(values))if(form.elements[k]&&k!=="file"&&k!=="outOfStock")form.elements[k].value=Array.isArray(v)?v.join("\n"):v??"";
    if(form.getAttribute("id")==="product-form"){form.elements.images.value=SPProducts.images(values).join("\n");form.elements.tags.value=SPProducts.tags(values).join(", ");form.elements.outOfStock.checked=SPProducts.outOfStock(values);renderImageOrder();}
}
function row(root,item,label,onEdit,onRemove){const el=document.createElement("div");el.className="admin-row";const text=document.createElement("span");text.textContent=label;const actions=document.createElement("div");for(const [name,handler] of [["Edit",onEdit],["Remove",onRemove]]){const b=document.createElement("button");b.type="button";b.textContent=name;b.onclick=()=>{if(!busy)handler();};actions.append(b);}el.append(text,actions);root.append(el);}
function render(){
    const brands=$("brands"),sel=$("product-form").elements.brand,prior=sel.value,search=$("product-search"),picker=$("product-select"),query=search.value.trim().toLocaleLowerCase();
    brands.replaceChildren();sel.replaceChildren();
    for(const b of data.brands){const opt=document.createElement("option");opt.value=b.id;opt.textContent=b.name;sel.append(opt);row(brands,b,b.name,()=>fields($("brand-form"),b),()=>{if(data.products.some(p=>p.brand===b.id))return status("Remove or reassign this brand's products first.");if(confirm("Remove "+b.name+" from catalogue?")){data.brands=data.brands.filter(x=>x.id!==b.id);mark();}});}
    sel.value=prior&&data.brands.some(b=>b.id===prior)?prior:(data.brands[0]?.id||"");
    picker.replaceChildren();const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Choose a product";picker.append(placeholder);
    const matches=data.products.filter(p=>{const brand=data.brands.find(b=>b.id===p.brand)?.name||p.brand;return !query||[p.name,p.model,brand,p.category,p.subcategory].some(v=>String(v||"").toLocaleLowerCase().includes(query));});
    for(const p of matches){const option=document.createElement("option");option.value=p.id;option.textContent=p.name+" — "+(data.brands.find(b=>b.id===p.brand)?.name||p.brand)+(p.model?" · "+p.model:"");picker.append(option);}
    if(selectedProductId&&matches.some(p=>p.id===selectedProductId))picker.value=selectedProductId;else if(!matches.some(p=>p.id===selectedProductId))selectedProductId="";
    $("edit-product").disabled=!selectedProductId||busy;$("remove-product").disabled=!selectedProductId||busy;
    $("stats").textContent=data.brands.length+" brands · "+data.products.length+" products"+(dirty?" · Draft changes":" · Published");$("publish").disabled=!dirty||busy;$("download-workbook").disabled=dirty||busy;$("preview-import").disabled=dirty||busy;
}
async function load(){clearImport();const row=await cloud.load();data=row.data;revision=row.revision;dirty=false;fields($("business-form"),data.business||{});render();}
async function currentWorkbook(){
    let stored;try{stored=await cloud.getWorkbook();}catch(error){if(/function|schema cache|PGRST202/i.test(error.message))throw Error("Excel sync is not installed in Supabase. Run tools/supabase-workbook-migration.sql once in SQL Editor, then Reload published.");throw error;}
    if(stored&&Number(stored.revision)!==Number(revision))throw Error("The published catalogue changed. Reload published before downloading its workbook.");
    // Stored workbooks from before tags, subcategories or brand sheets can be rebuilt at the same revision.
    // The RPC checks the revision and leaves the catalogue JSON untouched.
    const existingWorkbook=stored?.workbook_base64?await SPImport.readWorkbook(new File([SPWorkbook.fromBase64(stored.workbook_base64)],"catalogue.xlsx")):null;
    const needsUpgrade=existingWorkbook&&(existingWorkbook.layout!=="brand-sheets-v1"||!SPImport.hasTagsColumn(existingWorkbook)||!SPImport.hasSubcategoryColumn(existingWorkbook)||!SPImport.hasStockColumn(existingWorkbook));
    if(!stored||needsUpgrade){
        const workbook=SPWorkbook.create(data,revision);
        await cloud.initializeWorkbook(revision,SPWorkbook.toBase64(workbook));
        stored=await cloud.getWorkbook();
    }
    if(!stored||Number(stored.revision)!==Number(revision)||!stored.workbook_base64)throw Error("Could not verify the synchronized Excel workbook. Reload published and retry.");
    return stored;
}
async function run(task){if(busy)return;busy=true;try{await task();}catch(e){status(e.message);}finally{busy=false;if(data)render();}}
$("login").onsubmit=e=>{e.preventDefault();run(async()=>{const f=new FormData(e.target);await cloud.login(f.get("email"),f.get("password"));if(!await cloud.isAdmin()){await cloud.logout();throw Error("This account is not approved for catalogue administration.");}await load();e.target.reset();e.target.hidden=true;$("dashboard").hidden=false;$("logout").hidden=false;status("Signed in. Preparing the current Excel workbook...");await currentWorkbook();status("Signed in. The published product Excel is ready.");});};
$("logout").onclick=()=>{if(dirty&&!confirm("Discard unpublished changes and sign out?"))return;run(async()=>{await cloud.logout();clearImport();data=null;dirty=false;$("dashboard").hidden=true;$("logout").hidden=true;$("login").hidden=false;status("Signed out.");});};
$("reload").onclick=()=>{if(!dirty||confirm("Discard unpublished changes?"))run(async()=>{await load();await currentWorkbook();status("Published catalogue and synchronized Excel loaded.");});};
$("publish").onclick=()=>run(async()=>{if(!dirty)return;data.products=data.products.map(p=>({...p,subcategory:String(p.subcategory??"").trim(),outOfStock:SPProducts.outOfStock(p)}));const workbook=SPWorkbook.create(data,Number(revision)+1);const saved=await cloud.save(data,revision,SPWorkbook.toBase64(workbook));revision=saved.revision;const stored=saved.data?.products;
    if(!Array.isArray(stored)||data.products.some(p=>JSON.stringify(SPProducts.images(p))!==JSON.stringify(SPProducts.images(stored.find(s=>s.id===p.id)||{}))))throw Error("Published photo lists did not match the draft. Reload and check the stored products before retrying.");
    if(data.products.some(p=>JSON.stringify(SPProducts.tags(p))!==JSON.stringify(SPProducts.tags(stored.find(s=>s.id===p.id)||{}))))throw Error("Published product tags did not match the draft. Reload and check the stored products before retrying.");
    if(data.products.some(p=>String(p.subcategory??"")!==String(stored.find(s=>s.id===p.id)?.subcategory??"")))throw Error("Published product subcategories did not match the draft. Reload and check the stored products before retrying.");
    if(data.products.some(p=>p.outOfStock!==stored.find(s=>s.id===p.id)?.outOfStock))throw Error("Published stock flags did not match the draft. Reload and check the stored products before retrying.");
    data=saved.data;dirty=false;clearImport();status("Catalogue published successfully. The complete product Excel was saved in Supabase.");});
$("download-workbook").onclick=()=>run(async()=>{
    if(dirty)throw Error("Publish or discard draft changes before downloading the current Excel.");
    const stored=await currentWorkbook();
    SPWorkbook.download(SPWorkbook.fromBase64(stored.workbook_base64));
    status("Downloaded the complete published product Excel.");
});
const productForm=$("product-form");
$("product-search").addEventListener("input",render);
$("product-select").addEventListener("change",e=>{selectedProductId=e.target.value;$("edit-product").disabled=!selectedProductId||busy;$("remove-product").disabled=!selectedProductId||busy;});
$("edit-product").onclick=()=>{if(busy)return;const product=data.products.find(p=>p.id===selectedProductId);if(product)fields(productForm,product);};
$("remove-product").onclick=()=>{if(busy)return;const product=data.products.find(p=>p.id===selectedProductId);if(product&&confirm("Remove "+product.name+" from catalogue?")){data.products=data.products.filter(p=>p.id!==product.id);selectedProductId="";productForm.reset();productForm.elements.id.value="";renderImageOrder();mark();}};
const imageField=productForm.elements.images;
function getImageURLs(){return SPProducts.unique(imageField.value.split(/\r?\n/));}
function setImageURLs(urls){imageField.value=urls.join("\n");renderImageOrder();}
function renderImageOrder(){
    const preview=$("image-order-preview");preview.replaceChildren();
    const urls=getImageURLs();
    urls.forEach((url,i)=>{
        const entry=document.createElement("div");entry.className="image-order-row";
        if(SPProducts.validImageURL(url)){
            const image=document.createElement("img");image.src=url;image.alt="Photo "+(i+1);image.loading="lazy";image.addEventListener("error",()=>{const warning=document.createElement("small");warning.textContent="Preview unavailable - check the direct image URL";image.replaceWith(warning);});entry.append(image);
        }
        const label=document.createElement("span");label.textContent=i===0?"1. Cover photo":(i+1)+". Photo";entry.append(label);
        for(const [label,delta] of [["Move up",-1],["Move down",1],["Remove",0]]){
            const b=document.createElement("button");b.type="button";b.textContent=label;
            b.disabled=delta===-1&&i===0||delta===1&&i===urls.length-1;
            b.onclick=()=>{const copy=getImageURLs();if(delta){[copy[i],copy[i+delta]]=[copy[i+delta],copy[i]];}else copy.splice(i,1);setImageURLs(copy);};
            entry.append(b);
        }
        preview.append(entry);
    });
}
imageField.addEventListener("input",renderImageOrder);
// Upload files to the existing admin-only Storage bucket and add their URLs to the editor.
const productFiles=$("product-image-files"),uploadProductImages=$("upload-product-images");
uploadProductImages.onclick=()=>run(async()=>{
    const files=[...productFiles.files],urls=getImageURLs();
    if(!files.length)throw Error("Choose product images first.");
    if(urls.length+files.length>20)throw Error("A product can have up to 20 photos.");
    if(files.some(file=>!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)||file.size>2*1024*1024))
        throw Error("Choose JPG, PNG, WebP or AVIF images up to 2 MB each.");
    const controls=[...productForm.elements].map(element=>[element,element.disabled]);
    productForm.inert=true;
    controls.forEach(([element])=>element.disabled=true);
    const errors=[];
    try{
        for(const file of files){
            status("Uploading product images...");
            try{urls.push(await cloud.upload(file));setImageURLs(urls);}
            catch(error){errors.push(file.name+": "+error.message);}
        }
        productFiles.value="";
        status(errors.length?"Uploaded "+(files.length-errors.length)+" image(s). "+errors.join(" | "):"Images uploaded. Reorder them, save the product, then publish changes.");
    }finally{controls.forEach(([element,disabled])=>element.disabled=disabled);productForm.inert=false;}
});
$("brand-form").onsubmit=e=>{e.preventDefault();run(async()=>{
    const form=e.target,item=Object.fromEntries(new FormData(form).entries()),file=item.file;
    delete item.file;item.id=item.id||crypto.randomUUID();
    for(const key of Object.keys(item))if(typeof item[key]==="string")item[key]=item[key].trim();
    if(!item.name)throw Error("Name is required.");
    if(file&&file.size)item.logo=await cloud.upload(file);
    const i=data.brands.findIndex(x=>x.id===item.id);if(i<0)data.brands.push(item);else data.brands[i]=item;
    form.reset();form.elements.id.value="";mark();
});};
productForm.onsubmit=e=>{e.preventDefault();run(async()=>{
    const form=e.target,item=Object.fromEntries(new FormData(form).entries());
    item.id=item.id||crypto.randomUUID();
    for(const key of Object.keys(item))if(typeof item[key]==="string")item[key]=item[key].trim();
    if(!item.name||!item.category)throw Error("Name and category are required.");
    if(!data.brands.some(b=>b.id===item.brand))throw Error("Choose an existing brand.");
    item.outOfStock=form.elements.outOfStock.checked;
    item.specs=SPProducts.lines(item.specs);
    item.tags=SPProducts.tags(item);
    Object.assign(item,SPProducts.priceFields(item));
    const photos=getImageURLs();
    if(photos.some(url=>!SPProducts.validImageURL(url)))throw Error("Use public HTTPS image URLs, one per line.");
    if(photos.length>20)throw Error("A product can have up to 20 photos.");
    Object.assign(item,SPProducts.imageFields(photos));
    const i=data.products.findIndex(x=>x.id===item.id);if(i<0)data.products.push(item);else data.products[i]=item;
    selectedProductId=item.id;form.reset();form.elements.id.value="";renderImageOrder();mark();
});};
let stagedRows=null;
const importPreview=$("import-preview"),applyImport=$("apply-import");
function clearImport(){stagedRows=null;importPreview.replaceChildren();applyImport.disabled=true;}
function displayImport(report){
    importPreview.replaceChildren();
    const summary=document.createElement("p");
    summary.textContent=report.added+" new, "+report.updated+" updated, "+report.unchanged+" unchanged, "+report.rejected.length+" skipped row(s).";
    importPreview.append(summary);
    const list=document.createElement("ul");
    const rowLabel=row=>(row.sheet?row.sheet+" - ":"")+"Row "+row.number;
    for(const row of report.accepted.slice(0,15)){const item=document.createElement("li");item.textContent=rowLabel(row)+": "+(row.action==="update"?"Update ":"Add ")+row.item.name+" ("+row.brandName+")";list.append(item);}
    for(const row of report.rejected.slice(0,50)){const item=document.createElement("li");item.className="import-error";item.textContent=rowLabel(row)+" - "+row.name+": "+row.reason;list.append(item);}
    if(report.accepted.length>15||report.rejected.length>50){const item=document.createElement("li");item.textContent="Preview limited to the first 15 valid and 50 skipped rows. Counts include every row.";list.append(item);}
    importPreview.append(list);applyImport.disabled=!report.accepted.length;
}
$("import-file").addEventListener("change",clearImport);
$("preview-import").onclick=()=>run(async()=>{
    clearImport();const file=$("import-file").files[0];
    if(!file)throw Error("Select an Excel workbook first.");
    if(dirty)throw Error("Publish or discard draft changes before importing Excel.");
    const workbook=await SPImport.readWorkbook(file);
    SPImport.validateRevision(workbook,revision);
    stagedRows=workbook;
    displayImport(SPImport.prepare(workbook.rows,data));status("Excel validation complete. Review new and updated products before applying the changes.");
});
applyImport.onclick=()=>run(async()=>{
    if(!stagedRows)throw Error("Validate a workbook first.");
    // Revalidate against the current draft to prevent conflicts since preview.
    if(dirty)throw Error("Publish or discard draft changes before importing Excel.");
    SPImport.validateRevision(stagedRows,revision);
    const report=SPImport.prepare(stagedRows.rows,data);displayImport(report);
    if(!report.accepted.length)throw Error("No valid additions or edits to apply.");
    data.products=SPImport.apply(report,data,()=>crypto.randomUUID());
    stagedRows=null;applyImport.disabled=true;mark();
    status(report.added+" added, "+report.updated+" updated, "+report.unchanged+" unchanged, "+report.rejected.length+" skipped. Publish changes to save the catalogue and Excel.");
});
$("business-form").onsubmit=e=>{e.preventDefault();if(busy)return;data.business=Object.fromEntries(new FormData(e.target));mark();};
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue="";}});
if(!cloud.configured){status("Setup required: connect a Supabase project in assets/config.js. See README.md.");$("login").querySelector("button").disabled=true;}

for(const id of ["brand-form","product-form"]){
    const form=$(id);
    form.querySelector('button[type="reset"]').addEventListener("click",e=>{
        e.preventDefault();form.reset();form.elements.id.value="";if(form===productForm){selectedProductId="";renderImageOrder();render();}
    });
}
