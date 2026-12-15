const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
global.window = global;
for (const file of ["assets/catalogue-utils.js", "admin/product-import.js"]) {
  vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
}
assert.deepEqual(SPProducts.tags({tags:" Wi-Fi, Duplex, wi-fi, , Colour "}),["Wi-Fi","Duplex","Colour"]);
assert.deepEqual(SPProducts.tags({}),[]);
const legacy = { image: "https://example.com/old.jpg" };
assert.deepEqual(SPProducts.images(legacy), [legacy.image]);
const urls=["https://example.com/front.jpg","https://example.com/back.jpg"];
assert.deepEqual(SPProducts.images({image:urls}),urls);
assert.deepEqual(SPProducts.images({image:urls.join("\n")}),urls);
assert.deepEqual(SPProducts.images({images:JSON.stringify(urls),image:urls[0]}),urls);
assert.deepEqual(SPProducts.images(JSON.parse(JSON.stringify(SPProducts.imageFields(urls)))),urls);
assert.deepEqual(SPProducts.images({ ...legacy, images: [] }), []);
assert.deepEqual(SPProducts.imageFields(["https://example.com/1.jpg", "https://example.com/2.jpg", "https://example.com/1.jpg"]), {images:["https://example.com/1.jpg","https://example.com/2.jpg"],image:"https://example.com/1.jpg"});
assert.deepEqual(SPProducts.priceFields({mrp:"1999.50",ourPrice:"1499"}),{mrp:1999.5,ourPrice:1499});
assert.deepEqual(SPProducts.priceFields({}),{mrp:null,ourPrice:null});
assert.deepEqual(SPProducts.priceFields({mrp:0}),{mrp:0,ourPrice:null});
assert.equal(SPProducts.formatPrice(129999),"\u20b91,29,999");
assert.equal(SPProducts.formatPrice(null),null);
assert.throws(()=>SPProducts.priceFields({mrp:"-5"}),/non-negative/);
assert.throws(()=>SPProducts.priceFields({ourPrice:"1.234"}),/two decimal/);
const data={brands:[{id:"hp",name:"HP"}],products:[{brand:"hp",model:"existing",name:"Existing",category:"Laptop"}]};
const rows=[
  {number:1,values:["Product Name","Brand","Category","Model Number","Description","Specifications","Image 1","Image 2"]},
  {number:2,values:["HP test","HP","Laptop","001","LONG DESCRIPTION","RAM: 8GB\nSSD: 512GB","https://example.com/1.jpg","https://example.com/2.jpg"]},
  {number:3,values:["Duplicate","hp","Laptop","001"]},
  {number:4,values:["Existing","HP","Laptop","existing"]},
  {number:5,values:["Bad brand","unknown","Laptop","002"]},
  {number:6,values:["Bad photo","HP","Laptop","003","","","javascript:alert(1)"]},
  {number:7,values:["Missing category","HP","","004"]},
  {number:8,values:["No image","HP","Laptop","005"]},
];
const pricedReport=SPImport.prepare([
  {number:1,values:["Product Name","Brand","Category","MRP","Our Price"]},
  {number:2,values:["Priced","HP","Laptop","29999","26999.50"]},
  {number:3,values:["Invalid price","HP","Laptop","-100","200"]}
],data);
assert.equal(pricedReport.accepted.length,1);assert.equal(pricedReport.rejected.length,1);
assert.equal(pricedReport.accepted[0].item.mrp,29999);
assert.equal(pricedReport.accepted[0].item.ourPrice,26999.5);
const report=SPImport.prepare(rows,data);
assert.equal(report.accepted.length,2);assert.equal(report.rejected.length,5);
const product=report.accepted[0].item;
assert.deepEqual(product.images,["https://example.com/1.jpg","https://example.com/2.jpg"]);
assert.equal(product.image,product.images[0]);assert.equal(product.model,"001");
assert.deepEqual(product.specs,["RAM: 8GB","SSD: 512GB"]);
assert.equal(data.products.length,1,"preview must not mutate existing catalogue");
assert.throws(()=>SPImport.prepare([{number:1,values:["Name"]}],data),/Required columns/);
assert.equal(report.accepted[1].item.images.length,0);
(async()=>{
  const buffer=fs.readFileSync("admin/product-import-template.xlsx");
  const zip=await SPImport.unzip(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength));
  assert(zip.has("xl/workbook.xml"));assert(zip.has("xl/worksheets/sheet1.xml"));
  assert(zip.get("xl/worksheets/sheet1.xml").includes("Product Name"));
  assert(zip.get("xl/worksheets/sheet1.xml").includes("MRP"));
  assert(zip.get("xl/worksheets/sheet1.xml").includes("Our Price"));
  assert(zip.get("xl/worksheets/sheet1.xml").includes("Tags"));
  console.log("PASS: actual Excel template decompression, legacy photos, ordered photo fields, import validation, duplicates, specs and non-mutating preview.");
})().catch(error=>{console.error(error);process.exitCode=1;});

