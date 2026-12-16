"use strict";
// Produce an actual Excel .xlsx entirely in the browser, without a server or CDN.
window.SPWorkbook=(()=>{
    const encoder=new TextEncoder(),mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const headers=["Product ID","Product Name","Brand","Category","Subcategory","Tags","Model Number","Description","Specifications","MRP","Our Price","Out of Stock",...Array.from({length:20},(_,i)=>"Image "+(i+1))];
    const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const sheetNS="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const relNS="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const packageNS="http://schemas.openxmlformats.org/package/2006/relationships";
    const xml=value=>{
        const s=String(value??"");
        if(s.length>32767)throw Error("An Excel cell exceeds 32,767 characters. Shorten the corresponding product field.");
        if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(s))throw Error("A product field contains unsupported control characters.");
        return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\r/g,"&#13;");
    };
    function column(n){let s="";for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
    function worksheet(rows,products=false){
        const last=column(rows[0].length-1),widths=products?rows[0].map(h=>({"Product ID":36,"Product Name":32,"Brand":23,"Category":23,"Subcategory":35,"Tags":38,"Model Number":22,"Description":55,"Specifications":55,"MRP":15,"Our Price":15,"Out of Stock":18}[h]||44)):[28,95];
        const cells=rows.map((row,i)=>{
            const r=i+1;
            return '<row r="'+r+'">'+row.map((value,j)=>{
                const ref=column(j)+r,style=i===0?' s="1"':products&&["MRP","Our Price"].includes(rows[0][j])?' s="2"':products&&["Description","Specifications","Tags"].includes(rows[0][j])?' s="3"':products&&["Product ID","Model Number"].includes(rows[0][j])?' s="4"':"";
                if(value===null||value===undefined||value==="")return '<c r="'+ref+'"'+style+'/>';
                if(typeof value==="boolean")return '<c r="'+ref+'" t="b"'+style+'><v>'+(value?1:0)+'</v></c>';
                if(typeof value==="number"&&Number.isFinite(value))return '<c r="'+ref+'"'+style+'><v>'+value+'</v></c>';
                // Inline string cells prevent leading zero loss and formula execution.
                return '<c r="'+ref+'" t="inlineStr"'+style+'><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
            }).join("")+'</row>';
        }).join("");
        return declaration+'<worksheet xmlns="'+sheetNS+'"><dimension ref="A1:'+last+rows.length+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+widths.map((width,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+width+'" customWidth="1"/>').join("")+'</cols><sheetData>'+cells+'</sheetData>'+(products?'<autoFilter ref="A1:'+last+rows.length+'"/>':"")+'</worksheet>';
    }
    const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
    function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
    function block(n){const bytes=new Uint8Array(n),view=new DataView(bytes.buffer);return {bytes,u16:(i,v)=>view.setUint16(i,v,true),u32:(i,v)=>view.setUint32(i,v,true)};}
    function zip(files){
        const local=[],central=[];let offset=0,centralSize=0;
        for(const [filename,text] of Object.entries(files)){
            const name=encoder.encode(filename),body=encoder.encode(text),crc=crc32(body);
            const l=block(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(12,33);l.u32(14,crc);l.u32(18,body.length);l.u32(22,body.length);l.u16(26,name.length);
            const c=block(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(14,33);c.u32(16,crc);c.u32(20,body.length);c.u32(24,body.length);c.u16(28,name.length);c.u32(42,offset);
            local.push(l.bytes,name,body);central.push(c.bytes,name);offset+=30+name.length+body.length;centralSize+=46+name.length;
        }
        const e=block(22),count=Object.keys(files).length;e.u32(0,0x06054b50);e.u16(8,count);e.u16(10,count);e.u32(12,centralSize);e.u32(16,offset);
        const total=offset+centralSize+22;
        if(total>20*1024*1024)throw Error("The complete catalogue workbook exceeds 20 MB. Shorten exceptionally large product descriptions or photo links before publishing.");
        const result=new Uint8Array(total);let pos=0;for(const part of [...local,...central,e.bytes]){result.set(part,pos);pos+=part.length;}return result;
    }
    function productRows(data){
        if(data.products.length>5000)throw Error("The catalogue workbook supports a maximum of 5,000 products.");
        const ids=new Set();
        return [headers,...data.products.map(p=>{
            if(!p.id||ids.has(String(p.id)))throw Error("Each published product must have a unique Product ID before it can be synchronized.");
            ids.add(String(p.id));
            const b=data.brands.find(x=>x.id===p.brand),photos=SPProducts.images(p);
            const ambiguous=b&&data.brands.some(other=>other.id!==b.id&&(String(other.name).toLowerCase()===String(b.name).toLowerCase()||String(other.id).toLowerCase()===String(b.name).toLowerCase()));
            if(photos.length>20)throw Error(p.name+" has more than 20 images.");
            return [String(p.id),p.name,b&&!ambiguous?b.name:p.brand,p.category,String(p.subcategory??""),SPProducts.tags(p).join(", "),String(p.model??""),p.description,SPProducts.specs(p).join("\n"),p.mrp==null||p.mrp===""?null:Number(p.mrp),p.ourPrice==null||p.ourPrice===""?null:Number(p.ourPrice),SPProducts.outOfStock(p),...Array.from({length:20},(_,i)=>photos[i]||"")];
        })];
    }
    function brandSheets(data){
        const rows=productRows(data),groups=new Map();
        for(const brand of data.brands)groups.set(brand.id,{label:brand.name||brand.id,rows:[headers]});
        data.products.forEach((product,i)=>{
            if(!groups.has(product.brand))groups.set(product.brand,{label:product.brand||"Unassigned",rows:[headers]});
            groups.get(product.brand).rows.push(rows[i+1]);
        });
        const used=new Set(["instructions","products","history"]);
        function sheetName(label){
            const base=String(label??"").replace(/[\\/:*?\[\]\x00-\x1f]/g," ").trim().replace(/^'+|'+$/g,"").trim()||"Brand";
            const fit=(value,size)=>value.slice(0,size).replace(/[\uD800-\uDBFF]$/g,"").replace(/'+$/g,"").trimEnd();
            let name=fit(base,31),suffix=2;
            while(!name||used.has(name.toLowerCase())){const tail=" ("+(suffix++)+")";name=fit(base,31-tail.length)+tail;}
            used.add(name.toLowerCase());return name;
        }
        const sheets=[...groups.values()].sort((a,b)=>String(a.label).localeCompare(String(b.label),"en-IN",{sensitivity:"base",numeric:true})).map(group=>({name:sheetName(group.label),rows:group.rows}));
        return sheets.length?sheets:[{name:"Products",rows:[headers]}];
    }
    function create(data,revision){
        const sheets=brandSheets(data);
        const notes=[["Field","Instructions"],["Catalogue revision",String(revision)],["Product ID","Do not edit this ID for existing products. Leave it blank for a new product."],["Existing rows","Edit any product field and upload this workbook through the administrator panel."],["New rows","Enter Product Name, Brand and Category. Leave Product ID blank."],["Brand","Use an existing brand name or exact ID."],["Category / Subcategory","Category is required. Subcategory is optional and can be any name within that category. A blank Subcategory cell clears the subcategory."],["Tags","Optional. Separate multiple tags with commas. A blank Tags cell clears the tags."],["Images","One direct HTTPS image URL per Image column, up to 20, in gallery display order."],["Prices","Optional non-negative INR values. Blank clears a price."],["Omitted rows","Omitting a row does not delete the product. Use the admin product removal controls."],["Revision","Download a fresh workbook after any publish; outdated copies cannot overwrite newer changes."]];
        notes.splice(2,0,["Workbook layout","brand-sheets-v1"],["Brand worksheets","One tab per brand. Keep the Brand column accurate; all product tabs are imported together." ]);
        notes.push(["Out of Stock","TRUE means out of stock. FALSE or blank means in stock. Older workbooks without this column preserve existing stock flags."]);
        return build(sheets,notes);
    }
    function createTemplate(){
        const columns=headers.slice(1);
        const rows=[columns,...Array.from({length:500},()=>Array(columns.length).fill(""))];
        const notes=[["Field","Instructions"],["Product Name, Brand, Category","Required. Enter a product name, an existing brand name or ID, and a category."],["Subcategory","Optional. Enter any subcategory within the specified Category, or leave blank."],["Tags","Optional. Separate tags with commas, for example: Wi-Fi, Duplex, Colour."],["Model Number","Optional. Use text to preserve leading zeros."],["Specifications","One specification per line, or separate with |."],["Images","Use direct public HTTPS URLs, in gallery order. Up to 20 images per product."],["Prices","Optional non-negative INR amounts."],["Import","For new products only. To edit existing products, download the current published workbook containing Product IDs and revision."],["Duplicates","Existing products are skipped when their brand and model or name/category match."]];
        notes.push(["Multiple brand sheets","You may copy the Products worksheet into separate brand tabs. Keep the header row and Brand column on each tab."]);
        notes.push(["Out of Stock","TRUE means out of stock; FALSE or blank means in stock."]);
        return build([{name:"Products",rows}],notes);
    }
    function build(productSheets,notes){
        const sheets=[...productSheets.map(sheet=>({...sheet,products:true})),{name:"Instructions",rows:notes,products:false}];
        if(sheets.length+5>2000)throw Error("Too many brand worksheets to synchronize the catalogue.");
        const files={
            "[Content_Types].xml":declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
            "_rels/.rels":declaration+'<Relationships xmlns="'+packageNS+'"><Relationship Id="rId1" Type="'+relNS+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            "xl/workbook.xml":declaration+'<workbook xmlns="'+sheetNS+'" xmlns:r="'+relNS+'"><sheets>'+sheets.map((sheet,i)=>'<sheet name="'+xml(sheet.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>',
            "xl/_rels/workbook.xml.rels":declaration+'<Relationships xmlns="'+packageNS+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNS+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId'+(sheets.length+1)+'" Type="'+relNS+'/styles" Target="styles.xml"/></Relationships>',
            "xl/styles.xml":declaration+'<styleSheet xmlns="'+sheetNS+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF24364A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        };
        sheets.forEach((sheet,i)=>{files["xl/worksheets/sheet"+(i+1)+".xml"]=worksheet(sheet.rows,sheet.products);});
        return zip(files);
    }
    function toBase64(bytes){let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
    function fromBase64(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
    function download(bytes){const url=URL.createObjectURL(new Blob([bytes],{type:mime}));const a=document.createElement("a");a.href=url;a.download="Source_Peripherals_Products.xlsx";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    return {headers,productRows,create,createTemplate,toBase64,fromBase64,download};
})();
