"use strict";
// Small, dependency-free reader for ordinary .xlsx worksheets (Office Open XML).
// Images in workbooks are intentionally not extracted: use public HTTPS image URLs.
window.SPImport=(()=>{
  const MAX_FILE=20*1024*1024, MAX_EXPANDED=50*1024*1024, MAX_ROWS=5001, MAX_COLUMNS=150;
  const decoder=new TextDecoder("utf-8");
  async function unzip(buffer){
    const view=new DataView(buffer),bytes=new Uint8Array(buffer);
    if(bytes.length<22||bytes.length>MAX_FILE)throw Error("Select an .xlsx workbook up to 20 MB.");
    let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
      if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break;}
    }
    if(end<0)throw Error("Invalid .xlsx file. Save it as an Excel Workbook (.xlsx).");
    const count=view.getUint16(end+10,true),size=view.getUint32(end+12,true),offset=view.getUint32(end+16,true);
    if(view.getUint16(end+4,true)||view.getUint16(end+6,true)||count===65535||count>2000||offset+size>end)throw Error("Unsupported or damaged Excel workbook.");
    const entries=new Map();let at=offset,total=0;
    for(let n=0;n<count;n++){
      if(at+46>bytes.length||view.getUint32(at,true)!==0x02014b50)throw Error("Damaged workbook directory.");
      const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),compressed=view.getUint32(at+20,true),expanded=view.getUint32(at+24,true),nameLen=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),local=view.getUint32(at+42,true);
      if(at+46+nameLen+extra+comment>bytes.length)throw Error("Damaged workbook directory.");
      const name=decoder.decode(bytes.subarray(at+46,at+46+nameLen));
      at+=46+nameLen+extra+comment;
      if(!name.endsWith(".xml")&&!name.endsWith(".rels"))continue;
      if((flags&1)||![0,8].includes(method)||expanded>MAX_EXPANDED||(total+=expanded)>MAX_EXPANDED)throw Error("Workbook is encrypted, unsupported or too large.");
      if(local+30>bytes.length||view.getUint32(local,true)!==0x04034b50)throw Error("Damaged workbook entry.");
      const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
      if(start+compressed>bytes.length)throw Error("Damaged workbook entry.");
      let contents;
      if(method===0){contents=bytes.subarray(start,start+compressed);}
      else{
        if(typeof DecompressionStream!=="function")throw Error("Excel import requires a current browser (Chrome, Edge or Firefox).");
        const reader=new Blob([bytes.subarray(start,start+compressed)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const chunks=[];let length=0;
        try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>expanded||length>MAX_EXPANDED)throw Error("Damaged or oversized workbook entry.");chunks.push(value);}}
        finally{await reader.cancel().catch(()=>{});}
        contents=new Uint8Array(length);let cursor=0;for(const chunk of chunks){contents.set(chunk,cursor);cursor+=chunk.length;}
      }
      if(contents.length!==expanded)throw Error("Damaged workbook entry.");
      entries.set(name,decoder.decode(contents));
    }
    return entries;
  }
  const tags=(doc,name)=>Array.from(doc.getElementsByTagNameNS("*",name));
  function xml(entries,path){
    const raw=entries.get(path);
    if(!raw)throw Error("Workbook is missing "+path+".");
    if(/<!DOCTYPE/i.test(raw))throw Error("Unsupported XML in workbook.");
    const doc=new DOMParser().parseFromString(raw,"application/xml");
    if(tags(doc,"parsererror").length)throw Error("Malformed Excel XML.");
    return doc;
  }
  const textNodes=node=>tags(node,"t").map(t=>t.textContent).join("");
  function resolve(base,target){
    const parts=target.startsWith("/")?[]:base.split("/").slice(0,-1);
    for(const part of target.split("/")){if(!part||part===".")continue;if(part==="..")parts.pop();else parts.push(part);}
    return parts.join("/");
  }
  function column(ref){let result=0;for(const ch of (ref.match(/^[A-Z]+/i)||[""])[0].toUpperCase())result=result*26+ch.charCodeAt(0)-64;return result-1;}
  async function readWorkbook(file){
    if(!file||!file.name.toLowerCase().endsWith(".xlsx"))throw Error("Select a Microsoft Excel .xlsx file.");
    if(file.size>MAX_FILE)throw Error("Workbook exceeds the 20 MB upload limit.");
    const entries=await unzip(await file.arrayBuffer());
    const wb=xml(entries,"xl/workbook.xml"),rels=xml(entries,"xl/_rels/workbook.xml.rels");
    const sheets=tags(wb,"sheet");
    if(!sheets.length)throw Error("Workbook has no sheets.");
    const ss=entries.has("xl/sharedStrings.xml")?tags(xml(entries,"xl/sharedStrings.xml"),"si").map(textNodes):[];
    function readSheet(sheetNode){
      const rid=sheetNode.getAttribute("r:id")||sheetNode.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
      const relationship=tags(rels,"Relationship").find(r=>r.getAttribute("Id")===rid);
      if(!relationship||relationship.getAttribute("TargetMode")==="External")throw Error("Cannot find worksheet.");
      const doc=xml(entries,resolve("xl/workbook.xml",relationship.getAttribute("Target")));
      const source=tags(doc,"row");
      if(source.length>MAX_ROWS)throw Error("Import a maximum of 5,000 products per workbook.");
      const rows=[];
      for(const [i,row] of source.entries()){
        const values=[];let next=0;
        for(const cell of tags(row,"c")){
          const ref=cell.getAttribute("r"),col=ref?column(ref):next;if(col<0||col>=MAX_COLUMNS)continue;next=col+1;
          const type=cell.getAttribute("t"),value=tags(cell,"v")[0]?.textContent||"";
          values[col]=type==="inlineStr"?textNodes(cell):type==="s"?(ss[Number(value)]??""):type==="e"?"":value;
        }
        if(values.some(v=>String(v??"").trim()))rows.push({number:Number(row.getAttribute("r"))||i+1,values});
      }
      return rows;
    }
    const instructions=sheets.find(s=>s.getAttribute("name").toLowerCase()==="instructions");
    const notes=instructions?readSheet(instructions):[];
    const note=label=>notes.find(r=>String(r.values[0]).trim().toLowerCase()===label)?.values[1];
    const raw=note("catalogue revision"),layout=note("workbook layout")||"";
    let revision=null;
    if(raw!==undefined){
      if(!/^\d+$/.test(String(raw))||!Number.isSafeInteger(Number(raw)))throw Error("Invalid catalogue revision. Download a fresh workbook.");
      revision=Number(raw);
    }
    const rows=[];let count=0;
    for(const sheet of sheets){
      if(sheet===instructions)continue;
      const name=sheet.getAttribute("name"),sheetRows=readSheet(sheet);
      count+=Math.max(0,sheetRows.length-1);
      if(count>MAX_ROWS-1)throw Error("Import a maximum of 5,000 products across all worksheets.");
      rows.push(...sheetRows.map(row=>({...row,sheet:name})));
    }
    return {rows,revision,layout};
  }
  async function readRows(file){return (await readWorkbook(file)).rows;}
  const normal=value=>String(value??"").trim().toLowerCase().replace(/[^a-z0-9]/g,"");
  const key=value=>String(value??"").trim().toLowerCase();
  function sheetGroups(rows){
    const groups=new Map();
    for(const row of rows){const sheet=row.sheet||"";if(!groups.has(sheet))groups.set(sheet,[]);groups.get(sheet).push(row);}
    return groups;
  }
  function prepare(rows,data){
    if(!rows.length)throw Error("The worksheet is empty.");
    const matchBrand=value=>{const exact=data.brands.filter(b=>key(b.id)===key(value));return exact.length?exact:data.brands.filter(b=>key(b.name)===key(value));};
    const identity=p=>[key(p.brand),p.model?("model:"+key(p.model)):("name:"+key(p.name)+"|"+key(p.category))].join("|");
    const comparable=p=>JSON.stringify([p.name,p.brand,p.category,String(p.subcategory??"").trim(),p.model||"",p.description||"",SPProducts.specs(p),SPProducts.tags(p),p.mrp==null||p.mrp===""?null:Number(p.mrp),p.ourPrice==null||p.ourPrice===""?null:Number(p.ourPrice),SPProducts.outOfStock(p),SPProducts.images(p)]);
    const working=data.products.slice(),seenIds=new Set(),accepted=[],rejected=[];let unchanged=0;
    for(const [sheet,sheetRows] of sheetGroups(rows)){
      const headers=sheetRows[0].values.map(normal);
      const find=(...aliases)=>headers.findIndex(h=>aliases.includes(h));
      const id=find("productid"),name=find("productname","name","product"),brand=find("brand","brandname","brandid"),category=find("category","productcategory"),subcategory=find("subcategory","productsubcategory"),model=find("model","modelnumber","modelno","sku"),description=find("description","productdescription"),mrp=find("mrp","mrpinr","mrpprice"),ourPrice=find("ourprice","ourpriceinr"),tagColumn=find("tags","tag","producttags");
      const sheetBrands=sheet&&key(sheet)!=="products"?matchBrand(sheet):[],sheetBrand=sheetBrands.length===1?sheetBrands[0].id:"";
      if(name<0||category<0||brand<0&&!sheetBrand)throw Error((sheet?'Sheet "'+sheet+'": ':"")+"Required columns: Product Name, Brand, Category (Brand may be inferred from a recognized brand sheet name). Download the current workbook for the expected format.");
      const specColumns=headers.flatMap((h,i)=>/^(specs?|specifications?)(\d+)?$/.test(h)?[i]:[]);
      const imageColumns=headers.flatMap((h,i)=>/^(images?|photos?|imageurls?|photourls?)(\d+)?$/.test(h)?[i]:[]);
      const stockColumn=find("outofstock");
      for(const row of sheetRows.slice(1)){
      const get=i=>i<0?"":String(row.values[i]??"").trim();
      const productId=get(id),original=productId?data.products.find(p=>String(p.id)===productId):null;
      const item={...(original||{}),name:get(name),brand:get(brand)||sheetBrand,category:get(category)};
      const fail=reason=>rejected.push({sheet,number:row.number,name:item.name||"(unnamed)",reason});
      if(productId&&!original){fail("Unknown Product ID. Download the latest workbook; leave ID blank only for a new product.");continue;}
      if(productId&&seenIds.has(productId)){fail("Product ID is repeated in the workbook.");continue;}
      if(productId)seenIds.add(productId);
      if(!item.name||!item.brand||!item.category){fail("Product Name, Brand and Category are required.");continue;}
      const matched=matchBrand(item.brand);
      if(matched.length!==1){fail(matched.length?"Ambiguous brand; use its exact ID.":"Brand not found. Add it in Brands first.");continue;}
      item.brand=matched[0].id;
      if(subcategory>=0||!original)item.subcategory=get(subcategory);
      if(model>=0||!original)item.model=get(model);
      if(description>=0||!original)item.description=get(description);
      try {
        Object.assign(item,SPProducts.priceFields({mrp:mrp>=0?get(mrp):original?.mrp,ourPrice:ourPrice>=0?get(ourPrice):original?.ourPrice}));
        item.outOfStock=stockColumn>=0?SPProducts.parseOutOfStock(get(stockColumn)):SPProducts.outOfStock(original||{});
      } catch(error) { fail(error.message);continue; }
      if(tagColumn>=0||!original)item.tags=SPProducts.tags({tags:get(tagColumn)});
      if(specColumns.length||!original)item.specs=SPProducts.unique(specColumns.flatMap(i=>SPProducts.lines(get(i))));
      if(imageColumns.length||!original){
        const photos=SPProducts.unique(imageColumns.flatMap(i=>SPProducts.lines(get(i))));
        if(photos.length>20){fail("Maximum 20 image URLs per product.");continue;}
        if(photos.some(url=>!SPProducts.validImageURL(url))){fail("Image URLs must be public HTTPS links.");continue;}
        Object.assign(item,SPProducts.imageFields(photos));
      }
      if(original&&comparable(original)===comparable(item)){unchanged++;continue;}
      if(working.some(p=>p!==original&&(!original||p.id!==original.id)&&identity(p)===identity(item))){fail("Duplicate product (same brand and model, or name/category if model is blank). Edit its existing Product ID row.");continue;}
      if(original)working[working.findIndex(p=>p.id===original.id)]=item;else working.push(item);
      accepted.push({sheet,number:row.number,item,brandName:matched[0].name,action:original?"update":"add"});
      }
    }
    return {accepted,rejected,unchanged,added:accepted.filter(r=>r.action==="add").length,updated:accepted.filter(r=>r.action==="update").length};
  }
  const hasColumn=(workbook,aliases)=>{const groups=sheetGroups(workbook.rows);return groups.size>0&&[...groups.values()].every(rows=>rows[0].values.some(v=>aliases.includes(normal(v))));};
  const hasTagsColumn = workbook => hasColumn(workbook,["tags","tag","producttags"]);
  const hasSubcategoryColumn = workbook => hasColumn(workbook,["subcategory","productsubcategory"]);
  const hasStockColumn = workbook => hasColumn(workbook,["outofstock"]);
  function validateRevision(workbook,currentRevision){
    if(workbook.revision!==null&&Number(workbook.revision)!==Number(currentRevision))throw Error("This workbook is from an older catalogue revision. Download the current Excel workbook and reapply your edits.");
    if(workbook.revision===null)for(const rows of sheetGroups(workbook.rows).values()){
      const id=rows[0].values.findIndex(v=>normal(v)==="productid");
      if(id>=0&&rows.slice(1).some(r=>String(r.values[id]??"").trim()))throw Error("Existing Product IDs require the revision information in the downloaded workbook. Download a fresh copy.");
    }
  }
  function apply(report,data,makeId){
    const products=data.products.slice(),index=new Map(products.map((p,i)=>[p.id,i]));
    for(const row of report.accepted){
      if(row.action==="update"){if(!index.has(row.item.id))throw Error("A product changed since preview.");products[index.get(row.item.id)]=row.item;}
      else products.push({...row.item,id:makeId()});
    }
    return products;
  }
  return {readRows,readWorkbook,prepare,hasTagsColumn,hasSubcategoryColumn,hasStockColumn,validateRevision,apply,unzip};
})();