// Exercise the actual gallery renderer and its navigation with a minimal DOM.
{
  class Element {
    constructor(tag) {
      this.tagName=tag; this.children=[]; this.attributes={};
      this.classList={toggle:(name,on)=>{this[name]=on;},add:name=>{this[name]=true;}};
      this.offsetLeft=0;this.offsetWidth=0;this.scrollLeft=0;this.clientWidth=100;
    }
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(name,value){this.attributes[name]=value;}
    addEventListener(name,handler){this[name]=handler;}
  }
  const context=vm.createContext({
    document:{createElement:tag=>new Element(tag)},
    location:{href:"https://example.com/",origin:"https://example.com"},
    URL,SPProducts
  });
  const source=fs.readFileSync("assets/app.js","utf8");
  vm.runInContext(source.slice(0,source.indexOf("function brandName(")),context);
  const p={name:"Test",...SPProducts.imageFields(urls)};
  const gallery=context.photoCarousel(p);
  const [display,controls,thumbs]=gallery.children;
  const [previous,counter,next]=controls.children;
  const shown=()=>display.children[0].children[0].src;
  assert.equal(shown(),urls[0]);assert.equal(counter.textContent,"1 / 2");
  next.onclick();assert.equal(shown(),urls[1]);assert.equal(counter.textContent,"2 / 2");
  next.onclick();assert.equal(shown(),urls[0]);
  previous.onclick();assert.equal(shown(),urls[1]);
  thumbs.children[0].onclick();assert.equal(shown(),urls[0]);
  assert.equal(context.photoCarousel(legacy).children.length,1);
  assert.equal(context.imageBox(p).children[0].src,urls[0]);
  const prices=context.productPrices({mrp:50000,ourPrice:45000});
  assert.equal(prices.children[0].children[0].textContent,"MRP");
  assert.equal(prices.children[0].children[1].textContent,"\u20b950,000");
  assert.equal(prices.children[0].children[1]["discounted-mrp"],true);
  assert.equal(prices.children[1].children[0].textContent,"Our Price");
  assert.equal(prices.children[1].children[1].textContent,"\u20b945,000");
  // No Our Price: the MRP is the only visible price and must not be struck out.
  for(const missing of [undefined,null,"","  ","N/A"]){
    const mrpOnly=context.productPrices({mrp:50000,ourPrice:missing});
    assert.equal(mrpOnly.children.length,1);
    assert.equal(mrpOnly.children[0].children[0].textContent,"MRP");
    assert.equal(mrpOnly.children[0].children[1].textContent,"\u20b950,000");
    assert.notEqual(mrpOnly.children[0].children[1]["discounted-mrp"],true);
  }
  const zeroMrp=context.productPrices({mrp:0});
  assert.equal(zeroMrp.children[0].children[1].textContent,"\u20b90");
  assert.equal(context.productPrices({mrp:50000,ourPrice:0}).children.length,2);
  assert.equal(context.productPrices({mrp:50000,ourPrice:50000}).children[0].children[1]["discounted-mrp"],undefined);
  assert.equal(context.productPrices({}),null);
  assert.equal(context.productPrices({ourPrice:0}).children.length,1);
  console.log("PASS: optional INR pricing, price validation, Excel import, and detail price display.");
  console.log("PASS: actual carousel first-photo cover, next/previous wraparound, thumbnails and single-image rendering.");
}
